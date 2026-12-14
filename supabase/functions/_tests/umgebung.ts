// Testumgebung für Durchläufe: führt die echten Handler (index.ts) aus, ohne Netz, ohne Datenbank, mit stehender Uhr.
//
// `fetch` ist vollständig ersetzt. Nachgestellt sind Stripe, Supabase (REST und die aufgerufenen Functions), Resend und MAESTRO.
// Jeder andere Aufruf landet in `unerwartet` und macht den Test rot, auch wenn der Handler den Fehler schluckt; dasselbe gilt
// für unbekannte Tabellen und Spalten (Spaltenliste aus src/integrations/supabase/types.ts).
// Nach der Initialisierung laufen die Tests ohne Netzrecht (siehe `durchlauf`).
//
// Ordner mit führendem Unterstrich werden von Supabase nicht als Function ausgespielt.

// deno-lint-ignore-file no-explicit-any
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
// Die Handler werden erst zur Laufzeit geladen; npm-Pakete müssen dafür schon hier bekannt sein (voucher-pdf.ts).
import "npm:pdf-lib@1.17.1";

/** Ordner `supabase/functions`, dessen Handler laufen. Für die Vergleichsaufnahme auf einen anderen Stand umlenkbar. */
const WURZEL = Deno.env.get("DURCHLAUF_WURZEL") ?? decodeURIComponent(new URL("../", import.meta.url).pathname);

export const START = Date.parse("2026-12-14T10:00:00.000Z");
export const SUPABASE = "https://datenbank.test";
export const MAESTRO_URL = "https://maestro.test/api/webhooks/shop-order";

// Wegwerf-Geheimnisse, je Lauf neu.
const zufall = () => crypto.randomUUID().replaceAll("-", "");
export const geheim = { stripeKey: `sk_test_${zufall()}`, webhook: `whsec_${zufall()}`, dienst: zufall(), mail: zufall(), cron: zufall(), maestro: zufall() };

// ─── Uhr ─────────────────────────────────────────────────────────────────
let jetzt = START;
export const uhr = { jetzt: () => jetzt, vor: (sekunden: number) => (jetzt += sekunden * 1000) };
const EchteDate = Date;
class StehendeDate extends EchteDate {
  constructor(...args: any[]) {
    if (args.length === 0) super(jetzt);
    else super(...(args as [any]));
  }
  static override now() {
    return jetzt;
  }
}
const echterTimeout = globalThis.setTimeout;

// ─── Anfragen ────────────────────────────────────────────────────────────
export interface Aufruf {
  methode: string;
  url: string;
  ziel: "stripe" | "db" | "function" | "mail" | "maestro";
  koerper: string;
  kopf: Headers;
}
/** Störung: `vorher` = Anfrage kommt nicht an, `nachher` = ausgeführt, aber die Antwort geht verloren. */
export type Stoerung = "vorher" | "nachher";

type Zeile = Record<string, any>;
interface StripeStand {
  sessions: Map<string, any>;
  zahlungen: Map<string, any>;
  charges: Map<string, any>;
  erstattungen: any[];
  /** "netz", "http500": vorübergehend. "recht" (403), "fehlt" (404): endgültige Ablehnung; `nur` beschränkt sie auf einen Pfad. */
  ausfall: null | "netz" | "http500" | { art: "recht" | "fehlt"; nur?: string };
}

export const welt = {
  tabellen: {} as Record<string, Zeile[]>,
  stripe: {} as StripeStand,
  aufrufe: [] as Aufruf[],
  /** Protokollzeilen der Handler. */
  protokoll: [] as string[],
  unerwartet: [] as string[],
  meldungen: [] as { source: string; severity: string; message: string }[],
  /** Was MAESTRO angenommen hat: deliveryEventId -> Rohtext. */
  maestro: { angenommen: new Map<string, string>(), verstoesse: [] as string[], antwort: null as null | (() => Response) },
  stoerung: null as null | ((a: Aufruf, nr: number) => Stoerung | undefined),
  /** Hält einen Aufruf an, bevor er ausgeführt wird: damit laufen zwei Verarbeitungen in jeder gewünschten Verschränkung. */
  schleuse: null as null | (() => Promise<void> | undefined),
  zaehler: 0,
};

export function setzeZurueck(): void {
  jetzt = START;
  welt.tabellen = Object.fromEntries(Object.keys(EINDEUTIG).map((t) => [t, []]));
  welt.stripe = { sessions: new Map(), zahlungen: new Map(), charges: new Map(), erstattungen: [], ausfall: null };
  welt.aufrufe = [];
  welt.protokoll = [];
  welt.unerwartet = [];
  welt.meldungen = [];
  welt.maestro = { angenommen: new Map(), verstoesse: [], antwort: null };
  welt.stoerung = null;
  welt.schleuse = null;
  welt.zaehler = 0;
  for (const name of ["GUTSCHEIN_MAESTRO", "GUTSCHEIN_MAESTRO_TESTADRESSE", "SMTP_USER", "SMTP_PASSWORD", "MAESTRO_INQUIRY_URL"]) Deno.env.delete(name);
  const env = {
    STRIPE_SECRET_KEY: geheim.stripeKey,
    STRIPE_WEBHOOK_SECRET: geheim.webhook,
    SUPABASE_URL: SUPABASE,
    SUPABASE_SERVICE_ROLE_KEY: geheim.dienst,
    RESEND_API_KEY: geheim.mail,
    MAESTRO_HANDOFF_ENABLED: "true",
    MAESTRO_HANDOFF_CRON_SECRET: geheim.cron,
    MAESTRO_SHOP_ORDER_URL: MAESTRO_URL,
    SHOP_ORDER_WEBHOOK_SECRET: geheim.maestro,
  };
  for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);
}

const json = (koerper: unknown, status = 200) =>
  new Response(JSON.stringify(koerper), { status, headers: { "Content-Type": "application/json" } });

function unerwartet(was: string): never {
  welt.unerwartet.push(was);
  throw new TypeError(`nicht nachgestellt: ${was}`);
}

// ─── Supabase-REST ───────────────────────────────────────────────────────
/** Nachgestellte Tabellen mit ihren eindeutigen Spalten. */
const EINDEUTIG: Record<string, string[]> = {
  vouchers: ["code", "stripe_session_id"],
  maestro_handoff_outbox: ["delivery_event_id"],
  catering_orders: ["order_number"],
  event_bookings: ["booking_number"],
  v2_events: [],
  v2_payments: ["stripe_checkout_session_id", "source_offer_option_id"],
  event_payments: [],
  gift_orders: ["order_number"],
  gift_order_items: [],
  gift_settings: [],
  activity_logs: [],
  // Angebote, Anzahlungen, Restzahlungen. event_inquiries und event_payments sind in Wirklichkeit Sichten auf v2_*, hier eigene Tabellen.
  event_inquiries: [],
  v2_offer_options: [],
  v2_customers: [],
  v2_guest_adjustments: ["stripe_session_id"],
  packages: [],
  balance_payment_links: ["slug"],
};

/** Spalten, die ein Handler schreibt, die es laut types.ts und Migrationen aber nicht gibt. PostgREST lehnt ab, der Handler übergeht es. */
const BEKANNT_FEHLEND = ["v2_offer_options.selected_quantity"];

const spalten: Record<string, Set<string>> = {};
function leseSpalten(): void {
  const typen = Deno.readTextFileSync(`${WURZEL}/../../src/integrations/supabase/types.ts`);
  for (const tabelle of Object.keys(EINDEUTIG)) {
    const start = typen.indexOf(`\n      ${tabelle}: {\n        Row: {`);
    if (start < 0) throw new Error(`Tabelle ${tabelle} fehlt in types.ts`);
    const block = typen.slice(start, typen.indexOf("\n        }", start + 30));
    spalten[tabelle] = new Set([...block.matchAll(/\n {10}(\w+)\??:/g)].map((m) => m[1]));
  }
}

const VORGABEN: Record<string, () => Zeile> = {
  vouchers: () => ({ currency: "eur", status: "pending" }),
  maestro_handoff_outbox: () => ({ status: "pending", attempt_count: 0, kind: "shop_order", next_attempt_at: new Date().toISOString() }),
};

/** Die CHECK-Regeln der beiden Tabellen, in die der Gutscheinweg schreibt (supabase/migrations). */
function pruefeRegeln(tabelle: string, z: Zeile): string | null {
  if (tabelle === "vouchers") {
    if (!["pending", "paid", "redeemed", "cancelled"].includes(z.status)) return "vouchers_status_check";
    if (!(z.amount_cents >= 1000 && z.amount_cents <= 50000)) return "vouchers_amount_cents_check";
  }
  if (tabelle === "maestro_handoff_outbox" && !["pending", "processing", "sent", "retry", "failed", "conflict"].includes(z.status)) {
    return "maestro_handoff_outbox_status_check";
  }
  return null;
}

/** Fortlaufende, feste Ids: gleiche Abfolge, gleiche Ids. */
export function neueId(): string {
  const n = (++welt.zaehler).toString(16).padStart(8, "0");
  return `${n}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
}

export function lege(tabelle: string, zeile: Zeile): Zeile {
  for (const s of Object.keys(zeile)) if (!spalten[tabelle].has(s)) throw new Error(`Testdaten: ${tabelle}.${s} gibt es nicht`);
  const voll = { id: neueId(), created_at: new Date().toISOString(), ...VORGABEN[tabelle]?.(), ...zeile };
  welt.tabellen[tabelle].push(voll);
  return voll;
}

function passt(wert: any, bedingung: string): boolean {
  const punkt = bedingung.indexOf(".");
  const op = bedingung.slice(0, punkt);
  const soll = bedingung.slice(punkt + 1);
  if (op === "eq") return wert !== null && wert !== undefined && String(wert) === soll;
  if (op === "neq") return wert !== null && wert !== undefined && String(wert) !== soll;
  if (op === "is" && soll === "null") return wert === null || wert === undefined;
  if (op === "ilike" && /^%[^%_]+%$/.test(soll)) return typeof wert === "string" && wert.toLowerCase().includes(soll.slice(1, -1).toLowerCase());
  if (op === "in") return soll.slice(1, -1).split(",").map((s) => s.replace(/^"|"$/g, "")).includes(String(wert));
  return unerwartet(`PostgREST-Filter ${bedingung}`);
}

function datenbank(methode: string, url: URL, kopf: Headers, koerper: string): Response {
  if (kopf.get("apikey") !== geheim.dienst) return json({ message: "Invalid API key" }, 401);
  const pfad = url.pathname.slice("/rest/v1/".length);
  if (pfad.startsWith("rpc/")) return rpc(pfad.slice(4), JSON.parse(koerper || "{}"));

  const tabelle = welt.tabellen[pfad];
  if (!tabelle) unerwartet(`Tabelle ${pfad}`);
  const pruefeSpalte = (s: string) => {
    if (!spalten[pfad].has(s)) unerwartet(`Spalte ${pfad}.${s}`);
  };
  // or=(a.eq.1,b.eq.2)
  const oder = url.searchParams.get("or")?.slice(1, -1).split(",").map((b) => [b.slice(0, b.indexOf(".")), b.slice(b.indexOf(".") + 1)]);
  oder?.forEach(([k]) => pruefeSpalte(k));
  const filter = [...url.searchParams].filter(([k]) => !["select", "order", "limit", "offset", "on_conflict", "columns", "or"].includes(k));
  filter.forEach(([k]) => pruefeSpalte(k.split("->")[0]));
  // jsonb-Pfad wie "payload->transaction->>id"
  const lies = (z: Zeile, k: string) => k.split(/->>?/).reduce((o: any, teil) => o?.[teil], z);
  const auswahl = (url.searchParams.get("select") ?? "*").split(",").map((s) => s.trim());
  // Eingebettet ist nur packages(package_type) am Angebot.
  const eingebettet = (s: string) => pfad === "v2_offer_options" && s === "packages(package_type)";
  if (auswahl[0] !== "*") auswahl.filter((s) => !eingebettet(s)).forEach(pruefeSpalte);
  const treffer = () =>
    tabelle.filter((z) => filter.every(([k, v]) => passt(lies(z, k), v)) && (!oder || oder.some(([k, v]) => passt(z[k], v))));
  const forme = (z: Zeile) => {
    if (auswahl[0] === "*") return Object.fromEntries([...spalten[pfad]].map((s) => [s, z[s] ?? null]));
    return Object.fromEntries(auswahl.map((s) => {
      if (!eingebettet(s)) return [s, z[s] ?? null];
      const paket = welt.tabellen.packages.find((x) => x.id === z.package_id);
      return ["packages", paket ? { package_type: paket.package_type } : null];
    }));
  };
  const antwort = (zeilen: Zeile[], status: number) => {
    if (kopf.get("accept")?.includes("vnd.pgrst.object")) {
      if (zeilen.length !== 1) {
        return json({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `The result contains ${zeilen.length} rows` }, 406);
      }
      return json(forme(zeilen[0]), status);
    }
    return json(zeilen.map(forme), status);
  };
  const wiedergabe = kopf.get("prefer")?.includes("return=representation") ?? false;
  const verletzt = (neu: Zeile, ausser?: Zeile): Response | null => {
    for (const s of EINDEUTIG[pfad]) {
      if (neu[s] != null && tabelle.some((z) => z !== ausser && z[s] === neu[s])) {
        return json({ code: "23505", message: `duplicate key value violates unique constraint "${pfad}_${s}_key"` }, 409);
      }
    }
    const regel = pruefeRegeln(pfad, neu);
    return regel ? json({ code: "23514", message: `new row violates check constraint "${regel}"` }, 400) : null;
  };

  if (methode === "GET") {
    const order = url.searchParams.get("order")?.split(",").map((o) => o.split(".")) ?? [];
    order.forEach(([s]) => pruefeSpalte(s));
    const zeilen = treffer().sort((a, b) => {
      for (const [s, richtung] of order) if (a[s] !== b[s]) return (a[s] < b[s] ? -1 : 1) * (richtung === "desc" ? -1 : 1);
      return 0;
    });
    return antwort(zeilen.slice(0, Number(url.searchParams.get("limit") ?? Infinity)), 200);
  }
  if (methode === "POST") {
    const eingabe = JSON.parse(koerper);
    const konflikt = url.searchParams.get("on_conflict");
    const ergebnis: Zeile[] = [];
    for (const roh of Array.isArray(eingabe) ? eingabe : [eingabe]) {
      Object.keys(roh).forEach(pruefeSpalte);
      const vorhanden = konflikt ? tabelle.find((z) => roh[konflikt] != null && z[konflikt] === roh[konflikt]) : undefined;
      if (vorhanden) {
        ergebnis.push(Object.assign(vorhanden, roh));
        continue;
      }
      const neu = { id: neueId(), created_at: new Date().toISOString(), ...VORGABEN[pfad]?.(), ...roh };
      const fehler = verletzt(neu);
      if (fehler) return fehler;
      tabelle.push(neu);
      ergebnis.push(neu);
    }
    return wiedergabe ? antwort(ergebnis, 201) : new Response(null, { status: 201 });
  }
  if (methode === "PATCH") {
    const aenderung = JSON.parse(koerper);
    const fehlend = Object.keys(aenderung).find((s) => BEKANNT_FEHLEND.includes(`${pfad}.${s}`));
    if (fehlend) return json({ code: "PGRST204", message: `Could not find the '${fehlend}' column of '${pfad}' in the schema cache` }, 400);
    Object.keys(aenderung).forEach(pruefeSpalte);
    if (filter.length === 0) unerwartet(`PATCH ${pfad} ohne Filter`);
    const zeilen = treffer();
    for (const z of zeilen) {
      const fehler = verletzt({ ...z, ...aenderung }, z);
      if (fehler) return fehler;
      Object.assign(z, aenderung);
    }
    return wiedergabe ? antwort(zeilen, 200) : new Response(null, { status: 204 });
  }
  return unerwartet(`${methode} ${pfad}`);
}

function rpc(name: string, p: any): Response {
  if (name === "report_system_error_internal") {
    welt.meldungen.push({ source: p.p_source, severity: p.p_severity, message: p.p_message });
    return json(null);
  }
  if (name === "claim_maestro_handoffs") {
    // wie supabase/migrations/20260717140852: fällige Einträge, dazu nach 5 Minuten die eines abgebrochenen Laufs
    const faellig = welt.tabellen.maestro_handoff_outbox
      .filter((z) =>
        (["pending", "retry"].includes(z.status) && Date.parse(z.next_attempt_at) <= jetzt) ||
        (z.status === "processing" && Date.parse(z.last_attempt_at) < jetzt - 5 * 60_000))
      .sort((a, b) => Date.parse(a.next_attempt_at) - Date.parse(b.next_attempt_at))
      .slice(0, p.batch_size ?? 20);
    for (const z of faellig) Object.assign(z, { status: "processing", attempt_count: z.attempt_count + 1, last_attempt_at: new Date().toISOString() });
    return json(faellig.map(({ id, delivery_event_id, raw_body, attempt_count, kind }) => ({ id, delivery_event_id, raw_body, attempt_count, kind })));
  }
  if (name === "gift_consume_stock") return json({ oversold: false });
  if (name === "get_next_order_number") return json(42);
  return unerwartet(`RPC ${name}`);
}

// ─── Stripe ──────────────────────────────────────────────────────────────
function formular(koerper: string): any {
  const out: any = {};
  for (const [k, v] of new URLSearchParams(koerper)) {
    const teile = k.replaceAll("]", "").split("[");
    let o = out;
    teile.forEach((t, i) => (i === teile.length - 1 ? (o[t] = v) : (o = o[t] ??= {})));
  }
  return out;
}

const stripeFehler = (message: string, status: number) => json({ error: { type: "invalid_request_error", message } }, status);

function stripeApi(methode: string, url: URL, kopf: Headers, koerper: string): Response {
  const s = welt.stripe;
  if (kopf.get("authorization") !== `Bearer ${geheim.stripeKey}`) return stripeFehler("Invalid API Key", 401);
  if (s.ausfall === "http500") return json({ error: { type: "api_error", message: "Stripe gestört" } }, 500);
  const pfad = url.pathname;
  if (s.ausfall && typeof s.ausfall === "object" && pfad.startsWith(s.ausfall.nur ?? "/")) {
    return s.ausfall.art === "recht" ? stripeFehler("The provided key does not have the required permissions", 403) : stripeFehler("No such object", 404);
  }

  if (methode === "POST" && pfad === "/v1/checkout/sessions") {
    const f = formular(koerper);
    for (const md of [f.metadata ?? {}, f.payment_intent_data?.metadata ?? {}]) {
      if (Object.keys(md).length > 50) return stripeFehler("too many metadata keys", 400);
      for (const [k, v] of Object.entries(md)) {
        if (k.length > 40 || (v as string).length > 500) return stripeFehler(`metadata ${k} too long`, 400);
      }
    }
    const posten = Object.values(f.line_items) as any[];
    const id = `cs_live_${String(s.sessions.size + 1).padStart(6, "0")}`;
    const session = {
      id,
      object: "checkout.session",
      url: `https://checkout.stripe.com/c/pay/${id}`,
      livemode: true,
      status: "open",
      payment_status: "unpaid",
      payment_intent: null,
      amount_total: posten.reduce((a, p) => a + Number(p.quantity) * Number(p.price_data.unit_amount), 0),
      currency: posten[0].price_data.currency,
      customer_email: f.customer_email ?? null,
      customer_details: null,
      metadata: f.metadata ?? {},
      _piMetadata: f.payment_intent_data?.metadata ?? {},
    };
    s.sessions.set(id, session);
    return json(session);
  }
  if (methode === "GET") {
    let m: RegExpMatchArray | null;
    if ((m = pfad.match(/^\/v1\/payment_intents\/(\w+)$/))) {
      const pi = s.zahlungen.get(m[1]);
      return pi ? json(pi) : stripeFehler("No such payment_intent", 404);
    }
    if ((m = pfad.match(/^\/v1\/charges\/(\w+)$/))) {
      const ch = s.charges.get(m[1]);
      return ch ? json(ch) : stripeFehler("No such charge", 404);
    }
    if ((m = pfad.match(/^\/v1\/payment_methods\/pm_(\w+)$/))) return json({ id: `pm_${m[1]}`, object: "payment_method", type: "card" });
    if ((m = pfad.match(/^\/v1\/checkout\/sessions\/(\w+)\/line_items$/))) {
      return json({ object: "list", data: [{ id: "li_1", object: "item", quantity: s.sessions.get(m[1])._menge }], has_more: false });
    }
    if (pfad === "/v1/checkout/sessions" && url.searchParams.get("payment_intent")) {
      const data = [...s.sessions.values()].filter((x) => x.payment_intent === url.searchParams.get("payment_intent"));
      return json({ object: "list", data, has_more: false });
    }
    if (pfad === "/v1/refunds" && url.searchParams.get("charge")) {
      const data = s.erstattungen.filter((r) => r.charge === url.searchParams.get("charge")).reverse();
      return json({ object: "list", data, has_more: false });
    }
  }
  return unerwartet(`Stripe ${methode} ${pfad}`);
}

/** Eine Session, die nicht über create-voucher-checkout entsteht (andere Bestellarten, Altkäufe). */
export function legeSession(s: { metadata: Record<string, string>; amount_total: number; customer_email?: string; piMetadata?: Record<string, string>; menge?: number }): string {
  const id = `cs_live_${String(welt.stripe.sessions.size + 1).padStart(6, "0")}`;
  welt.stripe.sessions.set(id, {
    id, object: "checkout.session", livemode: true, status: "open", payment_status: "unpaid", payment_intent: null,
    amount_total: s.amount_total, currency: "eur", customer_email: s.customer_email ?? null, customer_details: null,
    metadata: s.metadata, _piMetadata: s.piMetadata ?? {}, _menge: s.menge ?? 1,
  });
  return id;
}

/** Der Kunde schließt den Checkout ab. Wie bei Stripe: die PaymentIntent-Metadaten werden auf die Charge kopiert, die der Session nicht. */
export function schliesseAb(sessionId: string, kunde: { name: string; email: string; phone?: string }, bezahlt = true): any {
  const s = welt.stripe.sessions.get(sessionId);
  const nr = sessionId.slice(-6);
  if (!s.payment_intent) {
    s.payment_intent = `pi_${nr}`;
    s.customer_details = { name: kunde.name, email: kunde.email, phone: kunde.phone ?? null };
    s.status = "complete";
    welt.stripe.zahlungen.set(s.payment_intent, {
      id: s.payment_intent, object: "payment_intent", amount: s.amount_total, currency: s.currency, livemode: s.livemode,
      payment_method: `pm_${nr}`, latest_charge: `ch_${nr}`, metadata: { ...s._piMetadata },
    });
    welt.stripe.charges.set(`ch_${nr}`, {
      id: `ch_${nr}`, object: "charge", amount: s.amount_total, amount_refunded: 0, currency: s.currency, livemode: s.livemode,
      payment_intent: s.payment_intent, metadata: { ...s._piMetadata }, receipt_email: null,
      billing_details: { name: kunde.name, email: kunde.email, phone: kunde.phone ?? null },
    });
  }
  if (bezahlt) s.payment_status = "paid";
  return s;
}

export function erstatte(paymentIntent: string, betrag: number): any {
  const charge = [...welt.stripe.charges.values()].find((c) => c.payment_intent === paymentIntent);
  charge.amount_refunded += betrag;
  welt.stripe.erstattungen.push({
    id: `re_${String(welt.stripe.erstattungen.length + 1).padStart(6, "0")}`, object: "refund", amount: betrag, charge: charge.id,
    created: Math.floor(jetzt / 1000), currency: charge.currency, status: "succeeded",
  });
  return charge;
}

export const rueckbuchung = (paymentIntent: string, betrag: number, status = "needs_response"): any => {
  const charge = [...welt.stripe.charges.values()].find((c) => c.payment_intent === paymentIntent);
  // metadata gehört dem Streitfall und ist leer
  return { id: `dp_${charge.id.slice(3)}`, object: "dispute", amount: betrag, currency: "eur", charge: charge.id, payment_intent: paymentIntent, reason: "fraudulent", status, metadata: {}, livemode: true };
};

/** Ereignis als Rohtext, wie Stripe es bei jeder Wiederholung gleich schickt. */
export function ereignis(typ: string, objekt: any): string {
  const { _piMetadata: _, _menge: __, ...rest } = objekt;
  return JSON.stringify({
    id: `evt_${String(++welt.zaehler).padStart(6, "0")}`, object: "event", type: typ, created: Math.floor(jetzt / 1000), livemode: true,
    api_version: "2025-08-27.basil", data: { object: rest },
  });
}

export async function hmac(schluessel: string, text: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(schluessel), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ─── MAESTRO ─────────────────────────────────────────────────────────────
const VOUCHER_GRENZEN: Record<string, number> = { occasion: 40, recipientName: 80, dedication: 300, fromName: 80 };

/** Prüft eine Gutschein-Meldung gegen docs/GUTSCHEIN-SHOP-VERTRAG.md (§ 1, § 6) in maestro-cloud. */
export function vertragsverstoesse(p: any): string[] {
  const v: string[] = [];
  const soll = (ok: boolean, was: string) => void (ok || v.push(was));
  soll(p.orderKind === "voucher", "orderKind ist nicht voucher");
  soll(Number.isInteger(p.amountTotalCents) && p.amountTotalCents >= 1000 && p.amountTotalCents <= 50000, "amountTotalCents");
  for (const f of ["deliveryEventId", "sourceSystem", "sourceOrderId", "orderNumber", "customerEmail"]) soll(typeof p[f] === "string" && p[f] !== "", f);
  // Regeln aus checkoutOrderSchema (checkout-order.ts); die Adressregel ist die von zod 3.25.
  soll(/^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-\.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$/i.test(p.customerEmail) && p.customerEmail.length <= 320, "customerEmail nach zod");
  soll(typeof p.customerName === "string" && p.customerName.length <= 200, "customerName");
  soll(p.phone === undefined || p.phone.length <= 60, "phone");
  soll(p.deliveryEventId.length <= 200 && p.sourceOrderId.length <= 200 && p.orderNumber.length <= 120, "Länge der Kennungen");
  soll(p.livemode === undefined || typeof p.livemode === "boolean", "livemode kein Wahrheitswert");
  const t = p.transaction;
  if (t) {
    soll(["charge", "refund", "chargeback"].includes(t.txnKind), "txnKind");
    soll(t.status === "succeeded" && t.currency === "eur" && t.provider === "stripe", "transaction");
    soll(Number.isInteger(t.amountCents) && t.amountCents > 0 && t.amountCents <= p.amountTotalCents, "transaction.amountCents");
    soll(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(t.occurredAt), "occurredAt");
  }
  if (p.voucher !== undefined) {
    soll(typeof p.voucher === "object" && p.voucher !== null && !Array.isArray(p.voucher), "voucher kein Objekt");
    for (const [k, w] of Object.entries(p.voucher)) {
      if (k === "design") soll(["festlich", "schlicht", "geburtstag"].includes(w as string), "design");
      else soll(k in VOUCHER_GRENZEN && typeof w === "string" && Array.from(w).length <= VOUCHER_GRENZEN[k], `voucher.${k}`);
    }
  }
  return v;
}

async function maestro(methode: string, kopf: Headers, koerper: string): Promise<Response> {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(kopf.get("x-maestro-signature") ?? "");
  if (methode !== "POST" || !m || Math.abs(Number(m[1]) - jetzt / 1000) > 300 || (await hmac(geheim.maestro, `${m[1]}.${koerper}`)) !== m[2]) {
    welt.maestro.verstoesse.push("Signatur");
    return json({ error: "invalid_signature" }, 401);
  }
  if (welt.maestro.antwort) return welt.maestro.antwort();
  if (new TextEncoder().encode(koerper).byteLength > 20_000) welt.maestro.verstoesse.push("über 20 KB");
  const p = JSON.parse(koerper);
  if (p.orderKind === "voucher") welt.maestro.verstoesse.push(...vertragsverstoesse(p));
  const vorhanden = welt.maestro.angenommen.get(p.deliveryEventId);
  if (vorhanden !== undefined && vorhanden !== koerper) return json({ error: "payload_conflict" }, 409);
  welt.maestro.angenommen.set(p.deliveryEventId, koerper);
  return json({ data: { eventId: "m-evt", paymentId: "m-pay", ...(vorhanden ? { deduped: true } : {}) } });
}

// ─── fetch ───────────────────────────────────────────────────────────────
let offen = 0;

async function ersatzFetch(eingabe: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const anfrage = new Request(eingabe, init);
  const url = new URL(anfrage.url);
  const koerper = await anfrage.text();
  const methode = anfrage.method;
  const kopf = anfrage.headers;

  let ziel: Aufruf["ziel"];
  let ausfuehren: () => Response | Promise<Response>;
  if (url.origin === "https://api.stripe.com") {
    ziel = "stripe";
    ausfuehren = () => stripeApi(methode, url, kopf, koerper);
  } else if (url.origin === SUPABASE && url.pathname.startsWith("/rest/v1/")) {
    ziel = "db";
    ausfuehren = () => datenbank(methode, url, kopf, koerper);
  } else if (url.origin === SUPABASE && url.pathname.startsWith("/functions/v1/")) {
    ziel = "function";
    const antworten: Record<string, unknown> = {
      "create-lexoffice-invoice": { success: true, documentId: "lex-1", documentType: "invoice" },
      "get-lexoffice-document-by-id": { pdf: "JVBERi0=", filename: "Rechnung.pdf" },
      "send-order-notification": { success: true },
      "create-lexoffice-downpayment-invoice": { success: true },
      "create-lexoffice-final-invoice": { success: true },
      "create-manual-invoice": { success: true },
      "send-payment-confirmation-v2": { success: true },
    };
    const name = url.pathname.slice("/functions/v1/".length);
    if (!(name in antworten)) unerwartet(`Function ${name}`);
    ausfuehren = () => json(antworten[name]);
  } else if (methode === "POST" && url.href === "https://api.resend.com/emails") {
    ziel = "mail";
    ausfuehren = () => json({ id: "mail-1" });
  } else if (url.href === MAESTRO_URL) {
    ziel = "maestro";
    ausfuehren = () => maestro(methode, kopf, koerper);
  } else unerwartet(`${methode} ${url.href}`);

  const aufruf: Aufruf = { methode, url: url.href, ziel, koerper, kopf };
  await welt.schleuse?.();
  welt.aufrufe.push(aufruf);
  const stoerung = welt.stoerung?.(aufruf, welt.aufrufe.length);
  if (stoerung === "vorher" || (ziel === "stripe" && welt.stripe.ausfall === "netz")) throw new TypeError("error sending request (Test)");
  const antwort = await ausfuehren();
  if (stoerung === "nachher") throw new TypeError("connection closed before message completed (Test)");
  return antwort;
}

// ─── Handler laden ───────────────────────────────────────────────────────
export type Handler = (r: Request) => Promise<Response>;

/** Lädt ein index.ts und liefert dessen Handler: std/http `serve` bekommt einen Zuhörer, der nur Testanfragen annimmt. */
async function ladeHandler(name: string): Promise<Handler> {
  const warteschlange: any[] = [];
  let wecke: (() => void) | null = null;
  const naechste = async () => {
    while (warteschlange.length === 0) await new Promise<void>((r) => (wecke = r));
    return warteschlange.shift();
  };
  const addr = { transport: "tcp", hostname: "127.0.0.1", port: 0 };
  let verbunden = false;
  const zuhoerer = {
    addr,
    close() {},
    accept: () => (verbunden ? new Promise(() => {}) : (verbunden = true, Promise.resolve({ localAddr: addr, remoteAddr: addr, _nextRequest: naechste }))),
  };
  let gerufen = 0;
  (Deno as any).listen = () => (gerufen++, zuhoerer);
  (Deno as any).serveHttp = (conn: any) => ({ nextRequest: conn._nextRequest, close() {} });
  // Zusammengesetzter Pfad: die Datei wird ausgeführt, aber nicht mit geprüft (handle-stripe-webhook hat Alt-Typfehler).
  await import(`file://${encodeURI(WURZEL)}/${name}/index.ts`);
  for (let i = 0; i < 20 && gerufen === 0; i++) await new Promise((r) => echterTimeout(r, 5));
  if (gerufen !== 1) throw new Error(`${name}: serve() hat nicht gestartet`);
  return (request) =>
    new Promise((fertig) => {
      warteschlange.push({ request, respondWith: (r: Response) => (fertig(r), Promise.resolve()) });
      wecke?.();
    });
}

leseSpalten();
globalThis.fetch = (eingabe, init) => {
  offen++;
  return ersatzFetch(eingabe, init).finally(() => offen--);
};
globalThis.Date = StehendeDate as DateConstructor;
// Pausen zwischen Wiederholungen (Stripe-Bibliothek) überspringen, Zeitlimits behalten.
(globalThis as any).setTimeout = (f: any, ms = 0, ...a: any[]) => echterTimeout(f, ms >= 10_000 ? ms : 0, ...a);
setzeZurueck();

export const checkout = await ladeHandler("create-voucher-checkout");
export const webhook = await ladeHandler("handle-stripe-webhook");
export const zustellung = await ladeHandler("deliver-maestro-handoff");

/** Wartet, bis auch nicht abgewartete Aufrufe des Handlers (Fehlermeldungen) fertig sind. */
export async function ruhe(): Promise<void> {
  for (let still = 0; still < 3;) {
    await new Promise((r) => echterTimeout(r, 0));
    still = offen === 0 ? still + 1 : 0;
  }
}

async function rufe(handler: Handler, r: Request, abwarten = true): Promise<{ status: number; body: any }> {
  const antwort = await handler(r);
  const body = await antwort.json();
  if (abwarten) await ruhe();
  return { status: antwort.status, body };
}

export const kaufe = (body: Record<string, unknown>) =>
  rufe(checkout, new Request("https://shop.test/create-voucher-checkout", {
    method: "POST", headers: { origin: "https://events-storia.de", "content-type": "application/json" }, body: JSON.stringify(body),
  }));

/** Stellt ein Ereignis zu, gültig signiert wie von Stripe. `abwarten` aus, wenn gleichzeitig eine andere Verarbeitung steht. */
export async function stelleEreignisZu(roh: string, abwarten = true): Promise<{ status: number; body: any }> {
  const t = Math.floor(jetzt / 1000);
  const signatur = `t=${t},v1=${await hmac(geheim.webhook, `${t}.${roh}`)}`;
  return rufe(webhook, new Request("https://shop.test/handle-stripe-webhook", { method: "POST", headers: { "stripe-signature": signatur }, body: roh }), abwarten);
}

export const stelleAnMaestroZu = () =>
  rufe(zustellung, new Request("https://shop.test/deliver-maestro-handoff", { method: "POST", headers: { "x-cron-secret": geheim.cron }, body: "{}" }));

// ─── Auswertung ──────────────────────────────────────────────────────────
export const outbox = () => welt.tabellen.maestro_handoff_outbox;
export const anZiel = (ziel: Aufruf["ziel"]) => welt.aufrufe.filter((a) => a.ziel === ziel);
export const mails = () => anZiel("mail").map((a) => JSON.parse(a.koerper));
export const lexoffice = () => anZiel("function").filter((a) => a.url.includes("lexoffice"));

/** Ein Durchlauf: frische Umgebung, kein Netzrecht, am Ende kein einziger nicht nachgestellter Aufruf. */
export function durchlauf(name: string, fn: () => Promise<void>): void {
  Deno.test({
    name,
    permissions: { net: false, run: false, env: true, read: true, write: true },
    // Die Handler laufen über den einzelnen Test hinaus weiter.
    sanitizeOps: false,
    sanitizeResources: false,
    fn: async () => {
      const { log, warn, error } = console;
      if (!Deno.env.get("DURCHLAUF_PROTOKOLL")) {
        console.log = console.warn = console.error = (...teile: unknown[]) => void welt.protokoll.push(teile.join(" "));
      }
      try {
        setzeZurueck();
        await fn();
        await ruhe();
        assertEquals(welt.unerwartet, [], "nicht nachgestellte Aufrufe");
        assertEquals(welt.maestro.verstoesse, [], "Verstöße gegen den Vertrag");
      } finally {
        Object.assign(console, { log, warn, error });
      }
    },
  });
}
