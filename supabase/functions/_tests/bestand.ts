// Zahlungen der übrigen Bestellarten (Catering, Event, Geschenkkorb, Angebot, Anzahlung, Restzahlung) und Altkäufe von Gutscheinen als feste Abläufe.
// Verglichen wird mit referenz/bestand.json: dieselben Abläufe auf dem Stand d79f80e2 (origin/main vor der Gutscheinumstellung).
// Einzige gewollte Abweichung vom alten Stand: der Link „Vertrag widerrufen“ in der Kundenmail des Geschenkkorbs (giftMail.ts, § 356a BGB);
// die Referenz wurde mit d79f80e2 plus genau dieser Änderung aufgenommen (zwei Mail-Hashes: Geschenkkorb, Catering mit Geschenkkorb).
//
// Neu aufnehmen (nur gegen den alten Stand, nie gegen den eigenen Branch):
//   git archive d79f80e2 supabase/functions src/integrations/supabase/types.ts | tar -x -C <ordner>
//   DURCHLAUF_WURZEL=<ordner>/supabase/functions deno run -A --no-lock --node-modules-dir=none \
//     supabase/functions/_tests/referenz/aufnehmen.ts

import { ereignis, erstatte, lege, legeSession, outbox, rueckbuchung, ruhe, schliesseAb, setzeZurueck, stelleEreignisZu, uhr, welt } from "./umgebung.ts";

const KUNDE = { name: "Karin Muster", email: "karin.muster@example.com", phone: "+49 89 000000" };

interface Bestellung {
  session: string;
  betrag: number;
}

export function catering(nummer: string, korb?: { id: string; nummer: string; cents: number }): Bestellung {
  lege("catering_orders", {
    order_number: nummer, customer_name: KUNDE.name, customer_email: KUNDE.email, customer_phone: KUNDE.phone, company_name: "Muster GmbH",
    billing_name: "Muster GmbH", billing_street: "Musterweg 1", billing_zip: "80333", billing_city: "München", billing_country: "Deutschland",
    delivery_street: "Musterweg 1", delivery_zip: "80333", delivery_city: "München", delivery_floor: "2. OG", has_elevator: true,
    is_pickup: false, desired_date: "2026-12-20", desired_time: "12:30", calculated_distance_km: 3.2, delivery_cost: 25,
    minimum_order_surcharge: 0, total_amount: 265.5, status: "pending", payment_status: "pending", payment_method: "stripe",
    items: [{ id: "antipasti-misti", name: "Antipasti Misti", quantity: 10, price: 18.5 }, { id: "tiramisu", name: "Tiramisù", quantity: 10, price: 5.55 }],
  });
  const betrag = 26550 + (korb?.cents ?? 0);
  const metadata: Record<string, string> = { order_number: nummer, customer_name: KUNDE.name, order_type: "catering", payment_method_selected: "stripe" };
  if (korb) Object.assign(metadata, { gift_order_id: korb.id, gift_order_number: korb.nummer });
  return { session: legeSession({ metadata, amount_total: betrag, customer_email: KUNDE.email }), betrag };
}

function korbZeile(nummer: string, mitCatering?: string): string {
  const lieferung = mitCatering
    ? { handover: "with_catering", catering_order_number: mitCatering, delivery_fee_cents: 0, total_cents: 9900 }
    : { handover: "delivery", handover_time: "14-18", delivery_street: "Musterweg 1", delivery_zip: "80333", delivery_city: "München", distance_km: 3.2, delivery_fee_cents: 1500, delivery_vat_rate: 19, total_cents: 11400 };
  const korb = lege("gift_orders", {
    order_number: nummer, customer_name: KUNDE.name, customer_email: KUNDE.email, customer_phone: KUNDE.phone, handover_date: "2026-12-20",
    items_total_cents: 9900, payment_method: "online", status: "pending_payment", language: "de", is_test: false, invoice_attempts: 0,
    gift_message: "Frohes Fest", age_confirmed_at: "2026-12-14T09:55:00.000Z", ...lieferung,
  });
  lege("gift_order_items", {
    order_id: korb.id, basket_name: "Dolce Vita", variant_label: "groß", qty: 1, unit_price_cents: 9900,
    vat_split: [{ rate: 7, share_bp: 6000 }, { rate: 19, share_bp: 4000 }],
  });
  return korb.id;
}

function geschenkkorb(nummer: string): Bestellung {
  lege("gift_settings", { id: 1, order_notify_email: "info@events-storia.de", delivery_windows: [{ key: "14-18", label_de: "14 bis 18 Uhr", label_en: "2 to 6 pm" }] });
  const id = korbZeile(nummer);
  return {
    betrag: 11400,
    session: legeSession({
      metadata: { order_type: "gift_basket", gift_order_id: id, order_number: nummer, customer_name: KUNDE.name, language: "de", is_test: "false", isTest: "false" },
      piMetadata: { order_type: "gift_basket", order_number: nummer, isTest: "false" },
      amount_total: 11400, customer_email: KUNDE.email,
    }),
  };
}

function mischbestellung(nummer: string): Bestellung {
  const korbNummer = "GK-2026-0002";
  const id = korbZeile(korbNummer, nummer);
  return catering(nummer, { id, nummer: korbNummer, cents: 9900 });
}

function eventbuchung(nummer: string): Bestellung {
  const b = lege("event_bookings", {
    booking_number: nummer, customer_name: KUNDE.name, customer_email: KUNDE.email, phone: KUNDE.phone, event_date: "2026-12-31", guest_count: 4,
    total_amount: 396, status: "pending", payment_status: "pending",
  });
  lege("v2_events", { id: b.id, status: "offer_chosen" });
  return { betrag: 39600, session: legeSession({ metadata: { order_number: nummer, customer_name: KUNDE.name, order_type: "event", payment_method_selected: "stripe" }, amount_total: 39600, customer_email: KUNDE.email }) };
}

// ─── Angebot, Anzahlung, Restzahlung ─────────────────────────────────────
// Metadaten wie die Ersteller sie setzen (jeweils genannt). Keiner von ihnen schreibt etwas an den PaymentIntent.
const AGB = { agb_accepted: "true", terms_version: "2026-10" };

/** Anfrage mit Kunde und zwei Angebotsoptionen zu je 1.960 EUR. */
function anfrage() {
  const kunde = lege("v2_customers", { name: KUNDE.name, email: KUNDE.email, phone: KUNDE.phone, company: "Muster GmbH" });
  const paket = lege("packages", { name: "Business Dinner", package_type: "event", price: 49 });
  const ev = lege("v2_events", { customer_id: kunde.id, date: "2027-01-20", event_time: "19:00", status: "offer_sent", guest_count: 40 });
  lege("event_inquiries", { id: ev.id, status: "offer_sent" });
  const [a, b] = ["A", "B"].map((label) =>
    lege("v2_offer_options", { event_id: ev.id, package_id: paket.id, label, guest_count: 40, amount_total: 1960, offer_mode: "paket", menu_selection: null, is_active: true })
  );
  return { id: ev.id as string, a: a.id as string, b: b.id as string };
}

const sitzung = (metadata: Record<string, string>, betrag: number, menge?: number): Bestellung => ({
  betrag, session: legeSession({ metadata, amount_total: betrag, customer_email: KUNDE.email, menge }),
});

/** create-offer-payment-link: Stripe übernimmt die Metadaten des Links in die Session. */
function angebotslink(): Bestellung {
  const { id, a } = anfrage();
  return sitzung({
    inquiry_id: id, option_id: a, package_name: "Business Dinner", customer_email: KUNDE.email, customer_name: KUNDE.name, company_name: "Muster GmbH",
    guest_count: "40", event_date: "2027-01-20",
  }, 196000);
}

/** create-payment-session, eine Option. */
function angebotAnzahlung(): Bestellung {
  const { id, a } = anfrage();
  return sitzung({ inquiry_id: id, option_id: a, payment_type: "deposit", total_amount: "1960", deposit_percent: "20", deposit_amount: "", ...AGB }, 39200);
}

/** create-payment-session, mehrere Optionen. */
function angebotOptionen(art: "deposit" | "full"): Bestellung {
  const { id, a, b } = anfrage();
  return sitzung({
    inquiry_id: id, payment_type: art, total_amount: "1470", deposit_percent: "20", deposit_amount: "",
    option_quantities: JSON.stringify([{ optionId: a, quantity: 30 }, { optionId: b, quantity: 0 }]), ...AGB,
  }, art === "deposit" ? 29400 : 147000);
}

/** create-event-payment-session: Anzahlung oder Restzahlung aus dem Zahlungsplan. */
function zahlungsplan(art: "deposit" | "final"): Bestellung {
  const { id } = anfrage();
  const betrag = art === "deposit" ? 39200 : 156800;
  const zahlung = lege("event_payments", { inquiry_id: id, amount_cents: betrag, payment_type: art, status: "sent" });
  return sitzung({ payment_id: zahlung.id, inquiry_id: id, payment_type: art, source: "maestro" }, betrag);
}

/** create-prepayment-link: der Kunde stellt die Personenzahl bei Stripe ein (42 statt 40). */
function vorauszahlungProPerson(): Bestellung {
  const { id } = anfrage();
  lege("v2_payments", { event_id: id, amount_cents: 196000, payment_type: "final", status: "sent", guests_charged: 40, notes: "Storia – Restzahlung pro Gast – ab 40 Gästen, 49.00 €/Person" });
  return sitzung({ event_id: id, kind: "prepayment_per_person", min_guests: "40", max_guests: "60", price_per_person_cents: "4900" }, 42 * 4900, 42);
}

/** create-balance-checkout: Restzahlung über den öffentlichen Link, 38 statt 40 Gäste, 392 EUR angezahlt. */
function restzahlungslink(): Bestellung {
  const { id } = anfrage();
  const link = lege("balance_payment_links", {
    slug: "muster", event_id: id, customer_email: KUNDE.email, event_label: "Business Dinner", default_guests: 40, min_guests: 40, max_guests: 60,
    price_per_person_cents: 4900, deposit_paid_cents: 39200, active: true,
  });
  const b = sitzung({ balance_link_slug: "muster", balance_link_id: link.id, guests: "38", price_per_person_cents: "4900", deposit_paid_cents: "39200", event_id: id }, 38 * 4900 - 39200);
  lege("v2_payments", { event_id: id, amount_cents: b.betrag, payment_type: "final", status: "sent", guests_charged: 38, stripe_checkout_session_id: b.session });
  return b;
}

/** Gutscheinkauf aus der Zeit vor der Umstellung: keine order_number, kein voucher_route, nichts am PaymentIntent. */
export function altkauf(): Bestellung {
  const v = lege("vouchers", {
    code: "PENDING-ALTKAUF00001", amount_cents: 5000, purchaser_email: KUNDE.email, purchaser_name: KUNDE.name, recipient_name: "Paul Muster",
    message: "Alles Gute", valid_until: "2029-12-31", stripe_session_id: "cs_live_000001",
  });
  return { betrag: 5000, session: legeSession({ metadata: { order_type: "voucher", voucher_id: v.id, purchaser_email: KUNDE.email, language: "de" }, amount_total: 5000, customer_email: KUNDE.email }) };
}

/** Jede Anfrage, die etwas auslöst. Inhalte als Prüfsumme, damit die Datei lesbar bleibt. */
async function wirkungen(): Promise<string[]> {
  const aus: string[] = [];
  for (const a of welt.aufrufe) {
    if (a.methode === "GET" || a.ziel === "stripe") continue;
    const summe = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(a.koerper)));
    aus.push(`${a.methode} ${a.url.replace(/^https:\/\//, "")} ${[...summe.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("")}`);
  }
  return aus;
}

export interface Aufnahme {
  antworten: { ereignis: string; status: number; body: unknown }[];
  /** Die in der Outbox eingefrorenen Rohtexte, genau die Bytes, die an MAESTRO gehen. */
  uebergaben: string[];
  wirkungen: string[];
}

/** Kauf, zwei Teilerstattungen (eine mit, eine ohne mitgelieferte Erstattungsliste), Rückbuchung. */
async function lebenslauf(b: Bestellung, opt: { gegenbuchungen: boolean; erstOffen?: boolean }): Promise<Aufnahme> {
  const antworten: Aufnahme["antworten"] = [];
  const sende = async (name: string, roh: string) => antworten.push({ ereignis: name, ...(await stelleEreignisZu(roh)) });

  if (opt.erstOffen) {
    await sende("abgeschlossen, unbezahlt", ereignis("checkout.session.completed", schliesseAb(b.session, KUNDE, false)));
    uhr.vor(3600);
    await sende("später bezahlt", ereignis("checkout.session.async_payment_succeeded", schliesseAb(b.session, KUNDE)));
  } else {
    await sende("bezahlt", ereignis("checkout.session.completed", schliesseAb(b.session, KUNDE)));
  }
  if (opt.gegenbuchungen) {
    const pi = welt.stripe.sessions.get(b.session).payment_intent;
    uhr.vor(86400);
    const charge = erstatte(pi, 1000);
    await sende("Teilerstattung", ereignis("charge.refunded", { ...charge, refunds: { object: "list", data: [...welt.stripe.erstattungen].reverse() } }));
    uhr.vor(86400);
    await sende("Resterstattung", ereignis("charge.refunded", erstatte(pi, b.betrag - 1000)));
    uhr.vor(86400);
    await sende("Rückbuchung", ereignis("charge.dispute.created", rueckbuchung(pi, b.betrag)));
  }
  await ruhe();
  return { antworten, uebergaben: outbox().map((z) => z.raw_body), wirkungen: await wirkungen() };
}

export const ABLAEUFE: Record<string, () => Promise<Aufnahme>> = {
  "Catering": () => lebenslauf(catering("CAT-BESTELLUNG-14-12-2026-100001"), { gegenbuchungen: true }),
  "Catering auf Rechnung (erst unbezahlt)": () => lebenslauf(catering("CAT-BESTELLUNG-14-12-2026-100002"), { gegenbuchungen: true, erstOffen: true }),
  "Catering mit Geschenkkorb": () => lebenslauf(mischbestellung("CAT-BESTELLUNG-14-12-2026-100003"), { gegenbuchungen: true }),
  "Geschenkkorb": () => lebenslauf(geschenkkorb("GK-2026-0001"), { gegenbuchungen: true }),
  "Event-Buchung": () => lebenslauf(eventbuchung("EVT-2026-0001"), { gegenbuchungen: true }),
  "Angebot über Zahlungslink": () => lebenslauf(angebotslink(), { gegenbuchungen: true }),
  "Angebot, Anzahlung": () => lebenslauf(angebotAnzahlung(), { gegenbuchungen: true }),
  "Angebot mit Optionen, Anzahlung": () => lebenslauf(angebotOptionen("deposit"), { gegenbuchungen: true }),
  "Angebot mit Optionen, voll bezahlt": () => lebenslauf(angebotOptionen("full"), { gegenbuchungen: true }),
  "Zahlungsplan, Anzahlung": () => lebenslauf(zahlungsplan("deposit"), { gegenbuchungen: true }),
  "Zahlungsplan, Restzahlung": () => lebenslauf(zahlungsplan("final"), { gegenbuchungen: true }),
  "Zahlungslink pro Person": () => lebenslauf(vorauszahlungProPerson(), { gegenbuchungen: true }),
  "Restzahlung über Zahlungslink": () => lebenslauf(restzahlungslink(), { gegenbuchungen: true }),
  // Nur der Kauf: Erstattung und Rückbuchung von Altkäufen waren falsch und sind bewusst geändert. Der Gutschein-Code ist zufällig,
  // die Wirkungen sind deshalb nicht vergleichbar.
  "Gutschein-Altkauf": async () => ({ ...(await lebenslauf(altkauf(), { gegenbuchungen: false })), wirkungen: [] }),
};

export async function spiele(name: string): Promise<Aufnahme> {
  setzeZurueck();
  const aufnahme = await ABLAEUFE[name]();
  if (welt.unerwartet.length) throw new Error(`${name}: nicht nachgestellt: ${welt.unerwartet.join(", ")}`);
  return aufnahme;
}
