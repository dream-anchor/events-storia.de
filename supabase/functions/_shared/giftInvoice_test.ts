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
const dbOrder = { ...order, payment_method: "online", is_test: false, paid_at: "2026-12-21T12:00:00Z", lexoffice_invoice_id: null };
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
  assertEquals(await code({ ...dbOrder, lexoffice_invoice_id: `pending:${Date.now()}` }), "409:invoice_in_progress"); // frische fremde Sperre
  assertEquals(await code({ ...dbOrder, lexoffice_invoice_id: `pending:${Date.now() - 11 * 60_000}` }), "ok"); // verwaist
  assertEquals(await code(dbOrder, [{ ...dbItems[0], vat_split: null }]), "409:no_vat_split");
  assertEquals(await code(dbOrder, []), "409:no_vat_split");
});

// ── Härtung (Zweitprüfung 21.12.2026): Sperre, Speichern unter eigenem Token, Betragsabgleich ────────────────────────
import {
  blockGiftInvoiceClaim, claimGiftInvoice, ensureGiftInvoice, GIFT_INVOICE_UNSAVED_PREFIX, isInvoiceClaimToken, newInvoiceClaimToken, saveGiftInvoiceId,
} from "./giftInvoice.ts";
import { memDb } from "./giftTestDb.ts";

const mem = (patch: Record<string, unknown> = {}, opts?: Parameters<typeof memDb>[1]) =>
  memDb({ gift_orders: [{ ...dbOrder, ...patch }], gift_order_items: dbItems.map((i) => ({ ...i, order_id: "o1" })) }, opts);

Deno.test("Sperr-Token: neues Format wird erkannt, verwaist nach 10 Minuten, Handklärungs-Sperre nie", () => {
  const now = 1_800_000_000_000;
  const t = newInvoiceClaimToken(now);
  assert(isInvoiceClaimToken(t) && isInvoiceClaimToken("pending:1800000000000"));
  assert(!isInvoiceClaimToken("pending") && !isInvoiceClaimToken("86153448-aaaa") && !isInvoiceClaimToken(`${GIFT_INVOICE_UNSAVED_PREFIX}lex-1`));
  assert(!isStaleInvoiceClaim(t, now + 9 * 60_000));
  assert(isStaleInvoiceClaim(t, now + 11 * 60_000));
  assert(!isStaleInvoiceClaim(`${GIFT_INVOICE_UNSAVED_PREFIX}lex-1`, now + 365 * 86_400_000));
});

Deno.test("Doppelaufruf: nur der erste bekommt die Sperre, der zweite wird abgelehnt (keine zweite Rechnung)", async () => {
  const db = mem();
  // zwei Aufrufe lesen gleichzeitig denselben, noch freien Stand
  const a = await loadGiftInvoiceRequest(db, "o1");
  const b = await loadGiftInvoiceRequest(db, "o1");
  assert(a.ok && b.ok);
  if (!a.ok || !b.ok) return;
  const tokenA = await claimGiftInvoice(db, "o1", a.currentClaim);
  const tokenB = await claimGiftInvoice(db, "o1", b.currentClaim);
  assert(tokenA && isInvoiceClaimToken(tokenA));
  assertEquals(tokenB, null);
  assertEquals(db.tables.gift_orders[0].lexoffice_invoice_id, tokenA);
  // ein dritter Aufruf danach scheitert schon beim Laden an der frischen fremden Sperre
  const c = await loadGiftInvoiceRequest(db, "o1");
  assertEquals(c.ok ? "ok" : c.code, "invoice_in_progress");
  // mit einem falschen Token ebenfalls; mit dem richtigen (von ensureGiftInvoice übergeben) geht es weiter
  const wrong = await loadGiftInvoiceRequest(db, "o1", { claimToken: newInvoiceClaimToken(1) });
  assertEquals(wrong.ok ? "ok" : wrong.code, "invoice_in_progress");
  assertEquals(await claimGiftInvoice(db, "o1", tokenA, newInvoiceClaimToken(1)), null);
  const own = await loadGiftInvoiceRequest(db, "o1", { claimToken: tokenA! });
  assert(own.ok);
  assertEquals(await claimGiftInvoice(db, "o1", tokenA, tokenA!), tokenA);
  // Speichern nur unter dem eigenen Token
  assertEquals(await saveGiftInvoiceId(db, "o1", tokenA!, "lex-1"), { saved: true });
  assertEquals(db.tables.gift_orders[0].lexoffice_invoice_id, "lex-1");
  const after = await loadGiftInvoiceRequest(db, "o1");
  assertEquals(after.ok ? "ok" : after.code, "invoice_exists");
});

Deno.test("Sperre: Token ohne Sperre im Feld wird nicht durchgelassen; verwaiste Sperre wird übernommen", async () => {
  const none = await loadGiftInvoiceRequest(mem(), "o1", { claimToken: newInvoiceClaimToken() });
  assertEquals(none.ok ? "ok" : none.code, "invoice_in_progress");
  const stale = `pending:${Date.now() - 11 * 60_000}`;
  const db = mem({ lexoffice_invoice_id: stale });
  const r = await loadGiftInvoiceRequest(db, "o1");
  assert(r.ok);
  if (!r.ok) return;
  const t = await claimGiftInvoice(db, "o1", r.currentClaim);
  assert(t && t !== stale);
  assertEquals(await claimGiftInvoice(db, "o1", stale), null); // der alte Stand gilt nicht mehr
});

Deno.test("Fehlgeschlagenes Speichern: Sperre bleibt dauerhaft, kein Sweep erzeugt eine zweite Rechnung", async () => {
  // Datenbankfehler genau beim Speichern der fertigen ID
  const db = mem({}, { failUpdate: (_t, p) => (p.lexoffice_invoice_id === "lex-1" ? "connection reset" : null) });
  const token = (await claimGiftInvoice(db, "o1", null))!;
  const r = await saveGiftInvoiceId(db, "o1", token, "lex-1");
  assertEquals(r.saved, false);
  if (r.saved) return;
  assert(r.blocked && r.reason.includes("connection reset"));
  const v = String(db.tables.gift_orders[0].lexoffice_invoice_id);
  assertEquals(v, `${GIFT_INVOICE_UNSAVED_PREFIX}lex-1`);
  assert(!isStaleInvoiceClaim(v, Date.now() + 30 * 86_400_000)); // wird nie als veraltet freigegeben
  const again = await loadGiftInvoiceRequest(db, "o1", { nowMs: Date.now() + 30 * 86_400_000 });
  assertEquals(again.ok ? "ok" : again.code, "invoice_in_progress");
  // Sweep/Webhook: ensureGiftInvoice fasst die Bestellung nicht mehr an
  const before = db.writes.length;
  assertEquals(await ensureGiftInvoice(db, { ...(db.tables.gift_orders[0] as unknown as GiftInvoiceOrder), lexoffice_invoice_id: v, payment_method: "online" }), { outcome: "claimed_elsewhere" });
  assertEquals(db.writes.length, before);
});

Deno.test("Fehlgeschlagenes Speichern (0 Zeilen): eigene Sperre steht nicht mehr im Feld -> nicht gespeichert, nichts überschrieben", async () => {
  const db = mem();
  const token = (await claimGiftInvoice(db, "o1", null))!;
  db.tables.gift_orders[0].lexoffice_invoice_id = "fremd-123"; // jemand anderes hat das Feld inzwischen belegt
  const r = await saveGiftInvoiceId(db, "o1", token, "lex-1");
  assertEquals(r.saved, false);
  if (r.saved) return;
  assertEquals(r.blocked, false);
  assert(r.reason.includes("0 Zeilen"));
  assertEquals(db.tables.gift_orders[0].lexoffice_invoice_id, "fremd-123");
  assertEquals(await blockGiftInvoiceClaim(db, "o1", token, "lex-1"), false);
});

Deno.test("ensureGiftInvoice: gibt die Sperre bei 'save_failed' NICHT frei, bei gewöhnlichem Fehler schon", async () => {
  const realFetch = globalThis.fetch;
  Deno.env.set("SUPABASE_URL", "https://datenbank.test");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-test");
  const o = { ...(dbOrder as unknown as GiftInvoiceOrder), lexoffice_invoice_id: null, payment_method: "online" };
  let sent: { auth: string | null; claim: string | null; body: Record<string, unknown> } | null = null;
  const stub = (status: number, payload: unknown) => {
    globalThis.fetch = ((_u: unknown, init?: RequestInit) => {
      sent = { auth: new Headers(init?.headers).get("authorization"), claim: new Headers(init?.headers).get("x-gift-invoice-claim"), body: JSON.parse(String(init?.body)) };
      return Promise.resolve(new Response(JSON.stringify(payload), { status }));
    }) as typeof fetch;
  };
  try {
    // 1) Rechnung existiert in LexOffice, ID nicht gespeichert
    const db = mem();
    stub(500, { success: false, code: "save_failed", documentId: "lex-9" });
    const r = await ensureGiftInvoice(db, o);
    assertEquals(r.outcome, "failed");
    assertEquals(db.tables.gift_orders[0].lexoffice_invoice_id, `${GIFT_INVOICE_UNSAVED_PREFIX}lex-9`);
    assertEquals(sent!.auth, "Bearer service-test"); // meldet sich mit dem Service-Role-Schlüssel an
    assert(isInvoiceClaimToken(sent!.claim)); // und gibt sein Sperr-Token mit (Kopfzeile, Body bleibt unverändert)
    assertEquals(sent!.body.giftClaimToken, undefined);
    // 2) gewöhnlicher Fehler (nichts in LexOffice entstanden): Sperre wird freigegeben, nächster Sweep darf neu versuchen
    const db2 = mem();
    stub(200, { success: false, error: "Lexoffice API error: 503" });
    assertEquals((await ensureGiftInvoice(db2, o)).outcome, "failed");
    assertEquals(db2.tables.gift_orders[0].lexoffice_invoice_id, null);
    // 3) Erfolg: die ID speichert create-lexoffice-invoice, ensureGiftInvoice gibt nichts frei
    const db3 = mem();
    stub(200, { success: true, documentId: "lex-1" });
    assertEquals((await ensureGiftInvoice(db3, o)).outcome, "created");
    assertEquals(db3.tables.gift_orders[0].lexoffice_invoice_id, sent!.claim);
  } finally {
    globalThis.fetch = realFetch;
  }
});

Deno.test("Betragsabgleich: Summe der Positionen + Liefergebühr muss dem Gesamtbetrag entsprechen (total_mismatch)", async () => {
  const check = async (patch: Record<string, unknown>) => {
    const db = mem(patch);
    const r = await loadGiftInvoiceRequest(db, "o1");
    return { r, writes: db.writes.length };
  };
  const ok = await check({});
  assert(ok.r.ok);
  for (const patch of [{ total_cents: 13900 * 2 + 600 + 1 }, { total_cents: 13900 * 2 }, { delivery_fee_cents: 0 }, { total_cents: 1 }]) {
    const { r, writes } = await check(patch);
    assertEquals(r.ok, false);
    if (r.ok) continue;
    assertEquals([r.status, r.code], [409, "total_mismatch"]);
    assert(r.error.includes("stimmt nicht"));
    assertEquals(writes, 0); // keine Sperre, keine Rechnung
  }
});
