// Gutscheinverkauf über MAESTRO: Schalter, Angaben, Payload, Doppelzustellung, Erstattung, Rückbuchung, Fehlerfälle.
// Ohne Netz: Datenbank und Stripe sind Attrappen.
import { assert, assertEquals, assertFalse, assertRejects } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import {
  begrenzeText,
  bestimmeGutscheinWeg,
  findeGutscheinKauf,
  gutscheinBestellnummer,
  gutscheinMetadaten,
  type GutscheinSession,
  GutscheinUebergabeError,
  gutscheinZustellMeldung,
  istMaestroGutschein,
  leseMotivwahl,
  uebergebeGutscheinErstattung,
  uebergebeGutscheinKauf,
  uebergebeGutscheinRueckbuchung,
} from "./gutscheinMaestro.ts";
import { buildOrderPayload, shopFieldsFromCatering, shopFieldsFromGift } from "./maestroHandoff.ts";

Deno.env.set("MAESTRO_HANDOFF_ENABLED", "true");

// deno-lint-ignore no-explicit-any
type Zeile = Record<string, any>;

/** Kleine Tabellen-Attrappe: select/insert/update mit eq-Filtern, eindeutige delivery_event_id. */
function datenbank(vouchers: Zeile[] = [], fehler: Record<string, string> = {}) {
  const tabellen: Record<string, Zeile[]> = { vouchers, maestro_handoff_outbox: [] };
  const db = {
    from(t: string) {
      const filter: [string, unknown][] = [];
      let patch: Zeile | null = null;
      const treffer = () => tabellen[t].filter((z) => filter.every(([k, v]) => z[k] === v));
      const f = (op: string) => (fehler[`${t}.${op}`] ? { message: fehler[`${t}.${op}`] } : null);
      // deno-lint-ignore no-explicit-any
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => (filter.push([k, v]), q),
        neq: () => q,
        update: (p: Zeile) => (patch = p, q),
        maybeSingle: () => Promise.resolve({ data: f("select") ? null : treffer()[0] ?? null, error: f("select") }),
        insert: (z: Zeile) => {
          if (f("insert")) return Promise.resolve({ error: f("insert") });
          if (tabellen[t].some((x) => x.delivery_event_id === z.delivery_event_id)) return Promise.resolve({ error: { message: "duplicate key" } });
          tabellen[t].push({ id: String(tabellen[t].length + 1), ...z });
          return Promise.resolve({ error: null });
        },
        // deno-lint-ignore no-explicit-any
        then: (ok: any) => {
          if (patch && !f("update")) treffer().forEach((z) => Object.assign(z, patch));
          return Promise.resolve({ error: patch ? f("update") : null }).then(ok);
        },
      };
      return q;
    },
  };
  return { db, vouchers, outbox: tabellen.maestro_handoff_outbox };
}

const VOUCHER_ID = "3f2b8c1a-9d4e-4f6a-8b7c-1d2e3f4a5b6c";
const NUMMER = "GS-3F2B8C1A9D4E4F6A";
const vormerkung = (): Zeile => ({
  id: VOUCHER_ID, code: "MAESTRO-PLATZHALTER", status: "pending", amount_cents: 5000,
  recipient_name: "Paul", purchaser_name: "Karin", message: "Alles Gute!\nDeine Karin",
});
const md = gutscheinMetadaten({ voucherId: VOUCHER_ID, weg: "maestro", kaeuferEmail: "kauf@example.com", language: "de", design: "geburtstag", occasion: "Zum 40." });
const session = (x: Partial<GutscheinSession> = {}): GutscheinSession => ({
  id: "cs_1", livemode: true, payment_status: "paid", payment_intent: "pi_1", amount_total: 5000, currency: "eur",
  customer_details: { name: "Karin Beispiel", email: "kauf@example.com" }, metadata: md.session, ...x,
});
const ereignis = { id: "evt_1", created: 1_797_000_000 };

// ── Schalter ──
const wegEingabe = { schalter: "an", testadresse: undefined, kaeuferEmail: "kauf@example.com", empfaengerEmail: null, handoffAktiv: true };

Deno.test("Schalter: fehlt, leer, aus -> Shop ohne Meldung", () => {
  for (const schalter of [undefined, "", " ", "aus"]) assertEquals(bestimmeGutscheinWeg({ ...wegEingabe, schalter }), { weg: "shop" });
});

Deno.test("Schalter: unbekannter Wert -> Shop mit Meldung, ohne den Wert zu nennen", () => {
  for (const schalter of ["true", "AN", "on", "geheim123"]) {
    const r = bestimmeGutscheinWeg({ ...wegEingabe, schalter });
    assertEquals(r.weg, "shop");
    assert(r.fehler && !r.fehler.includes("geheim123"));
  }
});

Deno.test("Schalter test: nur die Testadresse, Groß-/Kleinschreibung egal; ohne Testadresse Shop mit Meldung", () => {
  const test = { ...wegEingabe, schalter: "test", testadresse: " Kauf@Example.com " };
  assertEquals(bestimmeGutscheinWeg(test), { weg: "maestro" });
  assertEquals(bestimmeGutscheinWeg({ ...test, kaeuferEmail: "andere@example.com" }), { weg: "shop" });
  const ohne = bestimmeGutscheinWeg({ ...test, testadresse: "" });
  assertEquals(ohne.weg, "shop");
  assert(ohne.fehler);
});

Deno.test("Schalter an: MAESTRO; ohne Übergabe oder mit zugesagter Direktzustellung Shop mit Meldung", () => {
  assertEquals(bestimmeGutscheinWeg(wegEingabe), { weg: "maestro" });
  for (const x of [{ handoffAktiv: false }, { empfaengerEmail: "paul@example.com" }]) {
    const r = bestimmeGutscheinWeg({ ...wegEingabe, ...x });
    assertEquals(r.weg, "shop");
    assert(r.fehler && !r.fehler.includes("paul@"));
  }
});

// ── Angaben ──
Deno.test("Motivwahl: altes Formular, gültig, unbekannt, Anlass begrenzt", () => {
  assertEquals(leseMotivwahl({}), { ok: true, neuesFormular: false });
  assertEquals(leseMotivwahl(null), { ok: true, neuesFormular: false });
  assertEquals(leseMotivwahl({ design: "schlicht", occasion: "  " }), { ok: true, neuesFormular: true, design: "schlicht", occasion: undefined });
  for (const design of ["ostern", "", null, 3]) assertFalse(leseMotivwahl({ design }).ok);
  const lang = leseMotivwahl({ design: "festlich", occasion: "x".repeat(60) });
  assert(lang.ok && lang.occasion?.length === 40);
});

Deno.test("Text: Länge in Zeichen (Emoji = 1), Steuerzeichen raus, Umbruch nur mehrzeilig", () => {
  assertEquals(Array.from(begrenzeText("🎁".repeat(90), 80)!).length, 80);
  assertEquals(begrenzeText("a\r\nb\u0000", 10, true), "a\nb");
  assertEquals(begrenzeText("a\nb", 10), "a b");
  assertEquals(begrenzeText("x\ud83d", 10), "x");
  for (const leer of ["", "  \n ", null, undefined, 5, {}]) assertEquals(begrenzeText(leer, 10, true), undefined);
});

Deno.test("Metadaten: feste Nummer an Session und PaymentIntent, Stripe-Grenzen, Widmung und Namen fehlen", () => {
  const voll = gutscheinMetadaten({ voucherId: VOUCHER_ID, weg: "maestro", kaeuferEmail: `${"a".repeat(242)}@example.com`, language: "en", design: "festlich", occasion: "🎁".repeat(40) });
  assertEquals(gutscheinBestellnummer(VOUCHER_ID), NUMMER);
  for (const m of [voll.session, voll.paymentIntent]) {
    assertEquals(m.order_number, NUMMER);
    assertEquals(m.voucher_route, "maestro");
    for (const [k, v] of Object.entries(m)) assert(k.length <= 40 && v.length <= 500, k);
  }
  assertFalse("voucher_occasion" in voll.paymentIntent);
  const alt = gutscheinMetadaten({ voucherId: VOUCHER_ID, weg: "shop", kaeuferEmail: "k@example.com", language: "de" });
  assertEquals(alt.session, { order_type: "voucher", voucher_id: VOUCHER_ID, order_number: NUMMER, voucher_route: "shop", purchaser_email: "k@example.com", language: "de" });
});

Deno.test("Weg gilt ab dem Kauf: nur voucher_route entscheidet; Altkäufe und Shop-Weg laufen wie bisher", () => {
  assert(istMaestroGutschein(md.session));
  assertFalse(istMaestroGutschein({ order_type: "voucher", voucher_id: "v" }));
  assertFalse(istMaestroGutschein({ order_type: "voucher", voucher_route: "shop" }));
  assertFalse(istMaestroGutschein({ order_type: "catering", voucher_route: "maestro" }));
  assertFalse(istMaestroGutschein(null));
});

// ── Kauf ──
Deno.test("Kauf bezahlt: Payload nach Vertrag, kein Code, Vormerkung bezahlt", async () => {
  const d = datenbank([vormerkung()]);
  assertEquals(await uebergebeGutscheinKauf(d.db, session(), ereignis), { hinweis: undefined });
  assertEquals(d.outbox.length, 1);
  assertEquals(JSON.parse(d.outbox[0].raw_body), {
    deliveryEventId: `order_${NUMMER}_cs_1`,
    sourceSystem: "events-storia-v1",
    sourceOrderId: NUMMER,
    orderNumber: NUMMER,
    customerName: "Karin Beispiel",
    customerEmail: "kauf@example.com",
    amountTotalCents: 5000,
    transaction: {
      provider: "stripe", providerTransactionId: "pi_1", providerEventId: "evt_1", txnKind: "charge", status: "succeeded",
      amountCents: 5000, currency: "eur", paymentType: "full", occurredAt: new Date(ereignis.created * 1000).toISOString(),
    },
    orderKind: "voucher",
    lines: [{ name: "Gutschein 50,00 EUR", qty: 1, unitCents: 5000 }],
    paymentStatus: "paid",
    voucher: { design: "geburtstag", occasion: "Zum 40.", recipientName: "Paul", dedication: "Alles Gute!\nDeine Karin", fromName: "Karin" },
    livemode: true,
  });
  assertFalse(d.outbox[0].raw_body.includes("PLATZHALTER"));
  assertEquals([d.vouchers[0].status, d.vouchers[0].code], ["paid", "MAESTRO-PLATZHALTER"]);
});

Deno.test("Kauf ohne Angaben: voucher ist da und leer; livemode false wird gemeldet", async () => {
  const d = datenbank([{ ...vormerkung(), recipient_name: null, purchaser_name: null, message: "  " }]);
  const { voucher_design: _d, voucher_occasion: _o, ...nackt } = md.session;
  await uebergebeGutscheinKauf(d.db, session({ metadata: nackt, livemode: false }), ereignis);
  const p = JSON.parse(d.outbox[0].raw_body);
  assertEquals(p.voucher, {});
  assertEquals(p.livemode, false);
});

Deno.test("Doppelzustellung: gleiches oder anderes Ereignis, geänderte Vormerkung -> ein unveränderter Eintrag", async () => {
  const d = datenbank([vormerkung()]);
  await uebergebeGutscheinKauf(d.db, session(), ereignis);
  const roh = d.outbox[0].raw_body;
  d.vouchers[0].recipient_name = "geändert";
  await uebergebeGutscheinKauf(d.db, session(), ereignis);
  await uebergebeGutscheinKauf(d.db, session(), { id: "evt_2", created: ereignis.created + 60 });
  assertEquals(d.outbox.length, 1);
  assertEquals([d.outbox[0].raw_body, d.outbox[0].status], [roh, "pending"]);
});

Deno.test("Zwei unabhängige Verarbeitungen desselben Ereignisses bauen bytegleich", async () => {
  const [a, b] = [datenbank([vormerkung()]), datenbank([vormerkung()])];
  await uebergebeGutscheinKauf(a.db, session(), ereignis);
  await new Promise((r) => setTimeout(r, 5));
  await uebergebeGutscheinKauf(b.db, session(), ereignis);
  assertEquals(a.outbox[0].raw_body, b.outbox[0].raw_body);
});

Deno.test("Erst unbezahlt, später bezahlt: zwei Meldungen, beide mit voucher; Vormerkung erst dann bezahlt", async () => {
  const d = datenbank([vormerkung()]);
  await uebergebeGutscheinKauf(d.db, session({ payment_status: "unpaid" }), ereignis);
  assertEquals(d.vouchers[0].status, "pending");
  const spaeter = { id: "evt_9", created: ereignis.created + 86_400 };
  await uebergebeGutscheinKauf(d.db, session(), spaeter);
  await uebergebeGutscheinKauf(d.db, session(), spaeter);
  const [offen, zahlung] = d.outbox.map((z) => JSON.parse(z.raw_body));
  assertEquals(d.outbox.length, 2);
  assertFalse("transaction" in offen);
  assertEquals(offen.paymentStatus, "unpaid");
  assertEquals([offen.deliveryEventId, zahlung.deliveryEventId], [`unpaid_${NUMMER}_cs_1`, `order_${NUMMER}_cs_1`]);
  assertEquals(zahlung.voucher, offen.voucher);
  assertEquals(d.vouchers[0].status, "paid");
});

Deno.test("Kauf: jeder Fehler bricht ab (500), nichts geht still verloren", async () => {
  for (const f of [{ "vouchers.select": "weg" }, { "maestro_handoff_outbox.select": "weg" }, { "maestro_handoff_outbox.insert": "weg" }, { "vouchers.update": "weg" }]) {
    const d = datenbank([vormerkung()], f as unknown as Record<string, string>);
    await assertRejects(() => uebergebeGutscheinKauf(d.db, session(), ereignis), GutscheinUebergabeError);
  }
  await assertRejects(() => uebergebeGutscheinKauf(datenbank([vormerkung()]).db, session({ metadata: { order_type: "voucher" } }), ereignis), GutscheinUebergabeError);
  Deno.env.set("MAESTRO_HANDOFF_ENABLED", "false");
  try {
    await assertRejects(() => uebergebeGutscheinKauf(datenbank([vormerkung()]).db, session(), ereignis), GutscheinUebergabeError);
  } finally {
    Deno.env.set("MAESTRO_HANDOFF_ENABLED", "true");
  }
});

Deno.test("Kauf: Status-Update scheitert, Wiederholung holt nur das Update nach", async () => {
  const fehler: Record<string, string> = { "vouchers.update": "weg" };
  const d = datenbank([vormerkung()], fehler);
  await assertRejects(() => uebergebeGutscheinKauf(d.db, session(), ereignis), GutscheinUebergabeError);
  delete fehler["vouchers.update"];
  await uebergebeGutscheinKauf(d.db, session(), ereignis);
  assertEquals([d.outbox.length, d.vouchers[0].status], [1, "paid"]);
});

Deno.test("Kauf: Vormerkung fehlt -> Gutschein ohne Namen, mit Motiv, und Hinweis", async () => {
  const d = datenbank([]);
  const { hinweis } = await uebergebeGutscheinKauf(d.db, session(), ereignis);
  assert(hinweis);
  const p = JSON.parse(d.outbox[0].raw_body);
  assertEquals(p.voucher, { design: "geburtstag", occasion: "Zum 40." });
  assertEquals(p.lines[0].unitCents, 5000);
});

// ── Andere Bestellarten ──
Deno.test("Andere Bestellarten: voucher und livemode kommen nie in den Payload", () => {
  const basis = { deliveryEventId: "d", sourceOrderId: "s", orderNumber: "s", customerName: "T", customerEmail: "t@example.com", amountTotalCents: 100 };
  const catering = shopFieldsFromCatering({ items: [{ id: "a", name: "Pizza", quantity: 1, price: 1 }], is_pickup: true }, null, "paid");
  const korb = shopFieldsFromGift({ handover: "pickup" }, [{ basket_name: "K", variant_label: "R", qty: 1, unit_price_cents: 100 }], "paid");
  for (const shop of [catering, korb, null]) {
    const vorher = buildOrderPayload({ ...basis, shop });
    assertFalse("voucher" in vorher || "livemode" in vorher);
    assertEquals(buildOrderPayload({ ...basis, shop, voucher: { design: "festlich" }, livemode: true }), vorher);
  }
});

// ── Erstattung und Rückbuchung ──
interface Plan { pi?: Zeile; charge?: Zeile; sessions?: Zeile[]; refunds?: Zeile[]; kaputt?: string }
function stripe(plan: Plan) {
  const aufrufe: string[] = [];
  // deno-lint-ignore no-explicit-any
  const antwort = (name: string, wert: unknown): Promise<any> => {
    aufrufe.push(name);
    return plan.kaputt === name ? Promise.reject(new Error("connection error")) : Promise.resolve(wert);
  };
  return {
    aufrufe,
    paymentIntents: { retrieve: (_: string) => antwort("pi", { amount: 5000, livemode: true, metadata: {}, ...plan.pi }) },
    charges: { retrieve: (_: string) => antwort("charge", plan.charge ?? {}) },
    refunds: { list: () => antwort("refunds", { data: plan.refunds ?? [] }) },
    checkout: { sessions: { list: () => antwort("sessions", { data: plan.sessions ?? [] }) } },
  };
}
const dispute = { id: "dp_1", amount: 2000, currency: "eur", payment_intent: "pi_1", charge: "ch_1" };
const zurDispute = { paymentIntent: "pi_1", charge: "ch_1" };
const findeKauf = async (s: ReturnType<typeof stripe>, z: Parameters<typeof findeGutscheinKauf>[2]) =>
  (await findeGutscheinKauf(datenbank().db, s, z)).kauf;

Deno.test("Rückbuchung mit order_number: Nummer, Käufer und Bestellsumme des Kaufs, Streitbetrag nur in der Transaktion", async () => {
  const d = datenbank();
  const s = stripe({ pi: { metadata: md.paymentIntent } });
  const kauf = await findeKauf(s, zurDispute);
  await uebergebeGutscheinRueckbuchung(d.db, kauf!, dispute, ereignis);
  await uebergebeGutscheinRueckbuchung(d.db, kauf!, dispute, ereignis);
  assertEquals(s.aufrufe, ["pi"]);
  assertEquals(d.outbox.length, 1);
  assertEquals(JSON.parse(d.outbox[0].raw_body), {
    deliveryEventId: "dispute_evt_1", sourceSystem: "events-storia-v1", sourceOrderId: NUMMER, orderNumber: NUMMER,
    customerName: "", customerEmail: "kauf@example.com", amountTotalCents: 5000, orderKind: "voucher", livemode: true,
    transaction: {
      provider: "stripe", providerTransactionId: "dp_1", providerEventId: "evt_1", txnKind: "chargeback", status: "succeeded",
      amountCents: 2000, currency: "eur", occurredAt: new Date(ereignis.created * 1000).toISOString(),
    },
  });
});

Deno.test("Rückbuchung ohne order_number (Altkauf): Nummern der Session, kein livemode; Adresse notfalls von der Charge", async () => {
  const alt = { id: "cs_alt", metadata: { order_type: "voucher", voucher_id: "v", purchaser_email: "alt@example.com" } };
  const kauf = await findeKauf(stripe({ sessions: [alt] }), zurDispute);
  assertEquals(kauf, {
    weg: "shop", sourceOrderId: "cs_alt", orderNumber: "session-cs_alt", customerEmail: "alt@example.com", customerName: "",
    amountTotalCents: 5000, livemode: undefined,
  });
  const ohneAdresse = { id: "cs_alt", metadata: { order_type: "voucher" } };
  const b = await findeKauf(stripe({ sessions: [ohneAdresse], charge: { billing_details: { email: null }, receipt_email: "beleg@example.com" } }), zurDispute);
  assertEquals(b?.customerEmail, "beleg@example.com");
  await assertRejects(() => findeKauf(stripe({ sessions: [ohneAdresse] }), zurDispute), GutscheinUebergabeError);
});

Deno.test("Nicht ladbar: Fehler statt Ersatzwerte", async () => {
  for (const kaputt of ["pi", "sessions"]) {
    await assertRejects(() => findeKauf(stripe({ kaputt }), zurDispute), GutscheinUebergabeError);
  }
  await assertRejects(() => findeKauf(stripe({ pi: { metadata: { order_type: "voucher" } } }), zurDispute), GutscheinUebergabeError);
  await assertRejects(() => findeKauf(stripe({ pi: { metadata: md.paymentIntent, amount: undefined } }), zurDispute), GutscheinUebergabeError);
});

Deno.test("Keine Gutscheinzahlung: null, und erkennbare Arten ohne einen einzigen Stripe-Aufruf", async () => {
  const s = stripe({});
  for (const metadaten of [{ order_type: "gift_basket", order_number: "GK-1" }, { order_number: "CAT-1" }] as Record<string, string>[]) {
    assertEquals(await findeKauf(s, { ...zurDispute, metadaten }), null);
  }
  assertEquals(await findeKauf(s, { paymentIntent: null, charge: "ch_1" }), null);
  assertEquals(s.aufrufe, []);
  assertEquals(await findeKauf(stripe({ pi: { metadata: { order_type: "gift_basket" } } }), zurDispute), null);
  assertEquals(await findeKauf(stripe({ sessions: [{ id: "cs", metadata: { order_type: "catering", order_number: "CAT-1" } }] }), zurDispute), null);
  assertEquals(await findeKauf(stripe({ sessions: [] }), zurDispute), null);
});

Deno.test("Erstattung: einzelne Erstattung mit eigener Id; Liste nachgeladen, spätere und gescheiterte zählen nicht", async () => {
  const d = datenbank();
  const s = stripe({
    pi: { metadata: md.paymentIntent },
    refunds: [
      { id: "re_spaeter", amount: 900, created: ereignis.created + 100 },
      { id: "re_kaputt", amount: 800, created: ereignis.created, status: "failed" },
      { id: "re_2", amount: 1500, created: ereignis.created - 1, status: "succeeded" },
      { id: "re_1", amount: 1000, created: ereignis.created - 500, status: "succeeded" },
    ],
  });
  const kauf = await findeKauf(s, { paymentIntent: "pi_1", charge: "ch_1", metadaten: md.paymentIntent });
  await uebergebeGutscheinErstattung(d.db, s, kauf!, { id: "ch_1", currency: "eur" }, ereignis);
  const p = JSON.parse(d.outbox[0].raw_body);
  assertEquals([p.deliveryEventId, p.sourceOrderId, p.orderKind, p.amountTotalCents, p.livemode], ["refund_evt_1", NUMMER, "voucher", 5000, true]);
  assertEquals([p.transaction.txnKind, p.transaction.providerTransactionId, p.transaction.amountCents], ["refund", "re_2", 1500]);

  const mit = datenbank();
  await uebergebeGutscheinErstattung(mit.db, stripe({ kaputt: "refunds" }), kauf!, { id: "ch_1", refunds: { data: [{ id: "re_x", amount: 5000, created: ereignis.created }] } }, ereignis);
  assertEquals(mit.outbox.length, 1);
  await assertRejects(() => uebergebeGutscheinErstattung(datenbank().db, stripe({ kaputt: "refunds" }), kauf!, { id: "ch_1" }, ereignis), GutscheinUebergabeError);
  await assertRejects(() => uebergebeGutscheinErstattung(datenbank().db, stripe({}), kauf!, { id: "ch_1" }, ereignis), GutscheinUebergabeError);
});

Deno.test("Übergabe ausgeschaltet: MAESTRO-Gutschein wirft, Shop-Gutschein bleibt still wie bisher", async () => {
  const kauf = (await findeKauf(stripe({ pi: { metadata: md.paymentIntent } }), zurDispute))!;
  Deno.env.set("MAESTRO_HANDOFF_ENABLED", "false");
  try {
    await assertRejects(() => uebergebeGutscheinRueckbuchung(datenbank().db, kauf, dispute, ereignis), GutscheinUebergabeError);
    const d = datenbank();
    await uebergebeGutscheinRueckbuchung(d.db, { ...kauf, weg: "shop" }, dispute, ereignis);
    assertEquals(d.outbox.length, 0);
  } finally {
    Deno.env.set("MAESTRO_HANDOFF_ENABLED", "true");
  }
});

// ── Zustellung ──
Deno.test("Zustellmeldung: nur Gutscheine, nur Ablehnung oder Aufgabe, ohne Kundendaten", () => {
  const roh = JSON.stringify({ orderKind: "voucher", orderNumber: NUMMER, customerEmail: "kauf@example.com", voucher: { recipientName: "Paul" }, transaction: { txnKind: "charge" } });
  const abgelehnt = { httpStatus: 422, errorCode: "validation_error", isTransient: false };
  const voruebergehend = { httpStatus: 503, isTransient: true };
  const text = gutscheinZustellMeldung(roh, abgelehnt, false);
  assert(text?.includes(NUMMER) && !text.includes("kauf@") && !text.includes("Paul"));
  assertEquals(gutscheinZustellMeldung(roh, voruebergehend, false), null);
  assert(gutscheinZustellMeldung(roh, voruebergehend, true));
  assertEquals(gutscheinZustellMeldung(JSON.stringify({ orderKind: "catering" }), abgelehnt, true), null);
  assertEquals(gutscheinZustellMeldung("kein json", abgelehnt, true), null);
});
