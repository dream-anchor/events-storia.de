/**
 * Geschenkkorb: Anfrage an create-lexoffice-invoice (Rechnung bezahlter Bestellungen).
 * Mischware: je Korb eine Position pro Steuersatz-Anteil (Steuerberater-Aufteilung `vat_split`);
 * ohne gültige Aufteilung wird KEINE Anfrage gebaut (null) -> Rechnung manuell/nach Klärung.
 */
import { isValidVatSplit, splitGrossByVat, type VatShare } from "./giftPricing.ts";

export interface GiftInvoiceOrder {
  id: string; order_number: string; customer_name: string; customer_email: string; customer_phone: string | null;
  handover: "pickup" | "delivery" | "with_catering"; catering_order_number?: string | null; handover_date: string; handover_time: string | null;
  delivery_street: string | null; delivery_zip: string | null; delivery_city: string | null;
  distance_km: number | null; delivery_fee_cents: number; delivery_vat_rate: number | null; total_cents: number;
  gift_message: string | null;
}
export interface GiftInvoiceItem { basket_name: string; variant_label: string; qty: number; unit_price_cents: number; vat_split: unknown }

const eur = (c: number) => Math.round(c) / 100;

export function buildGiftInvoiceRequest(o: GiftInvoiceOrder, items: GiftInvoiceItem[]): Record<string, unknown> | null {
  const invoiceItems: Record<string, unknown>[] = [];
  for (const it of items) {
    if (!isValidVatSplit(it.vat_split)) return null;
    const parts = splitGrossByVat(it.unit_price_cents, it.vat_split as VatShare[]);
    parts.forEach((p, idx) => {
      if (p.gross_cents === 0) return;
      invoiceItems.push({
        id: `${o.order_number}-${invoiceItems.length + 1}`,
        name: `${it.basket_name} – ${it.variant_label}${parts.length > 1 ? ` (Anteil ${idx + 1}/${parts.length}, ${p.rate} % MwSt.)` : ""}`,
        quantity: it.qty,
        price: eur(p.gross_cents), // Brutto je Stück; Satz je Position
        taxRatePercentage: p.rate,
      });
    });
  }
  const subtotalCents = items.reduce((s, i) => s + i.unit_price_cents * i.qty, 0);
  const address = o.handover === "delivery" ? `${o.delivery_street}\n${o.delivery_zip} ${o.delivery_city}` : undefined;
  return {
    orderType: "gift_basket",
    orderId: o.id,
    orderNumber: o.order_number,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    customerPhone: o.customer_phone ?? "",
    billingAddress: { name: o.customer_name, street: o.delivery_street ?? "", zip: o.delivery_zip ?? "", city: o.delivery_city ?? "", country: "DE" },
    items: invoiceItems,
    subtotal: eur(subtotalCents),
    deliveryCost: eur(o.delivery_fee_cents),
    deliveryTaxRatePercentage: o.delivery_vat_rate ?? 19,
    minimumOrderSurcharge: 0,
    distanceKm: o.distance_km ?? undefined,
    grandTotal: eur(o.total_cents),
    isPickup: o.handover === "pickup",
    documentType: "invoice",
    isPaid: true,
    paymentMethod: "stripe",
    desiredDate: o.handover_date,
    desiredTime: o.handover === "pickup" ? o.handover_time ?? undefined : undefined,
    deliveryAddress: address,
    // Mischbestellung: zweite Rechnung zur Catering-Bestellung (keine Liefergebühr, keine Adresse: Lieferung läuft über das Catering)
    notes: [o.handover === "with_catering" ? `Geliefert bzw. abgeholt mit Catering-Bestellung ${o.catering_order_number ?? ""}`.trim() : "", o.gift_message ? `Grußkarte: ${o.gift_message}` : ""].filter(Boolean).join("\n") || undefined,
  };
}

// ── Rechnungs-Sperre (Anspruch) ──────────────────────────────────────────────
// gift_orders.lexoffice_invoice_id trägt während der Erzeugung eine Sperre:
//   "pending:<ms>" bzw. "pending:<ms>:<zufall>"  laufender Anspruch; älter als 10 Min = verwaist, darf übernommen werden
//   "pending:manual:<LexOffice-ID>"              Rechnung existiert in LexOffice, die ID ließ sich nicht speichern:
//                                                wird NIE verwaist -> kein Sweep erzeugt eine zweite Rechnung (Handklärung)
export const GIFT_INVOICE_CLAIM_TTL_MS = 10 * 60_000;
export const GIFT_INVOICE_UNSAVED_PREFIX = "pending:manual:";
/** Kopfzeile, mit der ensureGiftInvoice sein Sperr-Token an create-lexoffice-invoice übergibt. */
export const GIFT_INVOICE_CLAIM_HEADER = "x-gift-invoice-claim";
const CLAIM_RE = /^pending:(\d+)(?::[0-9a-f]+)?$/;

/** true, wenn lexoffice_invoice_id nur ein verwaister Anspruch ist ("pending" ohne Zeit oder "pending:<ms>[:<zufall>]" älter als TTL). */
export function isStaleInvoiceClaim(v: string, nowMs = Date.now()): boolean {
  if (v === "pending") return true;
  const m = CLAIM_RE.exec(v);
  return !!m && nowMs - Number(m[1]) > GIFT_INVOICE_CLAIM_TTL_MS;
}
export function isInvoiceClaimToken(v: unknown): v is string {
  return typeof v === "string" && CLAIM_RE.test(v);
}
export function newInvoiceClaimToken(nowMs = Date.now()): string {
  // Bewusst nur der Zeitstempel: Eindeutigkeit kommt aus dem bedingten UPDATE (nur ein Aufruf gewinnt den gelesenen Stand).
  return `pending:${nowMs}`;
}

// deno-lint-ignore no-explicit-any
type Supa = any;

/**
 * Setzt bzw. bestätigt die Sperre atomar. Ohne `givenToken`: neue Sperre, nur wenn das Feld noch den gelesenen Stand hat
 * (leer oder die gelesene, verwaiste Sperre). Mit `givenToken` (von ensureGiftInvoice übergeben): nur gültig, solange genau
 * dieses Token noch im Feld steht. Rückgabe: das eigene Token oder null (jemand anderes hält die Sperre).
 */
export async function claimGiftInvoice(supabase: Supa, orderId: string, current: string | null, givenToken?: string): Promise<string | null> {
  const token = givenToken ?? newInvoiceClaimToken();
  let q = supabase.from("gift_orders").update({ lexoffice_invoice_id: token }).eq("id", orderId);
  if (givenToken) q = q.eq("lexoffice_invoice_id", givenToken);
  else q = current ? q.eq("lexoffice_invoice_id", current) : q.is("lexoffice_invoice_id", null);
  const { data, error } = await q.select("id");
  return !error && Array.isArray(data) && data.length > 0 ? token : null;
}

export function releaseGiftInvoiceClaim(supabase: Supa, orderId: string, token: string) {
  return supabase.from("gift_orders").update({ lexoffice_invoice_id: null }).eq("id", orderId).eq("lexoffice_invoice_id", token);
}

/** Wandelt die eigene Sperre in eine dauerhafte um (wird nie verwaist). true, wenn sie jetzt dauerhaft ist. */
export async function blockGiftInvoiceClaim(supabase: Supa, orderId: string, token: string, documentId: string): Promise<boolean> {
  const marker = `${GIFT_INVOICE_UNSAVED_PREFIX}${documentId}`;
  for (let i = 0; i < 2; i++) {
    try {
      const { data, error } = await supabase.from("gift_orders").update({ lexoffice_invoice_id: marker })
        .eq("id", orderId).eq("lexoffice_invoice_id", token).select("id");
      if (!error) return Array.isArray(data) && data.length > 0;
    } catch { /* nächster Versuch */ }
  }
  return false;
}

/**
 * Speichert die fertige LexOffice-ID NUR, wenn die eigene Sperre noch im Feld steht. Schlägt das fehl (Fehler oder 0 Zeilen),
 * wird die Sperre nicht freigegeben, sondern dauerhaft gemacht: Die Rechnung existiert bereits in LexOffice.
 */
export async function saveGiftInvoiceId(
  supabase: Supa, orderId: string, token: string, documentId: string,
): Promise<{ saved: true } | { saved: false; reason: string; blocked: boolean }> {
  let reason: string;
  try {
    const { data, error } = await supabase.from("gift_orders").update({ lexoffice_invoice_id: documentId })
      .eq("id", orderId).eq("lexoffice_invoice_id", token).select("id");
    if (!error && Array.isArray(data) && data.length > 0) return { saved: true };
    reason = error ? `Speichern fehlgeschlagen: ${error.message}` : "Die eigene Sperre stand nicht mehr im Feld (0 Zeilen geändert).";
  } catch (e) {
    reason = `Speichern fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`;
  }
  return { saved: false, reason, blocked: await blockGiftInvoiceClaim(supabase, orderId, token, documentId) };
}

// ── Rechnung anfordern (Webhook UND Ablauf-Sweep) ───────────────────────────
export type GiftInvoiceOutcome =
  | { outcome: "created" }
  | { outcome: "claimed_elsewhere" } // parallele Zustellung/Sweep bearbeitet es schon
  | { outcome: "not_online" } // vor Ort bezahlt: nie eine Rechnung (dort gibt es eine Quittung)
  | { outcome: "no_vat_split" } // Steuer-Aufteilung fehlt: Retry sinnlos, manuell
  | { outcome: "failed"; error: string };

/**
 * Fordert die LexOffice-Rechnung einer bezahlten Bestellung an. Setzt die Sperre und gibt ihr Token an
 * create-lexoffice-invoice weiter (Kopfzeile x-gift-invoice-claim); dort wird die fertige ID nur unter diesem Token gespeichert.
 * Eine Sperre älter als GIFT_INVOICE_CLAIM_TTL_MS gilt als verwaist und wird übernommen.
 * Voraussetzung (vom Aufrufer): echte Bestellung (nicht is_test), bezahlt.
 * Geschäftsregel (Inhaber, 21.12.2026): NUR online bezahlte Bestellungen bekommen eine Rechnung. Alles andere (vor Ort)
 * bricht hier sofort ab, vor jedem Anspruch und vor jedem LexOffice-Aufruf.
 */
export async function ensureGiftInvoice(
  supabase: Supa,
  order: GiftInvoiceOrder & { lexoffice_invoice_id: string | null; payment_method?: string | null },
): Promise<GiftInvoiceOutcome> {
  if (order.payment_method !== "online") return { outcome: "not_online" };
  if (order.lexoffice_invoice_id && !isStaleInvoiceClaim(order.lexoffice_invoice_id)) return { outcome: "claimed_elsewhere" };

  const claimToken = await claimGiftInvoice(supabase, order.id, order.lexoffice_invoice_id);
  if (!claimToken) return { outcome: "claimed_elsewhere" };

  const release = () => releaseGiftInvoiceClaim(supabase, order.id, claimToken);
  let keepClaim = false;
  try {
    const { data: items } = await supabase
      .from("gift_order_items")
      .select("basket_name, variant_label, qty, unit_price_cents, vat_split")
      .eq("order_id", order.id)
      .order("created_at");
    const request = buildGiftInvoiceRequest(order, items ?? []);
    if (!request) {
      await release();
      return { outcome: "no_vat_split" };
    }
    const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/create-lexoffice-invoice`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, [GIFT_INVOICE_CLAIM_HEADER]: claimToken },
      body: JSON.stringify(request),
    });
    const result = await res.json().catch(() => ({}));
    if (result?.code === "save_failed") {
      // Rechnung existiert in LexOffice, nur die ID fehlt bei uns: Sperre NICHT freigeben (sonst zweite Rechnung im Sweep).
      keepClaim = true;
      if (result.documentId) await blockGiftInvoiceClaim(supabase, order.id, claimToken, String(result.documentId));
    }
    if (!res.ok || result?.success === false || result?.skipped) {
      throw new Error(`create-lexoffice-invoice: ${res.status} ${JSON.stringify(result).slice(0, 300)}`);
    }
    return { outcome: "created" };
  } catch (e) {
    if (!keepClaim) await release();
    return { outcome: "failed", error: e instanceof Error ? e.message : String(e) };
  }
}

// ── create-lexoffice-invoice, Zweig gift_basket: Anfrage NUR aus der Datenbank ──────────────────────────────────────
export type GiftInvoiceRequestResult =
  | { ok: true; order: { id: string; order_number: string; customer_email: string; total_cents: number }; request: Record<string, unknown>; currentClaim: string | null }
  | { ok: false; status: number; code: "not_found" | "not_online" | "test_order" | "not_paid" | "invoice_exists" | "invoice_in_progress" | "no_vat_split" | "total_mismatch"; error: string };

const IN_PROGRESS = { ok: false as const, status: 409, code: "invoice_in_progress" as const, error: "Für diese Bestellung wird bereits eine Rechnung erzeugt oder ein früherer Versuch muss von Hand geklärt werden – es wird keine zweite Rechnung erstellt." };

/**
 * Baut die Rechnungs-Anfrage einer Geschenkkorb-Bestellung ausschließlich aus gift_orders/gift_order_items.
 * Sicherheitsregel (21.12.2026): Positionen, Mengen, Preise und Lieferkosten aus dem Request-Body werden NIE übernommen.
 * Nur online bezahlte, echte Bestellungen ohne fertige Rechnung. Eine FRISCHE Sperre wird nur durchgelassen, wenn der
 * Aufrufer genau ihr Token mitbringt (`opts.claimToken`, von ensureGiftInvoice). Ohne Token: Feld leer oder Sperre verwaist.
 * Betragsabgleich: Summe(Stückpreis × Menge) + Liefergebühr muss dem gespeicherten Gesamtbetrag entsprechen.
 * Diese Funktion schreibt nichts; die Sperre setzt der Aufrufer danach mit claimGiftInvoice.
 */
export async function loadGiftInvoiceRequest(
  supabase: Supa, orderId: string, opts: { claimToken?: string; nowMs?: number } = {},
): Promise<GiftInvoiceRequestResult> {
  const { data: o } = await supabase
    .from("gift_orders")
    .select("id, order_number, customer_name, customer_email, customer_phone, handover, catering_order_number, handover_date, handover_time, delivery_street, delivery_zip, delivery_city, distance_km, delivery_fee_cents, delivery_vat_rate, total_cents, gift_message, payment_method, is_test, paid_at, lexoffice_invoice_id")
    .eq("id", orderId)
    .maybeSingle();
  if (!o) return { ok: false, status: 404, code: "not_found", error: "Bestellung nicht gefunden." };
  if (o.payment_method !== "online") {
    return { ok: false, status: 409, code: "not_online", error: "Vor Ort bezahlte Geschenkkorb-Bestellungen erhalten keine Rechnung." };
  }
  if (o.is_test) return { ok: false, status: 409, code: "test_order", error: "Testbestellung – es wird keine Rechnung erzeugt." };
  if (!o.paid_at) return { ok: false, status: 409, code: "not_paid", error: "Die Bestellung ist noch nicht bezahlt – es wird keine Rechnung erzeugt." };
  const current: string | null = o.lexoffice_invoice_id ? String(o.lexoffice_invoice_id) : null;
  if (current && !current.startsWith("pending")) {
    return { ok: false, status: 409, code: "invoice_exists", error: "Für diese Bestellung gibt es bereits eine Rechnung." };
  }
  if (opts.claimToken ? current !== opts.claimToken : !!current && !isStaleInvoiceClaim(current, opts.nowMs)) return IN_PROGRESS;

  const { data: items } = await supabase
    .from("gift_order_items")
    .select("basket_name, variant_label, qty, unit_price_cents, vat_split")
    .eq("order_id", o.id)
    .order("created_at");
  const list = (items ?? []) as GiftInvoiceItem[];
  const request = list.length ? buildGiftInvoiceRequest(o as GiftInvoiceOrder, list) : null;
  if (!request) {
    return { ok: false, status: 409, code: "no_vat_split", error: "Positionen oder Steuer-Aufteilung fehlen – Rechnung bitte manuell klären." };
  }
  const sumCents = list.reduce((s, i) => s + Number(i.unit_price_cents) * Number(i.qty), 0) + Number(o.delivery_fee_cents ?? 0);
  if (!Number.isInteger(sumCents) || sumCents !== Number(o.total_cents)) {
    return { ok: false, status: 409, code: "total_mismatch", error: "Die Summe der Positionen samt Liefergebühr stimmt nicht mit dem Gesamtbetrag der Bestellung überein – es wird keine Rechnung erzeugt. Bitte die Bestellung prüfen." };
  }
  return { ok: true, order: { id: o.id, order_number: o.order_number, customer_email: o.customer_email, total_cents: o.total_cents }, request, currentClaim: current };
}
