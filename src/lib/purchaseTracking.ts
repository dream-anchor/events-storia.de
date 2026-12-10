/**
 * GA4-Kaufmessung nach Stripe-Rückkehr.
 *
 * Problem: Die Rückkehrseiten (Gutschein-Danke, Geschenkkorb-Danke, Angebot ?payment=success) bekommen von Stripe
 * nur eine Sitzungs-ID bzw. gar nichts zurück, aber keinen Betrag. Darum wird der Betrag VOR der Weiterleitung
 * zu Stripe im sessionStorage des Tabs abgelegt (gleicher Tab, gleiche Herkunft, übersteht die Weiterleitung)
 * und auf der Rückkehrseite einmalig gelesen. Ist nichts abgelegt (anderes Gerät, Speicher geleert),
 * wird KEIN Betrag erfunden.
 *
 * Einmaligkeit: je transaction_id wird nur einmal gesendet (Neuladen der Seite zählt nicht doppelt).
 * Einwilligung: Diese Datei sendet selbst nichts ohne Prüfung; die aufrufenden Seiten rufen sie nur auf,
 * wenn die Statistik-Einwilligung vorliegt (trackEvent wird nicht umgangen).
 */
import { trackEvent, type GtagParamValue } from "@/lib/analytics";

export type PurchaseKind = "gutschein" | "geschenkkorb" | "angebot";

export type PurchaseItem = {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
};

export interface PendingPurchase {
  /** Gesamtbetrag in Euro (brutto, wie an Stripe übergeben bzw. vom Server zurückgemeldet) */
  value: number;
  currency: "EUR";
  items: PurchaseItem[];
  /** Versandkosten in Euro, falls enthalten (nur Geschenkkorb mit Lieferung) */
  shipping?: number;
  /** Bezug, z. B. Anfrage-ID beim Angebot; Zahlungsart beim Angebot */
  refId?: string;
  paymentType?: string;
  savedAt: number;
}

const PENDING_PREFIX = "storia-purchase-pending:";
const SENT_PREFIX = "storia-purchase-sent:";
/** Älter als 4 Stunden: nicht mehr verwenden (Stripe-Sitzungen laufen schneller ab) */
const MAX_AGE_MS = 4 * 60 * 60 * 1000;

export const savePendingPurchase = (kind: PurchaseKind, data: Omit<PendingPurchase, "savedAt" | "currency">) => {
  try {
    const entry: PendingPurchase = { ...data, currency: "EUR", savedAt: Date.now() };
    sessionStorage.setItem(PENDING_PREFIX + kind, JSON.stringify(entry));
  } catch {
    /* Messung darf den Kauf nie blockieren */
  }
};

export const readPendingPurchase = (kind: PurchaseKind): PendingPurchase | null => {
  try {
    const raw = sessionStorage.getItem(PENDING_PREFIX + kind);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingPurchase;
    if (!p || typeof p.value !== "number" || !Number.isFinite(p.value) || p.value <= 0) return null;
    if (typeof p.savedAt !== "number" || Date.now() - p.savedAt > MAX_AGE_MS) return null;
    if (!Array.isArray(p.items) || p.items.length === 0) return null;
    return p;
  } catch {
    return null;
  }
};

export const clearPendingPurchase = (kind: PurchaseKind) => {
  try {
    sessionStorage.removeItem(PENDING_PREFIX + kind);
  } catch {
    /* ignorieren */
  }
};

export const wasPurchaseSent = (transactionId: string): boolean => {
  try {
    return sessionStorage.getItem(SENT_PREFIX + transactionId) === "1";
  } catch {
    return false;
  }
};

/**
 * Sendet `purchase` höchstens einmal je transaction_id. Gibt true zurück, wenn gesendet wurde.
 * Nur aufrufen, wenn die Statistik-Einwilligung vorliegt.
 */
export const trackPurchaseOnce = (
  transactionId: string,
  params: Record<string, GtagParamValue>,
): boolean => {
  if (!transactionId || wasPurchaseSent(transactionId)) return false;
  try {
    sessionStorage.setItem(SENT_PREFIX + transactionId, "1");
  } catch {
    /* ohne Speicher keine Garantie gegen Doppelsendung: dann lieber nicht senden */
    return false;
  }
  trackEvent("purchase", { ...params, transaction_id: transactionId });
  return true;
};
