// ─── Gutscheinverkauf über MAESTRO ───────────────────────────────────────
// Der Shop verkauft, MAESTRO stellt den Gutschein aus und verschickt ihn. Vertrag: maestro-cloud,
// docs/GUTSCHEIN-SHOP-VERTRAG.md (Paragrafen unten beziehen sich darauf).
//
// Schalter: Secret GUTSCHEIN_MAESTRO = "aus" (Vorgabe) | "test" | "an". Bei "test" geht nur die Käuferadresse aus
// GUTSCHEIN_MAESTRO_TESTADRESSE den neuen Weg. Gelesen wird der Schalter NUR beim Kauf (create-voucher-checkout);
// der Weg steht danach als `voucher_route` in den Metadaten von Session und PaymentIntent. Der Webhook richtet sich
// allein danach: Umschalten zwischen Kauf und Zahlung verdoppelt und verliert nichts.
//
// Auf dem neuen Weg ist die Übergabe die einzige Stelle, an der der Gutschein entsteht. Deshalb wirft hier jeder
// Fehler GutscheinUebergabeError -> HTTP 500 -> Stripe wiederholt. Meldungen enthalten keine Codes und keine Kundendaten.

import {
  buildOrderPayload,
  enqueueMaestroHandoff,
  handoffEnabled,
  type MaestroOrderPayload,
  type MaestroTransaction,
  type MaestroVoucher,
  paymentStatusFromSession,
  shopFieldsFromVoucher,
} from "./maestroHandoff.ts";

export class GutscheinUebergabeError extends Error {}

type Metadaten = Record<string, string>;
export type GutscheinWeg = "shop" | "maestro";

// ─── Angaben zur Gestaltung ──────────────────────────────────────────────
export const GUTSCHEIN_MOTIVE = ["festlich", "schlicht", "geburtstag"] as const;
/** Höchstlängen in Zeichen (§ 1), ein Emoji zählt als eines. */
export const GUTSCHEIN_GRENZEN = { anlass: 40, name: 80, widmung: 300 } as const;

/**
 * Adressregel von MAESTRO (checkout-order.ts, `z.string().email()` aus zod 3.25). Was sie ablehnt, führt nach der Bezahlung zu 422 und
 * keinem Gutschein; deshalb wird sie vor der Bezahlung geprüft. Enger als die des Shops: kein &, keine Umlaute, keine zwei Punkte
 * hintereinander. Beim Anheben von zod in MAESTRO mitziehen.
 */
export function nimmtMaestroAdresse(email: string): boolean {
  return email.length <= 320 && /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-\.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$/i.test(email);
}

/** Text von der Bezahlseite für ein Feld, dessen Grenze MAESTRO in UTF-16-Einheiten zählt (Emoji = 2). */
function kuerzeFeld(wert: string | null | undefined, max: number): string {
  const zeichen = Array.from(begrenzeText(wert, max) ?? "");
  while (zeichen.join("").length > max) zeichen.pop();
  return zeichen.join("").trim();
}
const NAME_MAX = 200;
const TELEFON_MAX = 60;

/** Steuerzeichen und halbe Emojis entfernen, Ränder kürzen, auf `max` Zeichen begrenzen. Leer -> undefined. */
export function begrenzeText(wert: unknown, max: number, mehrzeilig = false): string | undefined {
  if (typeof wert !== "string") return undefined;
  const sauber = wert
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
    .normalize("NFC") // wie MAESTRO, sonst zählt ein zerlegtes ü doppelt
    .replace(/\r\n?|\u2028|\u2029/g, "\n")
    .replace(mehrzeilig ? /\t/g : /[\t\n]/g, " ")
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, "")
    .trim();
  return Array.from(sauber).slice(0, max).join("").trim() || undefined;
}

export type Motivwahl =
  | { ok: true; neuesFormular: boolean; design?: string; occasion?: string }
  | { ok: false; error: string };

/** Motiv und Anlass aus der Anfrage. Das Feld `design` gibt es nur im neuen Formular, daran wird es erkannt. */
export function leseMotivwahl(body: { design?: unknown; occasion?: unknown } | null | undefined): Motivwahl {
  if (body?.design === undefined) return { ok: true, neuesFormular: false };
  if (!(GUTSCHEIN_MOTIVE as readonly unknown[]).includes(body.design)) {
    return { ok: false, error: "Bitte eines der angebotenen Motive wählen." };
  }
  return {
    ok: true,
    neuesFormular: true,
    design: body.design as string,
    occasion: begrenzeText(body.occasion, GUTSCHEIN_GRENZEN.anlass),
  };
}

// ─── Schalter und Weg ────────────────────────────────────────────────────
export function bestimmeGutscheinWeg(e: {
  schalter: string | undefined;
  testadresse: string | undefined;
  kaeuferEmail: string;
  /** Nur das alte Formular kennt das Feld. Es verspricht die Direktzustellung, die es bei MAESTRO nicht gibt. */
  empfaengerEmail: string | null;
  handoffAktiv: boolean;
}): { weg: GutscheinWeg; fehler?: string } {
  const schalter = (e.schalter ?? "").trim();
  if (schalter === "" || schalter === "aus") return { weg: "shop" };
  if (schalter !== "test" && schalter !== "an") {
    return { weg: "shop", fehler: "GUTSCHEIN_MAESTRO hat einen unbekannten Wert (erlaubt: aus, test, an): Gutscheine laufen über den Shop" };
  }
  if (schalter === "test") {
    const testadresse = (e.testadresse ?? "").trim().toLowerCase();
    if (!testadresse) {
      return { weg: "shop", fehler: "GUTSCHEIN_MAESTRO=test, aber GUTSCHEIN_MAESTRO_TESTADRESSE fehlt: Gutscheine laufen über den Shop" };
    }
    if (e.kaeuferEmail.trim().toLowerCase() !== testadresse) return { weg: "shop" };
  }
  if (!e.handoffAktiv) {
    return { weg: "shop", fehler: "GUTSCHEIN_MAESTRO ist an, aber MAESTRO_HANDOFF_ENABLED nicht: Gutscheine laufen über den Shop" };
  }
  if (e.empfaengerEmail) {
    return { weg: "shop", fehler: "Gutscheinkauf über das alte Formular mit Empfänger-E-Mail: läuft über den Shop. Ist das neue Formular ausgeliefert?" };
  }
  return { weg: "maestro" };
}

/** Feste Bestellnummer je Kauf, aus der Id der Vormerkung. Gleich bei Kauf, Erstattung und Rückbuchung (§ 6). */
export function gutscheinBestellnummer(voucherId: string): string {
  return `GS-${voucherId.replaceAll("-", "").slice(0, 16).toUpperCase()}`;
}

/**
 * Metadaten für Session und PaymentIntent. Stripe erlaubt 500 Zeichen je Wert: Namen und Widmung bleiben in der Tabelle
 * `vouchers`. Der PaymentIntent trägt nur, was Erstattung und Rückbuchung brauchen.
 */
export function gutscheinMetadaten(k: {
  voucherId: string;
  weg: GutscheinWeg;
  kaeuferEmail: string;
  language: string;
  design?: string;
  occasion?: string;
}): { session: Metadaten; paymentIntent: Metadaten } {
  const paymentIntent: Metadaten = {
    order_type: "voucher",
    voucher_id: k.voucherId,
    order_number: gutscheinBestellnummer(k.voucherId),
    voucher_route: k.weg,
    purchaser_email: k.kaeuferEmail,
  };
  const session: Metadaten = { ...paymentIntent, language: k.language };
  if (k.weg === "maestro") {
    if (k.design) session.voucher_design = k.design;
    if (k.occasion) session.voucher_occasion = k.occasion;
  }
  return { session, paymentIntent };
}

export function istMaestroGutschein(md: Record<string, string> | null | undefined): boolean {
  return md?.order_type === "voucher" && md?.voucher_route === "maestro";
}

// ─── Outbox ──────────────────────────────────────────────────────────────
// deno-lint-ignore no-explicit-any
type Datenbank = any;
/** Nur die benutzten Felder des Stripe-Ereignisses. `created` statt der Uhrzeit: Wiederholungen bleiben bytegleich. */
interface Ereignis { id: string; created: number }

const fehlertext = (err: unknown) => (err instanceof Error ? err.message : String(err));
const zeitpunkt = (e: Ereignis) => new Date(e.created * 1000).toISOString();
const kennung = (v: unknown): string | null =>
  typeof v === "string" && v ? v : (v as { id?: string } | null | undefined)?.id ?? null;

async function istEingereiht(db: Datenbank, deliveryEventId: string): Promise<boolean> {
  const { data, error } = await db.from("maestro_handoff_outbox").select("id").eq("delivery_event_id", deliveryEventId).maybeSingle();
  if (error) throw new GutscheinUebergabeError(`Outbox nicht lesbar: ${error.message}`);
  return Boolean(data);
}

async function reiheEin(db: Datenbank, payload: MaestroOrderPayload): Promise<void> {
  // Gleiche Id = gleicher Vorgang: der erste Eintrag gilt. Auch wer gleichzeitig ankommt, darf ihn nicht auf 'conflict' setzen,
  // sonst würde er nie zugestellt.
  if (await istEingereiht(db, payload.deliveryEventId)) return;
  let ergebnis;
  try {
    ergebnis = await enqueueMaestroHandoff(db, payload, "behalten");
  } catch (err) {
    throw new GutscheinUebergabeError(`Gutschein ${payload.orderNumber} nicht eingereiht: ${fehlertext(err)}`);
  }
  if (!ergebnis.ok) throw new GutscheinUebergabeError(`Gutschein ${payload.orderNumber} nicht eingereiht: ${ergebnis.status}`);
}

// ─── Kauf ────────────────────────────────────────────────────────────────
export interface GutscheinSession {
  id: string;
  livemode: boolean;
  payment_status: string | null;
  payment_intent: unknown;
  amount_total: number | null;
  currency: string | null;
  customer_email?: string | null;
  customer_details?: { name?: string | null; email?: string | null; phone?: string | null } | null;
  metadata: Metadaten | null;
}

/**
 * Meldet Bestellung und Zahlung eines Gutscheins, jede Meldung mit `voucher` (§ 1), und setzt danach die Vormerkung auf
 * bezahlt. Unbezahlte Session: nur die Bestellung, unter eigener Id. "Unbezahlt" und "bezahlt" können gleichzeitig eintreffen und
 * dürfen sich nie einen Eintrag teilen.
 * Rückgabe: Hinweis für das Protokoll, falls etwas fehlte, das den Gutschein nicht verhindert.
 */
export async function uebergebeGutscheinKauf(db: Datenbank, session: GutscheinSession, ereignis: Ereignis): Promise<{ hinweis?: string }> {
  const md = session.metadata ?? {};
  const bestellnummer = md.order_number;
  if (!bestellnummer) throw new GutscheinUebergabeError(`Gutschein-Session ${session.id} ohne order_number`);
  if (!handoffEnabled()) throw new GutscheinUebergabeError(`Gutschein ${bestellnummer}: MAESTRO_HANDOFF_ENABLED ist aus`);

  const bezahlt = session.payment_status === "paid";
  const bezahltId = `order_${bestellnummer}_${session.id}`;
  let hinweis: string | undefined;

  if (!(await istEingereiht(db, bezahltId))) {
    const { data: zeile, error } = await db.from("vouchers")
      .select("amount_cents, recipient_name, purchaser_name, message").eq("id", md.voucher_id).maybeSingle();
    if (error) throw new GutscheinUebergabeError(`Gutschein ${bestellnummer}: Vormerkung nicht lesbar: ${error.message}`);
    // Bezahlt, aber die Vormerkung fehlt: ohne Namen und Widmung ausstellen statt gar nicht (§ 1).
    if (!zeile) hinweis = `Gutschein ${bestellnummer}: Vormerkung fehlt, ohne Namen und Widmung übergeben`;

    const betrag = session.amount_total ?? 0;
    // Normalerweise dieselbe, vor der Bezahlung geprüfte Adresse. Weicht die von Stripe ab, gilt sie nur, wenn MAESTRO sie annimmt.
    const adressen = [session.customer_details?.email, session.customer_email, md.purchaser_email].filter((a): a is string => Boolean(a));
    const transaction: MaestroTransaction | undefined = bezahlt
      ? {
        provider: "stripe",
        providerTransactionId: kennung(session.payment_intent) ?? session.id,
        providerEventId: ereignis.id,
        txnKind: "charge",
        status: "succeeded",
        amountCents: betrag,
        currency: (session.currency ?? "eur").toLowerCase(),
        paymentType: "full",
        occurredAt: zeitpunkt(ereignis),
      }
      : undefined;

    await reiheEin(db, buildOrderPayload({
      deliveryEventId: bezahlt ? bezahltId : `unpaid_${bestellnummer}_${session.id}`,
      sourceOrderId: bestellnummer,
      orderNumber: bestellnummer,
      customerName: kuerzeFeld(session.customer_details?.name, NAME_MAX),
      customerEmail: adressen.find(nimmtMaestroAdresse) ?? adressen[0] ?? "",
      phone: kuerzeFeld(session.customer_details?.phone, TELEFON_MAX),
      amountTotalCents: betrag,
      transaction,
      shop: shopFieldsFromVoucher(zeile ?? { amount_cents: betrag }, paymentStatusFromSession(session.payment_status)),
      voucher: baueVoucher(md, zeile),
      livemode: session.livemode,
    }));
  }

  if (bezahlt) {
    const { error } = await db.from("vouchers").update({ status: "paid", paid_at: zeitpunkt(ereignis) })
      .eq("id", md.voucher_id).eq("status", "pending");
    if (error) throw new GutscheinUebergabeError(`Gutschein ${bestellnummer}: Status im Shop nicht gespeichert: ${error.message}`);
  }
  return { hinweis };
}

function baueVoucher(
  md: Metadaten,
  zeile: { recipient_name?: string | null; purchaser_name?: string | null; message?: string | null } | null,
): MaestroVoucher {
  const v: MaestroVoucher = {
    design: md.voucher_design || undefined,
    occasion: begrenzeText(md.voucher_occasion, GUTSCHEIN_GRENZEN.anlass),
    recipientName: begrenzeText(zeile?.recipient_name, GUTSCHEIN_GRENZEN.name),
    dedication: begrenzeText(zeile?.message, GUTSCHEIN_GRENZEN.widmung, true),
    fromName: begrenzeText(zeile?.purchaser_name, GUTSCHEIN_GRENZEN.name),
  };
  // Leere Angaben ganz weglassen (wie alle Shop-Felder).
  return JSON.parse(JSON.stringify(v));
}

// ─── Erstattung und Rückbuchung (§ 6) ────────────────────────────────────
/** Die vier lesenden Stripe-Aufrufe, die hier gebraucht werden (im Test eine Attrappe). */
export interface StripeLeser {
  // deno-lint-ignore no-explicit-any
  paymentIntents: { retrieve(id: string): Promise<any> };
  // deno-lint-ignore no-explicit-any
  charges: { retrieve(id: string): Promise<any> };
  // deno-lint-ignore no-explicit-any
  refunds: { list(p: { charge: string; limit: number }): PromiseLike<{ data: any[] }> };
  // deno-lint-ignore no-explicit-any
  checkout: { sessions: { list(p: { payment_intent: string; limit: number }): PromiseLike<{ data: any[] }> } };
}

/** Stripe verweigert die Auskunft endgültig (fehlendes Recht, nicht gefunden), und noch deutet nichts auf einen Gutschein hin. */
class UnklareZahlung extends GutscheinUebergabeError {}

async function lade<T>(was: string, gutscheinSicher: boolean, aufruf: () => PromiseLike<T>): Promise<T> {
  try {
    return await aufruf();
  } catch (err) {
    const text = `${was} bei Stripe nicht ladbar: ${fehlertext(err)}`;
    const endgueltig = [403, 404].includes((err as { statusCode?: number } | null)?.statusCode ?? 0);
    throw endgueltig && !gutscheinSicher ? new UnklareZahlung(text) : new GutscheinUebergabeError(text);
  }
}

export interface GutscheinKauf {
  weg: GutscheinWeg;
  sourceOrderId: string;
  orderNumber: string;
  customerEmail: string;
  customerName: string;
  amountTotalCents: number;
  livemode?: boolean;
}

/** Die Metadaten nennen schon eine andere Bestellart (Catering, Event, Geschenkkorb ...). */
const andereBestellart = (md: Metadaten) => md.order_type !== "voucher" && Boolean(md.order_type || md.order_number);

interface Zahlung { paymentIntent: unknown; charge: unknown; metadaten?: Metadaten | null }

/**
 * Findet zu einer Zahlung den ursprünglichen Gutscheinkauf. null = kein Gutschein, der Aufrufer verfährt wie bisher.
 * `zahlung.metadaten`: die der Charge (Stripe kopiert sie beim Bezahlen vom PaymentIntent), erspart anderen Bestellarten die Aufrufe.
 *
 * Was sich nicht laden lässt, wird bei einem Gutschein nie durch Ersatzwerte überbrückt. Verweigert Stripe die Auskunft endgültig,
 * hilft Wiederholen nicht: deutet nichts auf einen Gutschein hin, geht es mit einem Hinweis weiter wie bisher.
 */
export async function findeGutscheinKauf(
  db: Datenbank,
  stripe: StripeLeser,
  zahlung: Zahlung,
): Promise<{ kauf: GutscheinKauf | null; hinweis?: string }> {
  try {
    return { kauf: await sucheKauf(stripe, zahlung) };
  } catch (err) {
    const piId = kennung(zahlung.paymentIntent)!;
    if (!(err instanceof UnklareZahlung) || (await istGemeldeterGutschein(db, piId))) throw err;
    return {
      kauf: null,
      hinweis: `Erstattung oder Rückbuchung zu ${piId}: nicht feststellbar, ob es ein Gutschein ist (${err.message}). Wie eine andere ` +
        "Bestellung weiterverarbeitet. Ist es ein Gutschein, ihn in MAESTRO von Hand sperren.",
    };
  }
}

/** Steht die Zahlung als Gutscheinkauf in der eigenen Outbox? */
async function istGemeldeterGutschein(db: Datenbank, piId: string): Promise<boolean> {
  const { data, error } = await db.from("maestro_handoff_outbox").select("id")
    .eq("payload->>orderKind", "voucher").eq("payload->transaction->>providerTransactionId", piId).limit(1);
  if (error) throw new GutscheinUebergabeError(`Outbox nicht lesbar: ${error.message}`);
  return data.length > 0;
}

async function sucheKauf(stripe: StripeLeser, zahlung: Zahlung): Promise<GutscheinKauf | null> {
  if (andereBestellart(zahlung.metadaten ?? {})) return null;
  const piId = kennung(zahlung.paymentIntent);
  if (!piId) return null; // jeder Gutscheinkauf läuft über Checkout und hat einen PaymentIntent

  const pi = await lade(`PaymentIntent ${piId}`, zahlung.metadaten?.order_type === "voucher", () => stripe.paymentIntents.retrieve(piId));
  let md: Metadaten = pi.metadata ?? {};
  if (andereBestellart(md)) return null;

  let sessionId: string | undefined;
  if (md.order_type !== "voucher" || !md.order_number) {
    // Kauf von vor der Umstellung: die Angaben stehen nur an der Session.
    const { data } = await lade(`Session zu ${piId}`, md.order_type === "voucher", () => stripe.checkout.sessions.list({ payment_intent: piId, limit: 1 }));
    const session = data[0];
    if (session?.metadata?.order_type !== "voucher") {
      if (md.order_type === "voucher") throw new GutscheinUebergabeError(`Gutscheinzahlung ${piId} ohne Bestellnummer und ohne Session`);
      return null;
    }
    md = session.metadata;
    sessionId = session.id;
  }

  const amountTotalCents = pi.amount;
  if (!Number.isInteger(amountTotalCents) || amountTotalCents <= 0) throw new GutscheinUebergabeError(`PaymentIntent ${piId} ohne Betrag`);

  let customerEmail = md.purchaser_email ?? "";
  let customerName = "";
  const chargeId = kennung(zahlung.charge);
  if (!customerEmail && chargeId) {
    const charge = await lade(`Charge ${chargeId}`, true, () => stripe.charges.retrieve(chargeId));
    customerEmail = charge.billing_details?.email || charge.receipt_email || "";
    customerName = charge.billing_details?.name ?? "";
  }
  if (!customerEmail) throw new GutscheinUebergabeError(`Gutscheinzahlung ${piId} ohne Käuferadresse`);

  const weg: GutscheinWeg = md.voucher_route === "maestro" ? "maestro" : "shop";
  return {
    weg,
    // Gleiche Nummern wie in der Kaufmeldung; Altkäufe liefen unter der Session-Id.
    sourceOrderId: md.order_number || sessionId!,
    orderNumber: md.order_number || `session-${sessionId}`,
    customerEmail,
    customerName,
    amountTotalCents,
    // "wie beim Kauf": die Kaufmeldung des alten Wegs trägt kein livemode.
    livemode: weg === "maestro" ? pi.livemode : undefined,
  };
}

async function meldeGegenbuchung(
  db: Datenbank,
  kauf: GutscheinKauf,
  ereignis: Ereignis,
  art: "refund" | "dispute",
  buchung: { id: string; amount: number; currency?: string | null },
): Promise<void> {
  if (!handoffEnabled()) {
    if (kauf.weg === "shop") return; // wie bisher: ohne Übergabe keine Meldung
    throw new GutscheinUebergabeError(`Gutschein ${kauf.orderNumber}: MAESTRO_HANDOFF_ENABLED ist aus`);
  }
  await reiheEin(db, buildOrderPayload({
    deliveryEventId: `${art}_${ereignis.id}`,
    sourceOrderId: kauf.sourceOrderId,
    orderNumber: kauf.orderNumber,
    customerName: kuerzeFeld(kauf.customerName, NAME_MAX),
    customerEmail: kauf.customerEmail,
    amountTotalCents: kauf.amountTotalCents,
    transaction: {
      provider: "stripe",
      providerTransactionId: buchung.id,
      providerEventId: ereignis.id,
      txnKind: art === "refund" ? "refund" : "chargeback",
      status: "succeeded",
      amountCents: buchung.amount,
      currency: (buchung.currency ?? "eur").toLowerCase(),
      occurredAt: zeitpunkt(ereignis),
    },
    shop: { orderKind: "voucher" },
    livemode: kauf.livemode,
  }));
}

type Erstattung = { id: string; amount: number; created: number; status?: string | null };

const gescheitert = (r: Erstattung) => r.status === "failed" || r.status === "canceled";

/**
 * Welche Erstattung gehört zum Ereignis? Es nennt sie nicht, aber seine Charge trägt die Summe aller Erstattungen bis dahin:
 * gesucht ist die, mit der die laufende Summe diesen Stand erreicht. Der Zeitstempel allein (Sekunden) trennt zwei schnelle
 * Teilerstattungen nicht. Gescheiterte zählen erst im zweiten Durchgang mit, weil sie damals noch in der Summe stehen konnten.
 * Passt keine Summe, gilt die neueste gültige.
 */
function erstattungZumEreignis(liste: Erstattung[], summe: number | undefined, bis: number): Erstattung | undefined {
  // Stripe liefert die neueste zuerst; umgedreht bleibt die Reihenfolge auch innerhalb einer Sekunde erhalten.
  const alle = liste.filter((r) => r.created <= bis).reverse().sort((a, b) => a.created - b.created);
  const gueltige = alle.filter((r) => !gescheitert(r));
  for (const kandidaten of [gueltige, alle]) {
    let laufend = 0;
    const treffer = kandidaten.find((r) => (laufend += r.amount) === summe);
    if (treffer) return treffer;
  }
  return gueltige.at(-1) ?? alle.at(-1);
}

/**
 * Erstattung. Gemeldet wird die einzelne Erstattung mit eigener Id und eigenem Betrag, nicht die Summe an der Charge: sonst
 * kollidiert die zweite Teilerstattung in MAESTRO. Fehlt die Liste im Ereignis (neuere API-Versionen), wird sie geladen.
 * Ist die Erstattung bis zur Wiederholung des Ereignisses gescheitert, ging kein Geld zurück: nur ein Hinweis, keine Buchung.
 */
export async function uebergebeGutscheinErstattung(
  db: Datenbank,
  stripe: StripeLeser,
  kauf: GutscheinKauf,
  charge: { id: string; currency?: string | null; amount_refunded?: number; refunds?: unknown },
  ereignis: Ereignis,
): Promise<{ hinweis?: string }> {
  const mitgeliefert = charge.refunds as { data?: Erstattung[]; has_more?: boolean } | null | undefined;
  const liste: Erstattung[] = mitgeliefert?.data?.length && !mitgeliefert.has_more
    ? mitgeliefert.data
    : (await lade(`Erstattungen zu ${charge.id}`, true, () => stripe.refunds.list({ charge: charge.id, limit: 100 }))).data;
  const erstattung = erstattungZumEreignis(liste, charge.amount_refunded, ereignis.created);
  if (!erstattung) throw new GutscheinUebergabeError(`Erstattung zu ${charge.id} nicht gefunden`);
  if (gescheitert(erstattung)) {
    return {
      hinweis: `Gutschein ${kauf.orderNumber}: Erstattung ${erstattung.id} ist bei Stripe gescheitert (${erstattung.status}), es ging kein Geld zurück. ` +
        "Bitte prüfen, ob der Gutschein in MAESTRO den richtigen Stand hat.",
    };
  }
  await meldeGegenbuchung(db, kauf, ereignis, "refund", { id: erstattung.id, amount: erstattung.amount, currency: charge.currency });
  return {};
}

/**
 * Rückbuchung. Der Streitbetrag steht nur in der Transaktion, die Bestellsumme bleibt die des Kaufs.
 * Voranfragen der Bank (Status warning_*) kommen als dasselbe Ereignis, ohne dass Geld abgezogen wird: sie werden nur gemeldet.
 */
export async function uebergebeGutscheinRueckbuchung(
  db: Datenbank,
  kauf: GutscheinKauf,
  dispute: { id: string; amount: number; currency?: string | null; status?: string | null },
  ereignis: Ereignis,
): Promise<{ hinweis?: string }> {
  if (dispute.status?.startsWith("warning_")) {
    return {
      hinweis: `Gutschein ${kauf.orderNumber}: Voranfrage der Bank ${dispute.id} (${dispute.status}), kein Geld abgezogen, Gutschein bleibt gültig. ` +
        "Wird daraus ein Streitfall, den Gutschein in MAESTRO von Hand sperren.",
    };
  }
  await meldeGegenbuchung(db, kauf, ereignis, "dispute", dispute);
  return {};
}

// ─── Zustellung ──────────────────────────────────────────────────────────
/**
 * Meldung an den Betrieb, wenn MAESTRO eine Gutschein-Meldung ablehnt oder der Shop aufgibt: dahinter steht Geld, zu dem
 * kein Gutschein (oder zu dem ein noch einlösbarer) existiert. null = andere Bestellart oder kein Anlass.
 */
export function gutscheinZustellMeldung(
  rawBody: string,
  antwort: { httpStatus: number; errorCode?: string; isTransient: boolean },
  aufgegeben: boolean,
): string | null {
  if (!aufgegeben && antwort.isTransient) return null;
  try {
    const p = JSON.parse(rawBody) as MaestroOrderPayload;
    if (p.orderKind !== "voucher") return null;
    const art = p.transaction?.txnKind ?? "order";
    return `Gutschein ${p.orderNumber} (${art}) von MAESTRO nicht angenommen: HTTP ${antwort.httpStatus} ${antwort.errorCode ?? ""}`.trim() +
      (aufgegeben ? ". Wird nicht mehr automatisch wiederholt, bitte von Hand prüfen." : ". Wird wiederholt.");
  } catch {
    return null;
  }
}
