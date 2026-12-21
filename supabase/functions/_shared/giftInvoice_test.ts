import { assert, assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { buildGiftInvoiceRequest, type GiftInvoiceOrder } from "./giftInvoice.ts";

const order: GiftInvoiceOrder = {
  id: "o1", order_number: "GK-26-00001", customer_name: "A", customer_email: "a@x.de", customer_phone: null,
  handover: "delivery", handover_date: "2026-12-01", handover_time: "vormittag", delivery_street: "Str. 1", delivery_zip: "80333",
  delivery_city: "München", distance_km: 2.1, delivery_fee_cents: 600, delivery_vat_rate: 19, total_cents: 13900 * 2 + 600, gift_message: null,
};
const split = [{ rate: 7, share_bp: 6000 }, { rate: 19, share_bp: 4000 }];

Deno.test("Rechnung: eine Position je Steuersatz, Brutto-Summe stimmt", () => {
  const r = buildGiftInvoiceRequest(order, [{ basket_name: "K", variant_label: "W", qty: 2, unit_price_cents: 13900, vat_split: split }])!;
  const items = r.items as { price: number; quantity: number; taxRatePercentage: number }[];
  assertEquals(items.length, 2);
  assertEquals(items.map((i) => i.taxRatePercentage), [7, 19]);
  const sum = items.reduce((s, i) => s + Math.round(i.price * 100) * i.quantity, 0);
  assertEquals(sum, 13900 * 2);
  assertEquals(r.deliveryCost, 6);
  assertEquals(r.deliveryTaxRatePercentage, 19);
  assertEquals(r.orderType, "gift_basket");
});

Deno.test("Rechnung: ohne Steuer-Aufteilung keine Anfrage", () => {
  assertEquals(buildGiftInvoiceRequest(order, [{ basket_name: "K", variant_label: "W", qty: 1, unit_price_cents: 9900, vat_split: null }]), null);
  assert(buildGiftInvoiceRequest(order, [{ basket_name: "K", variant_label: "W", qty: 1, unit_price_cents: 9900, vat_split: [{ rate: 19, share_bp: 10000 }] }]) !== null);
});

Deno.test("Rechnung: Mischbestellung (with_catering) ohne Liefergebühr/Adresse, mit Verweis auf das Catering", () => {
  const mixed: GiftInvoiceOrder = { ...order, handover: "with_catering", catering_order_number: "CAT-BESTELLUNG-21-11-2026-345", handover_time: null, delivery_street: null, delivery_zip: null, delivery_city: null, distance_km: null, delivery_fee_cents: 0, delivery_vat_rate: null, total_cents: 9900 };
  const r = buildGiftInvoiceRequest(mixed, [{ basket_name: "K", variant_label: "W", qty: 1, unit_price_cents: 9900, vat_split: split }])!;
  assertEquals(r.deliveryCost, 0);
  assertEquals(r.deliveryAddress, undefined);
  assertEquals(r.desiredTime, undefined);
  assertEquals(r.grandTotal, 99);
  assert(String(r.notes).includes("CAT-BESTELLUNG-21-11-2026-345"));
});

import { isStaleInvoiceClaim } from "./giftInvoice.ts";
Deno.test("Rechnungs-Anspruch: verwaist erst nach 10 Minuten, echte ID nie", () => {
  const now = 1_800_000_000_000;
  assert(isStaleInvoiceClaim("pending", now));
  assert(!isStaleInvoiceClaim(`pending:${now - 5 * 60_000}`, now));
  assert(isStaleInvoiceClaim(`pending:${now - 11 * 60_000}`, now));
  assert(!isStaleInvoiceClaim("a1b2c3d4-real-document-id", now));
});

// ── loadGiftInvoiceRequest: Beträge nur aus der Datenbank (create-lexoffice-invoice, Zweig gift_basket) ──────────────
import { loadGiftInvoiceRequest } from "./giftInvoice.ts";

function fakeDb(orderRow: Record<string, unknown> | null, itemRows: Record<string, unknown>[]) {
  const calls: string[] = [];
  return {
    calls,
    from(table: string) {
      calls.push(table);
      const q: Record<string, unknown> = {
        select: () => q, eq: () => q,
        maybeSingle: () => Promise.resolve({ data: table === "gift_orders" ? orderRow : null }),
        order: () => Promise.resolve({ data: table === "gift_order_items" ? itemRows : [] }),
      };
      return q;
    },
  };
}
const dbOrder = { ...order, payment_method: "online", is_test: false, paid_at: "2026-12-21T12:00:00Z", lexoffice_invoice_id: "pending:1800000000000" };
const dbItems = [{ basket_name: "K", variant_label: "W", qty: 2, unit_price_cents: 13900, vat_split: split }];

Deno.test("create-lexoffice-invoice (Geschenkkorb): Beträge kommen aus der Datenbank, Body-Beträge werden ignoriert", async () => {
  // Der Aufrufer schickt manipulierte Beträge; die Function reicht nur die orderId weiter, also kann nichts davon ankommen.
  const manipulated = { orderId: "o1", items: [{ id: "x", name: "Geschenkt", quantity: 1, price: 0.01 }], deliveryCost: 0, grandTotal: 0.01, subtotal: 0.01 };
  const r = await loadGiftInvoiceRequest(fakeDb(dbOrder, dbItems), manipulated.orderId);
  assert(r.ok);
  if (!r.ok) return;
  const items = r.request.items as { price: number; quantity: number; name: string }[];
  assertEquals(items.reduce((s, i) => s + Math.round(i.price * 100) * i.quantity, 0), 13900 * 2);
  assert(items.every((i) => i.name !== "Geschenkt"));
  assertEquals(r.request.deliveryCost, 6);
  assertEquals(r.request.grandTotal, (13900 * 2 + 600) / 100);
  assertEquals(r.request.subtotal, 278);
  assertEquals(r.request.orderId, "o1");
  assertEquals(r.request.customerEmail, "a@x.de");
});

Deno.test("create-lexoffice-invoice (Geschenkkorb): vor Ort bezahlt wird abgelehnt, ohne Positionen zu lesen", async () => {
  const db = fakeDb({ ...dbOrder, payment_method: "on_site" }, dbItems);
  const r = await loadGiftInvoiceRequest(db, "o1");
  assertEquals(r.ok, false);
  if (r.ok) return;
  assertEquals(r.status, 409);
  assertEquals(r.code, "not_online");
  assert(r.error.includes("Vor Ort"));
  assertEquals(db.calls, ["gift_orders"]);
});

Deno.test("create-lexoffice-invoice (Geschenkkorb): unbekannt, Test, unbezahlt, vorhandene Rechnung, fehlende Aufteilung", async () => {
  const code = async (o: Record<string, unknown> | null, items: Record<string, unknown>[] = dbItems) => {
    const r = await loadGiftInvoiceRequest(fakeDb(o, items), "o1");
    return r.ok ? "ok" : `${r.status}:${r.code}`;
  };
  assertEquals(await code(null), "404:not_found");
  assertEquals(await code({ ...dbOrder, is_test: true }), "409:test_order");
  assertEquals(await code({ ...dbOrder, paid_at: null }), "409:not_paid");
  assertEquals(await code({ ...dbOrder, lexoffice_invoice_id: "86153448-aaaa" }), "409:invoice_exists");
  assertEquals(await code({ ...dbOrder, lexoffice_invoice_id: null }), "ok");
  assertEquals(await code(dbOrder, [{ ...dbItems[0], vat_split: null }]), "409:no_vat_split");
  assertEquals(await code(dbOrder, []), "409:no_vat_split");
});
