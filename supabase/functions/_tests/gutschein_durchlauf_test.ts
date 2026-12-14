// Gutscheinkauf von Anfang bis Ende durch die echten Handler create-voucher-checkout, handle-stripe-webhook und
// deliver-maestro-handoff. Umgebung und ihre Grenzen: umgebung.ts. Aufruf:
//   deno test -A --no-lock --node-modules-dir=none supabase/functions/_tests
//
// meldungen/*.json sind genau die Bytes, die in diesen Abläufen an MAESTRO gehen (erfundene Kunden), gedacht zur Prüfung gegen
// die Annahme in maestro-cloud. Neu schreiben nach gewollter Änderung: DURCHLAUF_SCHREIBEN=1 vor den Aufruf.

import { assert, assertEquals, assertMatch, assertNotEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import {
  anZiel, durchlauf, ereignis, erstatte, kaufe, lexoffice, mails, outbox, rueckbuchung, ruhe, schliesseAb, setzeZurueck, stelleAnMaestroZu,
  stelleEreignisZu, uhr, vertragsverstoesse, welt, webhook,
} from "./umgebung.ts";
import { ABLAEUFE, altkauf, catering, type Aufnahme, spiele } from "./bestand.ts";

const KUNDE = { name: "Karin Muster", email: "karin.muster@example.com" };
const ALTES_FORMULAR = {
  amount_cents: 5000, purchaser_email: KUNDE.email, purchaser_name: KUNDE.name, recipient_name: "Paul Muster", recipient_email: null,
  message: "Alles Gute", language: "de",
};
const { recipient_email: _, ...ohneEmpfaengerMail } = ALTES_FORMULAR;
const NEUES_FORMULAR = { ...ohneEmpfaengerMail, message: "Alles Gute zum Fest 🎄\nDeine Karin", design: "festlich", occasion: "Weihnachten" };

const schalter = (wert: "aus" | "test" | "an") => Deno.env.set("GUTSCHEIN_MAESTRO", wert);
const gutschein = () => welt.tabellen.vouchers[0];
const CODE = /^STORIA-/;

/** Kauf im Shop bis zur abgeschlossenen Bezahlung. Liefert die Session. */
async function kaufUndBezahlung(formular: Record<string, unknown>, bezahlt = true) {
  const { status, body } = await kaufe(formular);
  assertEquals(status, 200, JSON.stringify(body));
  assertMatch(body.url, /^https:\/\/checkout\.stripe\.com\//);
  return schliesseAb([...welt.stripe.sessions.keys()].at(-1)!, KUNDE, bezahlt);
}

async function pruefeMeldung(datei: string, roh: string) {
  const url = new URL(`./meldungen/${datei}.json`, import.meta.url);
  if (Deno.env.get("DURCHLAUF_SCHREIBEN")) await Deno.writeTextFile(url, roh);
  assertEquals(await Deno.readTextFile(url), roh, `${datei}.json entspricht nicht mehr den gesendeten Bytes`);
}

// ─── Die Umgebung selbst ─────────────────────────────────────────────────
Deno.test("Umgebung: ein nicht nachgestellter Aufruf bleibt auffindbar, auch wenn der Aufrufer den Fehler schluckt", async () => {
  setzeZurueck();
  await fetch("https://api.lexoffice.io/v1/invoices").catch(() => {});
  assertEquals(welt.unerwartet, ["GET https://api.lexoffice.io/v1/invoices"]);
  setzeZurueck();
});

durchlauf("Webhook: falsche Signatur wird abgewiesen, nichts geschieht", async () => {
  const session = await kaufUndBezahlung(ALTES_FORMULAR);
  const vorher = welt.aufrufe.length;
  const antwort = await webhook(new Request("https://shop.test/", {
    method: "POST", headers: { "stripe-signature": `t=${uhr.jetzt() / 1000},v1=${"0".repeat(64)}` }, body: ereignis("checkout.session.completed", session),
  }));
  assertEquals(antwort.status, 400);
  assertEquals(welt.aufrufe.length, vorher);
});

// ─── (1) Schalter aus ────────────────────────────────────────────────────
durchlauf("(1) Schalter aus: ein Code, eine Käufermail mit PDF, keine Rechnung, keine Gutscheinausstellung bei MAESTRO", async () => {
  const session = await kaufUndBezahlung(ALTES_FORMULAR);
  assertEquals(session.metadata.voucher_route, "shop");
  const roh = ereignis("checkout.session.completed", session);
  assertEquals((await stelleEreignisZu(roh)).status, 200);

  assertEquals(welt.tabellen.vouchers.length, 1);
  assertEquals(gutschein().status, "paid");
  assertMatch(gutschein().code, CODE);
  assertEquals(mails().map((m) => [m.to, m.bcc]), [[[KUNDE.email], ["info@events-storia.de"]]]);
  assertEquals(mails()[0].attachments.map((a: { filename: string }) => a.filename), [`STORIA-Gutschein-${gutschein().code}.pdf`]);
  assertEquals(atob(mails()[0].attachments[0].content.slice(0, 8)).slice(0, 5), "%PDF-");
  assertEquals(anZiel("function"), []);

  // Die Bestellmeldung läuft wie bisher, ohne `voucher`: MAESTRO stellt daraus nichts aus. Der Code steht nicht darin.
  assertEquals(outbox().length, 1);
  const p = JSON.parse(outbox()[0].raw_body);
  assertEquals([p.voucher, p.livemode, p.orderKind], [undefined, undefined, "voucher"]);
  assert(!outbox()[0].raw_body.includes(gutschein().code));

  const code = gutschein().code;
  assertEquals((await stelleEreignisZu(roh)).status, 200);
  assertEquals([gutschein().code, mails().length], [code, 1]);
  // Wie seit jeher bei allen Bestellarten des Altwegs: die Wiederholung reiht eine eigene Zahlungsmeldung zur selben Stripe-Zahlung
  // ein. MAESTRO erkennt sie an providerTransactionId und verbucht nichts doppelt.
  const zahlungen = outbox().map((z) => JSON.parse(z.raw_body).transaction);
  assertEquals(zahlungen.map((t) => [t.txnKind, t.providerTransactionId]), [["charge", session.payment_intent], ["charge", session.payment_intent]]);
});

durchlauf("(1) Schalter fehlt ganz und Übergabe an MAESTRO aus: Verkauf läuft, Outbox bleibt leer", async () => {
  Deno.env.set("MAESTRO_HANDOFF_ENABLED", "false");
  await stelleEreignisZu(ereignis("checkout.session.completed", await kaufUndBezahlung(ALTES_FORMULAR)));
  assertEquals([gutschein().status, mails().length, outbox().length, lexoffice().length], ["paid", 1, 0, 0]);
});

durchlauf("(1) Schalter aus, neues Formular: 409, keine Vormerkung, keine Session", async () => {
  assertEquals(await kaufe(NEUES_FORMULAR), { status: 409, body: { error: "motivwahl_nicht_verfuegbar" } });
  assertEquals([welt.tabellen.vouchers.length, welt.stripe.sessions.size], [0, 0]);
});

// ─── Schalter test ───────────────────────────────────────────────────────
for (const [testadresse, kaeufer] of [[KUNDE.email, KUNDE.email], [KUNDE.email, "Karin.MUSTER@Example.com"], [" Karin.Muster@EXAMPLE.com ", KUNDE.email]]) {
  durchlauf(`Schalter test, Testadresse "${testadresse}", Käufer "${kaeufer}": über MAESTRO, eine Meldung, kein Code und keine Mail aus dem Shop`, async () => {
    schalter("test");
    Deno.env.set("GUTSCHEIN_MAESTRO_TESTADRESSE", testadresse);
    const session = await kaufUndBezahlung({ ...NEUES_FORMULAR, purchaser_email: kaeufer });
    assertEquals(session.metadata.voucher_route, "maestro");
    assertEquals((await stelleEreignisZu(ereignis("checkout.session.completed", session))).status, 200);
    assertEquals((await stelleAnMaestroZu()).body.sent, 1);

    const gesendet = anZiel("maestro").map((a) => JSON.parse(a.koerper));
    assertEquals(gesendet.map((p) => [p.orderNumber, p.transaction.txnKind, p.voucher.design]), [[session.metadata.order_number, "charge", "festlich"]]);
    assertEquals([outbox().length, gutschein().status, mails(), anZiel("function"), welt.meldungen], [1, "paid", [], [], []]);
    assertMatch(gutschein().code, /^MAESTRO-/);
  });
}

durchlauf("Schalter test, fremde Adresse, altes Formular: Shop-Weg, jede Anfrage wie bei Schalter aus", async () => {
  const ablauf = async (wert: "aus" | "test") => {
    setzeZurueck();
    schalter(wert);
    Deno.env.set("GUTSCHEIN_MAESTRO_TESTADRESSE", "tester@example.com");
    const session = await kaufUndBezahlung(ALTES_FORMULAR);
    assertEquals((await stelleEreignisZu(ereignis("checkout.session.completed", session))).status, 200);
    assertEquals([session.metadata.voucher_route, gutschein().status, mails().length, welt.meldungen.length], ["shop", "paid", 1, 0]);
    assertMatch(gutschein().code, CODE);
    assertEquals(welt.unerwartet, []);
    // Zufällig sind nur der Platzhalter, der Code und was ihn enthält (Mail, PDF).
    const zufaellig = new RegExp(`${gutschein().code}|PENDING-[0-9A-F-]+`, "g");
    return {
      outbox: outbox().map((z) => z.raw_body),
      anfragen: welt.aufrufe.map((a) => [a.methode, a.url.replace(zufaellig, "#"), a.ziel === "mail" ? "" : a.koerper.replace(zufaellig, "#")]),
    };
  };
  assertEquals(await ablauf("test"), await ablauf("aus"));
});

durchlauf("Schalter test, fremde Adresse, neues Formular: 409 vor der Bezahlung, keine Anfrage an Stripe oder Datenbank", async () => {
  schalter("test");
  Deno.env.set("GUTSCHEIN_MAESTRO_TESTADRESSE", "tester@example.com");
  assertEquals(await kaufe(NEUES_FORMULAR), { status: 409, body: { error: "motivwahl_nicht_verfuegbar" } });
  assertEquals([welt.aufrufe, welt.tabellen.vouchers], [[], []]);
});

for (const testadresse of [null, "  "]) {
  durchlauf(`Schalter test, Testadresse ${testadresse === null ? "fehlt" : "leer"}: Shop-Weg und Meldung an den Betrieb`, async () => {
    schalter("test");
    if (testadresse !== null) Deno.env.set("GUTSCHEIN_MAESTRO_TESTADRESSE", testadresse);
    const session = await kaufUndBezahlung(ALTES_FORMULAR);
    assertEquals(welt.meldungen, [{
      source: "edge:create-voucher-checkout:schalter", severity: "error",
      message: "GUTSCHEIN_MAESTRO=test, aber GUTSCHEIN_MAESTRO_TESTADRESSE fehlt: Gutscheine laufen über den Shop",
    }]);
    assertEquals((await stelleEreignisZu(ereignis("checkout.session.completed", session))).status, 200);
    assertEquals([session.metadata.voucher_route, gutschein().status, mails().length], ["shop", "paid", 1]);
    assertMatch(gutschein().code, CODE);
    assertEquals(JSON.parse(outbox()[0].raw_body).voucher, undefined);
  });
}

// ─── (2) Schalter an ─────────────────────────────────────────────────────
durchlauf("(2) Schalter an: Kauf, Webhook, Zustellung; kein Code, kein PDF, keine Mail, eine Meldung nach Vertrag", async () => {
  schalter("an");
  const session = await kaufUndBezahlung(NEUES_FORMULAR);
  assertEquals((await stelleEreignisZu(ereignis("checkout.session.completed", session))).status, 200);

  assertEquals(outbox().length, 1);
  assertEquals(gutschein().status, "paid");
  assertMatch(gutschein().code, /^MAESTRO-/);
  assertEquals([mails(), anZiel("function")], [[], []]);

  const eingefroren = outbox()[0].raw_body;
  assertEquals(await stelleAnMaestroZu(), { status: 200, body: { ok: true, claimed: 1, sent: 1, retried: 0, failed: 0, conflicts: 0 } });
  // Signatur, Größe und Feldregeln prüft die Gegenstelle in umgebung.ts bei jeder Zustellung.
  const gesendet = anZiel("maestro").map((a) => a.koerper);
  assertEquals(gesendet, [eingefroren]);
  assertEquals(outbox()[0].status, "sent");

  const nummer = `GS-${gutschein().id.replaceAll("-", "").slice(0, 16).toUpperCase()}`;
  assertEquals(JSON.parse(eingefroren), {
    deliveryEventId: `order_${nummer}_${session.id}`,
    sourceSystem: "events-storia-v1",
    sourceOrderId: nummer,
    orderNumber: nummer,
    customerName: KUNDE.name,
    customerEmail: KUNDE.email,
    amountTotalCents: 5000,
    livemode: true,
    transaction: {
      provider: "stripe", providerTransactionId: session.payment_intent, providerEventId: "evt_000002", txnKind: "charge", status: "succeeded",
      amountCents: 5000, currency: "eur", paymentType: "full", occurredAt: "2026-12-14T10:00:00.000Z",
    },
    orderKind: "voucher",
    lines: [{ name: "Gutschein 50,00 EUR", qty: 1, unitCents: 5000 }],
    paymentStatus: "paid",
    voucher: { design: "festlich", occasion: "Weihnachten", recipientName: "Paul Muster", dedication: "Alles Gute zum Fest 🎄\nDeine Karin", fromName: KUNDE.name },
  });
  assert(!eingefroren.includes(gutschein().code));
  await pruefeMeldung("gutschein-kauf", eingefroren);

  // Kein zweiter Versand im nächsten Lauf.
  uhr.vor(3600);
  assertEquals((await stelleAnMaestroZu()).body.claimed, 0);
});

durchlauf("(2) Schalter an: Grenzlängen mit Emojis passen durch Stripe, Tabelle und Vertrag", async () => {
  schalter("an");
  const lang = (n: number) => "🎁".repeat(n + 20);
  const session = await kaufUndBezahlung({ ...NEUES_FORMULAR, purchaser_name: lang(80), recipient_name: lang(80), message: lang(300), occasion: lang(40) });
  assertEquals((await stelleEreignisZu(ereignis("checkout.session.completed", session))).status, 200);
  await stelleAnMaestroZu();
  const { voucher } = JSON.parse(anZiel("maestro")[0].koerper);
  const laenge = (s: string) => Array.from(s).length;
  assertEquals([laenge(voucher.occasion), laenge(voucher.recipientName), laenge(voucher.fromName), laenge(voucher.dedication)], [40, 80, 80, 300]);
});

durchlauf("(2) H2: Käuferadressen, die MAESTRO ablehnt, werden vor der Bezahlung abgewiesen; bei Schalter aus bleibt alles wie bisher", async () => {
  const abgelehnt = ["a&b@firma.de", "müller@web.de", "info@bäckerei-huber.de", "a..b@example.com", "a.@example.com", "karin@example.c1", "karin@firma_x.de"];
  for (const purchaser_email of abgelehnt) {
    setzeZurueck();
    schalter("an");
    for (const [language, text] of [["de", /^Diese E-Mail-Adresse/], ["en", /^We can't/]] as const) {
      const { status, body } = await kaufe({ ...NEUES_FORMULAR, purchaser_email, language });
      assertEquals([status, body.error], [400, "kaeufer_email_nicht_unterstuetzt"], purchaser_email);
      assertMatch(body.message, text);
    }
    assertEquals([welt.tabellen.vouchers.length, welt.stripe.sessions.size], [0, 0]);
    schalter("aus");
    assertEquals((await kaufe({ ...ALTES_FORMULAR, purchaser_email })).status, 200);
  }
  setzeZurueck();
  schalter("an");
  for (const purchaser_email of ["karin.o'neill+fest@post.example.com", "K_1-x@a-b.example.com"]) {
    assertEquals((await kaufe({ ...NEUES_FORMULAR, purchaser_email })).status, 200, purchaser_email);
  }
});

durchlauf("(2) H2: Name und Telefon von der Bezahlseite passen in die Grenzen von MAESTRO, eine dort abweichende Adresse verdrängt die geprüfte nicht", async () => {
  schalter("an");
  const { id } = await kaufUndBezahlung(NEUES_FORMULAR, false);
  const session = schliesseAb(id, KUNDE);
  session.customer_details = { name: `Karin\u0000 ${"🎁".repeat(150)}`, email: "karin@bäckerei.example.com", phone: "1".repeat(80) };
  await stelleEreignisZu(ereignis("checkout.session.completed", session));
  await stelleAnMaestroZu();
  const p = JSON.parse(anZiel("maestro")[0].koerper);
  assertEquals([p.customerEmail, p.customerName, p.phone], [KUNDE.email, `Karin ${"🎁".repeat(97)}`, "1".repeat(60)]);
});

durchlauf("(2) Erstattung in zwei Teilen und Rückbuchung: Nummer, Käufer und Bestellsumme des Kaufs", async () => {
  schalter("an");
  const session = await kaufUndBezahlung(NEUES_FORMULAR);
  await stelleEreignisZu(ereignis("checkout.session.completed", session));
  const pi = session.payment_intent;
  uhr.vor(86400);
  assertEquals((await stelleEreignisZu(ereignis("charge.refunded", erstatte(pi, 2000)))).status, 200);
  uhr.vor(86400);
  assertEquals((await stelleEreignisZu(ereignis("charge.refunded", erstatte(pi, 3000)))).status, 200);
  uhr.vor(86400);
  assertEquals((await stelleEreignisZu(ereignis("charge.dispute.created", rueckbuchung(pi, 3000)))).status, 200);
  await stelleAnMaestroZu();

  const gesendet = anZiel("maestro").map((a) => a.koerper);
  const p = gesendet.map((r) => JSON.parse(r));
  assertEquals(p.map((x) => [x.transaction.txnKind, x.transaction.providerTransactionId, x.transaction.amountCents]), [
    ["charge", pi, 5000], ["refund", "re_000001", 2000], ["refund", "re_000002", 3000], ["chargeback", "dp_000001", 3000],
  ]);
  for (const x of p) {
    assertEquals([x.sourceOrderId, x.orderNumber, x.customerEmail, x.amountTotalCents, x.livemode, x.orderKind],
      [p[0].sourceOrderId, p[0].orderNumber, KUNDE.email, 5000, true, "voucher"]);
  }
  // Nur die Kaufmeldung stellt aus.
  assertEquals(p.map((x) => "voucher" in x), [true, false, false, false]);
  // Der Betrieb bekommt seine Hinweise wie bisher, der Käufer nichts.
  assertEquals(mails().map((m) => m.to), [["info@events-storia.de"], ["info@events-storia.de"], ["info@events-storia.de"]]);

  await pruefeMeldung("gutschein-teilerstattung", gesendet[1]);
  await pruefeMeldung("gutschein-resterstattung", gesendet[2]);
  await pruefeMeldung("gutschein-rueckbuchung", gesendet[3]);
});

durchlauf("(2) Erst unbezahlt, später bezahlt: zwei Meldungen, beide mit voucher, eine Zahlung", async () => {
  schalter("an");
  const session = await kaufUndBezahlung(NEUES_FORMULAR, false);
  await stelleEreignisZu(ereignis("checkout.session.completed", session));
  assertEquals(gutschein().status, "pending");
  uhr.vor(86400);
  await stelleEreignisZu(ereignis("checkout.session.async_payment_succeeded", schliesseAb(session.id, KUNDE)));
  await stelleAnMaestroZu();
  const p = anZiel("maestro").map((a) => JSON.parse(a.koerper));
  assertEquals(p.map((x) => [x.paymentStatus, x.transaction?.txnKind, x.voucher?.design]), [["unpaid", undefined, "festlich"], ["paid", "charge", "festlich"]]);
  assertEquals([gutschein().status, mails().length], ["paid", 0]);
});

for (const alt of [false, true]) {
  durchlauf(`(2) M1: Voranfrage der Bank ohne Geldabzug (${alt ? "Altkauf" : "über MAESTRO"}): keine Rückbuchung, aber gemeldet`, async () => {
    schalter("an");
    const session = alt ? schliesseAb(altkauf().session, KUNDE) : await kaufUndBezahlung(NEUES_FORMULAR);
    await stelleEreignisZu(ereignis("checkout.session.completed", session));
    const vorher = mails().length;
    for (const status of ["warning_needs_response", "warning_under_review", "warning_closed"]) {
      assertEquals((await stelleEreignisZu(ereignis("charge.dispute.created", rueckbuchung(session.payment_intent, 5000, status)))).status, 200);
    }
    assertEquals(outbox().length, 1);
    assertEquals(mails().length, vorher + 3); // Hinweis an den Betrieb wie bisher
    assertEquals(welt.meldungen.length, 3);
    for (const m of welt.meldungen) {
      assertEquals([m.source, m.severity], ["edge:handle-stripe-webhook:gutschein", "error"]);
      assert(m.message.includes(JSON.parse(outbox()[0].raw_body).orderNumber) && !m.message.includes(KUNDE.email), m.message);
    }
  });
}

for (const umgekehrt of [false, true]) {
  durchlauf(`(2) Zwei Teilerstattungen in derselben Sekunde${umgekehrt ? ", umgekehrt zugestellt" : ""}: jede wird gemeldet`, async () => {
    schalter("an");
    const session = await kaufUndBezahlung(NEUES_FORMULAR);
    await stelleEreignisZu(ereignis("checkout.session.completed", session));
    const ereignisse = [1000, 1000, 2500].map((betrag) => ereignis("charge.refunded", erstatte(session.payment_intent, betrag)));
    for (const roh of umgekehrt ? ereignisse.reverse() : ereignisse) assertEquals((await stelleEreignisZu(roh)).status, 200);
    const t = outbox().slice(1).map((z) => JSON.parse(z.raw_body).transaction);
    assertEquals(t.map((x) => [x.providerTransactionId, x.amountCents]).sort(), [["re_000001", 1000], ["re_000002", 1000], ["re_000003", 2500]]);
  });
}

durchlauf("(2) Erstattung ist bei der Wiederholung schon gescheitert: 200, nicht als Erstattung gemeldet, Hinweis an den Betrieb", async () => {
  schalter("an");
  const session = await kaufUndBezahlung(NEUES_FORMULAR);
  await stelleEreignisZu(ereignis("checkout.session.completed", session));
  uhr.vor(60);
  const roh = ereignis("charge.refunded", erstatte(session.payment_intent, 5000));
  welt.stripe.ausfall = "netz";
  assertEquals((await stelleEreignisZu(roh)).status, 500);
  welt.stripe.ausfall = null;
  welt.meldungen = [];
  welt.stripe.erstattungen[0].status = "failed";
  uhr.vor(3600);
  assertEquals((await stelleEreignisZu(roh)).status, 200);
  assertEquals([outbox().length, welt.meldungen.map((m) => m.severity)], [1, ["error"]]);

  // Eine frühere, gültige Erstattung wird nicht an ihrer Stelle gemeldet, eine spätere für sich.
  uhr.vor(60);
  assertEquals((await stelleEreignisZu(ereignis("charge.refunded", (welt.stripe.charges.get("ch_000001").amount_refunded = 0, erstatte(session.payment_intent, 5000))))).status, 200);
  assertEquals(JSON.parse(outbox()[1].raw_body).transaction.providerTransactionId, "re_000002");
});

durchlauf("(2) Späte Zahlung scheitert: Anlass, Namen und Adresse stehen weder im Protokoll noch in der Mail an den Betrieb", async () => {
  schalter("an");
  const session = await kaufUndBezahlung(NEUES_FORMULAR, false);
  await stelleEreignisZu(ereignis("checkout.session.completed", session));
  assertEquals((await stelleEreignisZu(ereignis("checkout.session.async_payment_failed", session))).status, 200);
  assertEquals([mails().length, gutschein().status], [1, "pending"]);
  const texte = [...welt.protokoll, JSON.stringify(mails())].join("\n");
  for (const angabe of ["Weihnachten", "festlich", "Paul", KUNDE.email]) assert(!texte.includes(angabe), angabe);
  assert(JSON.stringify(mails()).includes(session.metadata.order_number)); // zuordnen lässt sich der Fall trotzdem
});

// ─── (3) Wiederholung und Fehler mitten in der Verarbeitung ──────────────
const ARTEN = ["vorher", "nachher", "abbruch"] as const;

/**
 * Lässt bei jedem einzelnen Aufruf nach außen einmal etwas schiefgehen: Anfrage kommt nicht an, Antwort geht verloren, ab hier
 * scheitert alles (Absturz). Danach wiederholt der Auslöser, bis er 200 bekommt. `fertig` prüft den Endstand; eine 200 schon beim
 * gestörten Lauf muss ebenfalls fertig sein, denn danach wiederholt niemand mehr.
 */
async function jedeStoerung(vorbereiten: () => Promise<() => Promise<{ status: number }>>, fertig: (wo: string) => void): Promise<number> {
  setzeZurueck();
  let start = await vorbereiten();
  let basis = welt.aufrufe.length;
  assertEquals((await start()).status, 200);
  fertig("ohne Störung");
  const anzahl = welt.aufrufe.length - basis;

  for (let i = 1; i <= anzahl; i++) {
    for (const art of ARTEN) {
      setzeZurueck();
      start = await vorbereiten();
      basis = welt.aufrufe.length;
      let wo = "";
      welt.stoerung = (a, nr) => {
        if (nr === basis + i) wo = `${art} bei ${i}/${anzahl}: ${a.methode} ${a.url}`;
        if (art === "abbruch") return nr >= basis + i ? "vorher" : undefined;
        return nr === basis + i ? art : undefined;
      };
      let { status } = await start();
      welt.stoerung = null;
      assertNotEquals(wo, "", "Störung nicht ausgelöst");
      if (status === 200) fertig(wo);
      for (let n = 0; status !== 200; n++) {
        assert(n < 3, `${wo}: kommt nicht zu Ende`);
        uhr.vor(3600);
        ({ status } = await start());
      }
      // und noch einmal dasselbe Ereignis
      uhr.vor(3600);
      assertEquals((await start()).status, 200, wo);
      fertig(wo);
      assertEquals(welt.unerwartet, [], wo);
    }
  }
  return anzahl * ARTEN.length;
}

const arten = () => outbox().map((z) => JSON.parse(z.raw_body).transaction?.txnKind ?? "order");

durchlauf("(3) Kauf über MAESTRO: jede Störung an jeder Stelle endet mit genau einer Meldung", async () => {
  const faelle = await jedeStoerung(async () => {
    schalter("an");
    const roh = ereignis("checkout.session.completed", await kaufUndBezahlung(NEUES_FORMULAR));
    return () => stelleEreignisZu(roh);
  }, (wo) => {
    assertEquals([arten(), gutschein().status, mails().length], [["charge"], "paid", 0], wo);
    assertEquals(outbox()[0].status, "pending", wo);
    assertEquals(vertragsverstoesse(JSON.parse(outbox()[0].raw_body)), [], wo);
    assertEquals(JSON.parse(outbox()[0].raw_body).voucher.recipientName, "Paul Muster", wo);
  });
  assert(faelle >= 12);
});

durchlauf("(3) Späte Zahlung über MAESTRO: jede Störung endet mit einer Bestell- und einer Zahlungsmeldung", async () => {
  await jedeStoerung(async () => {
    schalter("an");
    const session = await kaufUndBezahlung(NEUES_FORMULAR, false);
    await stelleEreignisZu(ereignis("checkout.session.completed", session));
    const roh = ereignis("checkout.session.async_payment_succeeded", schliesseAb(session.id, KUNDE));
    return () => stelleEreignisZu(roh);
  }, (wo) => assertEquals([arten(), gutschein().status], [["order", "charge"], "paid"], wo));
});

for (const alt of [false, true]) {
  const woher = alt ? "Altkauf" : "Kauf über MAESTRO";
  const bezahlterKauf = async () => {
    schalter("an");
    const session = alt ? schliesseAb(altkauf().session, KUNDE) : await kaufUndBezahlung(NEUES_FORMULAR);
    await stelleEreignisZu(ereignis("checkout.session.completed", session));
    uhr.vor(86400);
    return session.payment_intent as string;
  };
  durchlauf(`(3) Erstattung, ${woher}: jede Störung endet mit genau einer Meldung`, async () => {
    await jedeStoerung(async () => {
      const roh = ereignis("charge.refunded", erstatte(await bezahlterKauf(), 5000));
      return () => stelleEreignisZu(roh);
    }, (wo) => assertEquals(arten(), ["charge", "refund"], wo));
  });
  durchlauf(`(3) Rückbuchung, ${woher}: jede Störung endet mit genau einer Meldung`, async () => {
    await jedeStoerung(async () => {
      const roh = ereignis("charge.dispute.created", rueckbuchung(await bezahlterKauf(), 5000));
      return () => stelleEreignisZu(roh);
    }, (wo) => assertEquals(arten(), ["charge", "chargeback"], wo));
  });
}

durchlauf("(3) Dasselbe Ereignis zweimal gleichzeitig: eine Meldung, beide Antworten 200", async () => {
  schalter("an");
  const roh = ereignis("checkout.session.completed", await kaufUndBezahlung(NEUES_FORMULAR));
  const antworten = await Promise.all([stelleEreignisZu(roh), stelleEreignisZu(roh)]);
  await ruhe();
  assertEquals(antworten.map((a) => a.status), [200, 200]);
  assertEquals([arten(), outbox()[0].status], [["charge"], "pending"]);
});

/**
 * Führt `a` und `b` auf derselben Datenbank in jeder Verschränkung aus, bei der die zweite Verarbeitung vollständig zwischen zwei
 * Aufrufen der ersten läuft. Antworten mit 500 werden wie von Stripe wiederholt. Danach prüft `fertig` den Endstand.
 */
async function jedeVerschraenkung(vorbereiten: () => Promise<[string, string]>, fertig: (wo: string) => void): Promise<void> {
  for (const getauscht of [false, true]) {
    for (let stelle = 1, erreicht = true; erreicht; stelle++) {
      setzeZurueck();
      const paar = await vorbereiten();
      const [a, b] = getauscht ? [paar[1], paar[0]] : paar;
      const antworten: { status: number }[] = [];
      erreicht = false;
      let nr = 0;
      welt.schleuse = () => {
        if (++nr !== stelle) return undefined;
        erreicht = true;
        welt.schleuse = null;
        return stelleEreignisZu(b, false).then((r) => void antworten.push(r));
      };
      antworten.push(await stelleEreignisZu(a));
      welt.schleuse = null;
      if (!erreicht) break;
      const wo = `${getauscht ? "b vor a" : "a vor b"}, Stelle ${stelle}`;
      for (const roh of [a, b]) {
        uhr.vor(3600);
        assertEquals((await stelleEreignisZu(roh)).status, 200, wo);
      }
      fertig(wo);
      assertEquals(welt.unerwartet, [], wo);
    }
  }
}

durchlauf("(3) H1: unbezahlt und bezahlt gleichzeitig, der bezahlte Gutschein geht in keiner Verschränkung verloren", async () => {
  let faelle = 0;
  await jedeVerschraenkung(async () => {
    schalter("an");
    const session = await kaufUndBezahlung(NEUES_FORMULAR, false);
    const offen = ereignis("checkout.session.completed", session);
    return [offen, ereignis("checkout.session.async_payment_succeeded", schliesseAb(session.id, KUNDE))];
  }, (wo) => {
    faelle++;
    const zustellbar = outbox().filter((z) => z.status === "pending").map((z) => JSON.parse(z.raw_body));
    assertEquals(zustellbar.length, outbox().length, `${wo}: ${outbox().map((z) => z.status)}`);
    assertEquals(zustellbar.filter((p) => p.transaction && p.voucher.design === "festlich").length, 1, wo);
    assertEquals(gutschein().status, "paid", wo);
  });
  assert(faelle >= 8);
});

durchlauf("(3) H1: zwei verschiedene Ereignisse zur selben bezahlten Session gleichzeitig: ein zustellbarer Eintrag", async () => {
  await jedeVerschraenkung(async () => {
    schalter("an");
    const session = await kaufUndBezahlung(NEUES_FORMULAR);
    return [ereignis("checkout.session.completed", session), ereignis("checkout.session.async_payment_succeeded", session)];
  }, (wo) => assertEquals(outbox().map((z) => z.status), ["pending"], wo));
});

durchlauf("(3) Zustellung: jede Störung an jeder Stelle, MAESTRO verbucht genau einmal dieselben Bytes", async () => {
  // Der minütliche Aufruf: so lange, bis nichts mehr offen ist.
  await jedeStoerung(async () => {
    schalter("an");
    await stelleEreignisZu(ereignis("checkout.session.completed", await kaufUndBezahlung(NEUES_FORMULAR)));
    return async () => {
      const { status } = await stelleAnMaestroZu();
      return { status: status === 200 && outbox()[0].status === "sent" ? 200 : 500 };
    };
  }, (wo) => {
    assertEquals([...welt.maestro.angenommen.values()], [outbox()[0].raw_body], wo);
    assertEquals(new Set(anZiel("maestro").map((a) => a.koerper)).size, 1, wo);
    assertEquals(welt.maestro.verstoesse, [], wo);
  });
});

const ablehnung = (status: number, error: string) => () => new Response(JSON.stringify({ error }), { status });
for (const [status, fehler, ende, gemeldet] of [
  [503, "unavailable", "retry", 0],
  [422, "invalid", "retry", 1],
  [422, "testmodus_nicht_erlaubt", "failed", 1],
  [409, "payload_conflict", "failed", 1],
  [401, "invalid_signature", "failed", 1],
] as const) {
  durchlauf(`(3) MAESTRO antwortet ${status} ${fehler}: ${ende}, ${gemeldet ? "gemeldet" : "nicht gemeldet"}`, async () => {
    schalter("an");
    await stelleEreignisZu(ereignis("checkout.session.completed", await kaufUndBezahlung(NEUES_FORMULAR)));
    welt.maestro.antwort = ablehnung(status, fehler);
    await stelleAnMaestroZu();
    assertEquals(outbox()[0].status, ende);
    assertEquals(welt.meldungen.map((m) => [m.source, m.severity]), gemeldet ? [["edge:deliver-maestro-handoff:gutschein", "critical"]] : []);
    if (gemeldet) assert(!JSON.stringify(welt.meldungen).includes(KUNDE.email));
    if (ende === "retry") {
      welt.maestro.antwort = null;
      uhr.vor(86400);
      await stelleAnMaestroZu();
      assertEquals([outbox()[0].status, welt.maestro.angenommen.size], ["sent", 1]);
    }
  });
}

// ─── (4) Schalterwechsel zwischen Kauf und Webhook ───────────────────────
durchlauf("(4) Kauf bei aus, Zahlung bei an: der Shop stellt aus, MAESTRO nicht", async () => {
  schalter("aus");
  const session = await kaufUndBezahlung(ALTES_FORMULAR);
  schalter("an");
  await stelleEreignisZu(ereignis("checkout.session.completed", session));
  assertMatch(gutschein().code, CODE);
  assertEquals([gutschein().status, mails().length, outbox().length], ["paid", 1, 1]);
  assertEquals("voucher" in JSON.parse(outbox()[0].raw_body), false);
});

durchlauf("(4) Kauf bei an, Zahlung bei aus: MAESTRO stellt aus, der Shop nicht", async () => {
  schalter("an");
  const session = await kaufUndBezahlung(NEUES_FORMULAR);
  schalter("aus");
  await stelleEreignisZu(ereignis("checkout.session.completed", session));
  assertMatch(gutschein().code, /^MAESTRO-/);
  assertEquals([gutschein().status, mails().length, outbox().length], ["paid", 0, 1]);
  assertEquals(JSON.parse(outbox()[0].raw_body).voucher.design, "festlich");
});

durchlauf("(4) Kauf bei an, danach Übergabe ganz abgeschaltet: 500 und Meldung, nach dem Einschalten kommt der Gutschein", async () => {
  schalter("an");
  const roh = ereignis("checkout.session.completed", await kaufUndBezahlung(NEUES_FORMULAR));
  Deno.env.set("MAESTRO_HANDOFF_ENABLED", "false");
  assertEquals((await stelleEreignisZu(roh)).status, 500);
  assertEquals([welt.meldungen.length, outbox().length, mails().length, gutschein().status], [1, 0, 0, "pending"]);
  Deno.env.set("MAESTRO_HANDOFF_ENABLED", "true");
  assertEquals((await stelleEreignisZu(roh)).status, 200);
  assertEquals([outbox().length, gutschein().status], [1, "paid"]);
});

// ─── (5) Altkauf ohne order_number und voucher_route ─────────────────────
for (const wert of ["aus", "an"] as const) {
  durchlauf(`(5) Altkauf bei Schalter ${wert}: Kauf wie früher, Erstattung und Rückbuchung mit der Nummer des Kaufs`, async () => {
    schalter(wert);
    const session = schliesseAb(altkauf().session, KUNDE);
    const pi = session.payment_intent;
    assertEquals((await stelleEreignisZu(ereignis("checkout.session.completed", session))).status, 200);
    assertMatch(gutschein().code, CODE);
    assertEquals([gutschein().status, mails().length, lexoffice().length], ["paid", 1, 0]);

    uhr.vor(86400);
    assertEquals((await stelleEreignisZu(ereignis("charge.refunded", erstatte(pi, 2000)))).status, 200);
    uhr.vor(86400);
    assertEquals((await stelleEreignisZu(ereignis("charge.dispute.created", rueckbuchung(pi, 3000)))).status, 200);
    await stelleAnMaestroZu();
    const gesendet = anZiel("maestro").map((a) => a.koerper);
    const p = gesendet.map((r) => JSON.parse(r));
    assertEquals(p.map((x) => x.transaction.txnKind), ["charge", "refund", "chargeback"]);
    for (const x of p) {
      assertEquals([x.sourceOrderId, x.orderNumber, x.customerEmail, x.amountTotalCents, x.orderKind, x.livemode, x.voucher],
        [session.id, `session-${session.id}`, KUNDE.email, 5000, "voucher", undefined, undefined]);
    }
    await pruefeMeldung("altkauf-kauf", gesendet[0]);
    await pruefeMeldung("altkauf-teilerstattung", gesendet[1]);
    await pruefeMeldung("altkauf-rueckbuchung", gesendet[2]);
  });
}

// ─── (6) Übrige Bestellarten unverändert ─────────────────────────────────
const referenz: Record<string, Aufnahme> = JSON.parse(await Deno.readTextFile(new URL("./referenz/bestand.json", import.meta.url)));
assertEquals(Object.keys(referenz), Object.keys(ABLAEUFE));
/** Nur über den gemeinten Zahlungspfad im Webhook wird diese Function gerufen: sonst vergliche der Test einen leeren Ablauf. */
const PFAD_BELEG: Record<string, string> = {
  "Angebot über Zahlungslink": "create-lexoffice-invoice",
  "Angebot, Anzahlung": "create-lexoffice-invoice",
  "Angebot mit Optionen, Anzahlung": "create-lexoffice-downpayment-invoice",
  "Angebot mit Optionen, voll bezahlt": "create-manual-invoice",
  "Zahlungsplan, Anzahlung": "create-lexoffice-downpayment-invoice",
  "Zahlungsplan, Restzahlung": "create-lexoffice-final-invoice",
  "Zahlungslink pro Person": "create-lexoffice-final-invoice",
  "Restzahlung über Zahlungslink": "create-lexoffice-final-invoice",
};
for (const name of Object.keys(ABLAEUFE)) {
  durchlauf(`(6) ${name}: Übergaben bytegleich und Nebenwirkungen gleich wie vor der Umstellung`, async () => {
    const jetzt = await spiele(name);
    assertEquals(jetzt.uebergaben, referenz[name].uebergaben);
    assertEquals(jetzt.wirkungen, referenz[name].wirkungen);
    assertEquals(jetzt.antworten, referenz[name].antworten);
    // Die Referenz enthält, was sie soll.
    if (PFAD_BELEG[name]) assertEquals(anZiel("function").filter((a) => a.url.endsWith(`/${PFAD_BELEG[name]}`)).length, 1);
    const art = (r: string) => JSON.parse(r).transaction?.txnKind ?? "order";
    const erwartet = name === "Gutschein-Altkauf" ? ["charge"] : ["charge", "refund", "refund", "chargeback"];
    assertEquals(jetzt.uebergaben.map(art), name.includes("erst unbezahlt") ? ["order", ...erwartet] : erwartet);
  });
}

// ─── (7) Stripe nicht erreichbar ─────────────────────────────────────────
for (const ausfall of ["netz", "http500"] as const) {
  for (const alt of [false, true]) {
    for (const art of ["Rückbuchung", "Erstattung"] as const) {
      durchlauf(`(7) ${art} (${alt ? "Altkauf" : "über MAESTRO"}), Stripe gestört (${ausfall}): 500 und Meldung, danach nachgeholt`, async () => {
        schalter("an");
        const session = alt ? schliesseAb(altkauf().session, KUNDE) : await kaufUndBezahlung(NEUES_FORMULAR);
        await stelleEreignisZu(ereignis("checkout.session.completed", session));
        const pi = session.payment_intent;
        const roh = art === "Rückbuchung" ? ereignis("charge.dispute.created", rueckbuchung(pi, 5000)) : ereignis("charge.refunded", erstatte(pi, 5000));
        const mailsVorher = mails().length;

        welt.stripe.ausfall = ausfall;
        assertEquals((await stelleEreignisZu(roh)).status, 500);
        assertEquals([outbox().length, mails().length], [1, mailsVorher]);
        assertEquals(welt.meldungen.map((m) => [m.source, m.severity]), [["edge:handle-stripe-webhook", "critical"]]);
        assert(welt.meldungen[0].message.includes("bei Stripe nicht ladbar"), welt.meldungen[0].message);

        welt.stripe.ausfall = null;
        uhr.vor(3600);
        assertEquals((await stelleEreignisZu(roh)).status, 200);
        assertEquals(arten(), ["charge", art === "Rückbuchung" ? "chargeback" : "refund"]);
      });
    }
  }
}

/** Bezahlte Zahlung und danach ein Ereignis, das bei Stripe nachsehen muss. */
async function gegenbuchung(session: { payment_intent: string; id: string }, art: "Rückbuchung" | "Erstattung"): Promise<string> {
  await stelleEreignisZu(ereignis("checkout.session.completed", session));
  uhr.vor(3600);
  const pi = session.payment_intent;
  return art === "Rückbuchung" ? ereignis("charge.dispute.created", rueckbuchung(pi, 5000)) : ereignis("charge.refunded", erstatte(pi, 5000));
}

for (const art of ["Rückbuchung", "Erstattung"] as const) {
  for (const ausfall of [{ art: "recht" }, { art: "fehlt" }, { art: "recht", nur: "/v1/checkout/sessions" }] as const) {
    const lage = `${ausfall.art}${"nur" in ausfall ? ", nur Sessions" : ""}`;
    durchlauf(`(7) M2: Catering-${art}, Stripe lehnt endgültig ab (${lage}): läuft weiter wie bisher und wird gemeldet`, async () => {
      const roh = await gegenbuchung(schliesseAb(catering("CAT-BESTELLUNG-14-12-2026-100009").session, KUNDE), art);
      welt.stripe.ausfall = ausfall;
      assertEquals((await stelleEreignisZu(roh)).status, 200);
      const p = JSON.parse(outbox()[1].raw_body);
      assertEquals([outbox().length, p.sourceOrderId, p.orderKind], [2, "pi_000001", undefined]);
      assertEquals(welt.meldungen.map((m) => [m.source, m.severity]), [["edge:handle-stripe-webhook:gutschein", "error"]]);
      assert(welt.meldungen[0].message.includes("pi_000001"));
    });
    for (const alt of [false, true]) {
      if (!alt && "nur" in ausfall) continue; // der neue Weg braucht die Session nicht
      durchlauf(`(7) M2: Gutschein-${art} (${alt ? "Altkauf" : "über MAESTRO"}), Stripe lehnt endgültig ab (${lage}): 500, nie Ersatzwerte`, async () => {
        schalter("an");
        const roh = await gegenbuchung(alt ? schliesseAb(altkauf().session, KUNDE) : await kaufUndBezahlung(NEUES_FORMULAR), art);
        welt.stripe.ausfall = ausfall;
        assertEquals((await stelleEreignisZu(roh)).status, 500);
        assertEquals([arten(), welt.meldungen.map((m) => m.severity)], [["charge"], ["critical"]]);
        welt.stripe.ausfall = null;
        assertEquals((await stelleEreignisZu(roh)).status, 200);
        assertEquals(JSON.parse(outbox()[1].raw_body).sourceOrderId, JSON.parse(outbox()[0].raw_body).sourceOrderId);
      });
    }
  }
  durchlauf(`(7) M2: Catering-${art}, Stripe vorübergehend gestört: 500 ohne Nebenwirkung, danach einmal nachgeholt`, async () => {
    const roh = await gegenbuchung(schliesseAb(catering("CAT-BESTELLUNG-14-12-2026-100009").session, KUNDE), art);
    const vorher = mails().length;
    welt.stripe.ausfall = "http500";
    assertEquals((await stelleEreignisZu(roh)).status, 500);
    assertEquals([outbox().length, mails().length], [1, vorher]);
    welt.stripe.ausfall = null;
    assertEquals((await stelleEreignisZu(roh)).status, 200);
    assertEquals([outbox().length, mails().length], [2, vorher + 1]);
  });
}
