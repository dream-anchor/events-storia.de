// Welche Statuswechsel der Admin für eine Geschenkkorb-Bestellung anbietet (reine Funktion, ohne Abhängigkeiten, damit testbar).
// Spiegel von gift_set_status_core (Datenbank): Die Datenbank bleibt die Wahrheit, das hier steuert nur die Knöpfe.
export type GiftNextAction = { to: string; label: string };

const NEXT: Record<string, GiftNextAction[]> = {
  paid: [{ to: "ready", label: "Bereit" }, { to: "handed_over", label: "Übergeben" }, { to: "cancelled", label: "Stornieren" }],
  reserved: [{ to: "ready", label: "Bereit" }, { to: "handed_over", label: "Übergeben + bezahlt" }, { to: "cancelled", label: "Stornieren" }],
  ready: [{ to: "handed_over", label: "Übergeben" }, { to: "cancelled", label: "Stornieren" }],
  pending: [{ to: "cancelled", label: "Stornieren" }],
  awaiting_confirmation: [{ to: "cancelled", label: "Stornieren" }],
};

export function giftNextActions(order: { status: string; payment_method: string }): GiftNextAction[] {
  // Abgelaufene Vor-Ort-Reservierung, die trotzdem abgeholt und bezahlt wurde (Antoine 19.12.2026). Online nie.
  if (order.status === "expired" && order.payment_method === "on_site") return [{ to: "handed_over", label: "Übergeben + bezahlt" }];
  return NEXT[order.status] ?? [];
}
