// Tests für die Shop-Felder des MAESTRO-Handoffs (Einheit M5): Payload je Art, null/leer weggelassen,
// Grenzen (50 Positionen, Längen, Body-Budget), Determinismus, Lesefehler -> Altpayload.
import { assert, assertEquals, assertFalse } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import {
  buildOrderPayload,
  enqueueGiftOnSiteHandoff,
  giftOnSiteDeliveryEventId,
  signBody,
  verifyBodySignature,
  loadShopFields,
  SHOP_BODY_BUDGET_BYTES,
  SHOP_MAX_LINES,
  shopContact,
  shopFieldsFromCatering,
  shopFieldsFromGift,
  shopFieldsFromVoucher,
} from "./maestroHandoff.ts";

const base = {
  deliveryEventId: "order_X_cs_1",
  sourceOrderId: "X",
  orderNumber: "X",
  customerName: "Test",
  customerEmail: "t@example.com",
  amountTotalCents: 10000,
};
const noNulls = (v: unknown): boolean => {
  if (v === null) return false;
  if (Array.isArray(v)) return v.every(noNulls);
  if (typeof v === "object" && v) return Object.values(v).every((x) => x !== null && noNulls(x));
  return true;
};

const cateringRow = {
  items: [
    { id: "a", name: "Pizza Margherita", quantity: 10, price: 12.5 },
    { id: "b", name: "Tiramisu", quantity: 3, price: 4.9, taxRatePercentage: 19 },
  ],
  is_pickup: false, desired_date: "2026-12-20", desired_time: "12:30:00",
  delivery_address: null, delivery_street: "Karlstr. 47a", delivery_zip: "80333", delivery_city: "München",
  delivery_floor: null, has_elevator: null, delivery_cost: 15.5, minimum_order_surcharge: 0,
};
const giftOrder = {
  handover: "delivery", handover_date: "2026-12-23", handover_time: "14:00-16:00",
  delivery_street: "Hauptstr. 1", delivery_zip: "80331", delivery_city: "München", delivery_note: "Klingeln bei Müller",
  delivery_fee_cents: 990, gift_message: "Frohe Weihnachten!", age_confirmed_at: "2026-12-01T10:00:00Z",
};
const giftItems = [{ basket_name: "Korb Klassik", variant_label: "Rotwein", qty: 2, unit_price_cents: 9900 }];

Deno.test("Altpayload ohne shop: keine neuen Felder", () => {
  const p = buildOrderPayload(base);
  assertEquals(Object.keys(p).sort(), ["amountTotalCents", "customerEmail", "customerName", "deliveryEventId", "orderNumber", "sourceOrderId", "sourceSystem"]);
  assertEquals(buildOrderPayload({ ...base, shop: null }), p);
});

Deno.test("Catering: Positionen, Lieferung, Termin, Adresse, Gebühr", () => {
  const p = buildOrderPayload({ ...base, shop: shopFieldsFromCatering(cateringRow, null, "paid") });
  assertEquals(p.orderKind, "catering");
  assertEquals(p.lines, [
    { name: "Pizza Margherita", qty: 10, unitCents: 1250, vatRate: 7 },
    { name: "Tiramisu", qty: 3, unitCents: 490, vatRate: 19 },
  ]);
  assertEquals(p.handover, "delivery");
  assertEquals(p.handoverDate, "2026-12-20");
  assertEquals(p.handoverTime, "12:30");
  assertEquals(p.deliveryAddress, { city: "München", street: "Karlstr. 47a", zip: "80333" });
  assertEquals(p.deliveryFeeCents, 1550);
  assertEquals(p.paymentStatus, "paid");
  assertFalse("giftMessage" in p);
  assertFalse("ageConfirmed" in p);
  assert(noNulls(p));
});

Deno.test("Catering Abholung: keine Adresse/Gebühr; Aufschlag als Position", () => {
  const p = buildOrderPayload({ ...base, shop: shopFieldsFromCatering({ ...cateringRow, is_pickup: true, minimum_order_surcharge: 7.5 }, null, "unpaid") });
  assertEquals(p.handover, "pickup");
  assertFalse("deliveryAddress" in p);
  assertFalse("deliveryFeeCents" in p);
  assertEquals(p.lines?.at(-1), { name: "Mindestbestellwert-Aufschlag", qty: 1, unitCents: 750, vatRate: 7 });
  assertEquals(p.paymentStatus, "unpaid");
});

Deno.test("Catering: Freitext-Adresse als String, wenn keine Einzelfelder", () => {
  const p = buildOrderPayload({ ...base, shop: shopFieldsFromCatering({ ...cateringRow, delivery_street: null, delivery_zip: null, delivery_city: null, delivery_address: "Irgendwo 5, 80000 Ort" }, null, "paid") });
  assertEquals(p.deliveryAddress, "Irgendwo 5, 80000 Ort");
});

Deno.test("Gutschein: eine Position, kein Code, keine Übergabe", () => {
  const p = buildOrderPayload({ ...base, shop: shopFieldsFromVoucher({ amount_cents: 5000, message: "Alles Gute", code: "GEHEIM" }, "paid") });
  assertEquals(p.orderKind, "voucher");
  assertEquals(p.lines, [{ name: "Gutschein 50,00 EUR", qty: 1, unitCents: 5000 }]);
  assertFalse("giftMessage" in p); // Datenschutz
  assertFalse("handover" in p);
  assertFalse(JSON.stringify(p).includes("GEHEIM"));
});

Deno.test("Reine Korb-Bestellung: Lieferung, Grußkarte, Altersbestätigung", () => {
  const p = buildOrderPayload({ ...base, shop: shopFieldsFromGift(giftOrder, giftItems, "paid") });
  assertEquals(p.orderKind, "gift_basket");
  assertEquals(p.lines, [{ name: "Korb Klassik", variant: "Geschenkkorb – Rotwein", qty: 2, unitCents: 9900 }]);
  assertEquals(p.handover, "delivery");
  assertEquals(p.handoverDate, "2026-12-23");
  assertEquals(p.handoverTime, "14:00"); // Lieferfenster -> erste Uhrzeit
  assertEquals(p.deliveryAddress, { city: "München", note: "Klingeln bei Müller", street: "Hauptstr. 1", zip: "80331" });
  assertEquals(p.deliveryFeeCents, 990);
  assertEquals(p.giftMessage, "Frohe Weihnachten!");
  assertEquals(p.ageConfirmed, true);
  assert(noNulls(p));
});

Deno.test("Korb Abholung: keine Adresse/Gebühr; unbekannte Zeit und null-Werte fehlen", () => {
  const p = buildOrderPayload({
    ...base,
    shop: shopFieldsFromGift({ ...giftOrder, handover: "pickup", handover_time: "nachmittags", gift_message: null, age_confirmed_at: null }, giftItems, "paid"),
  });
  assertEquals(p.handover, "pickup");
  for (const k of ["deliveryAddress", "deliveryFeeCents", "handoverTime", "giftMessage"]) assertFalse(k in p, k);
  assertEquals(p.ageConfirmed, false);
  assert(noNulls(p));
});

Deno.test("Mischbestellung: orderKind catering, Korb als Zeilen mit variant 'Geschenkkorb …', Gebühr summiert", () => {
  const p = buildOrderPayload({ ...base, shop: shopFieldsFromCatering(cateringRow, { order: giftOrder, items: giftItems }, "paid") });
  assertEquals(p.orderKind, "catering");
  assertEquals(p.lines?.length, 3);
  assertEquals(p.lines?.[2], { name: "Korb Klassik", variant: "Geschenkkorb – Rotwein", qty: 2, unitCents: 9900 });
  assertEquals(p.handoverDate, "2026-12-20"); // Termin des Catering
  assertEquals(p.deliveryFeeCents, 1550 + 990);
  assertEquals(p.giftMessage, "Frohe Weihnachten!");
  assertEquals(p.ageConfirmed, true);
});

Deno.test("Grenzen: max. 50 Positionen, Längen, ungültige Werte entfallen", () => {
  const many = Array.from({ length: 70 }, (_, i) => ({ id: String(i), name: `P${i}`, quantity: 1, price: 1 }));
  const p = buildOrderPayload({ ...base, shop: shopFieldsFromCatering({ ...cateringRow, items: many }, null, "paid") });
  assertEquals(p.lines?.length, SHOP_MAX_LINES);
  assertEquals(p.lines?.[0].name, "P0");
  // Sammelzeile hält die Summe: 21 verworfene Positionen à 1 EUR
  assertEquals(p.lines?.at(-1), { name: "weitere Positionen (21)", qty: 1, unitCents: 2100 });
  assertEquals(p.lines!.reduce((a, l) => a + l.qty * l.unitCents, 0), 7000);

  const long = buildOrderPayload({
    ...base,
    shop: {
      lines: [{ name: "n".repeat(500), variant: "v".repeat(500), qty: 1, unitCents: 1 }],
      giftMessage: "g".repeat(900), paymentStatus: "s".repeat(90),
      handoverDate: "2026-02-30", handoverTime: "25:00",
    },
  });
  assert(long.lines![0].name.length <= 200 && long.lines![0].variant!.length <= 200);
  assertEquals(long.giftMessage?.length, 500);
  assertEquals(long.paymentStatus?.length, 40);
  assertFalse("handoverDate" in long);
  assertFalse("handoverTime" in long);

  const bad = buildOrderPayload({
    ...base,
    shop: { lines: [{ name: "", qty: 1, unitCents: 1 }, { name: "x", qty: 0, unitCents: 1 }, { name: "y", qty: 1, unitCents: -5 }, { name: "z", qty: 1, unitCents: NaN }] },
  });
  assertFalse("lines" in bad);
});

Deno.test("Body-Budget: 50 lange Positionen bleiben unter 20 KB", () => {
  const items = Array.from({ length: 50 }, (_, i) => ({ id: String(i), name: `${i}-${"ä".repeat(300)}`, quantity: 1, price: 1 }));
  const p = buildOrderPayload({ ...base, message: "m".repeat(4000), shop: shopFieldsFromCatering({ ...cateringRow, items }, { order: giftOrder, items: giftItems }, "paid") });
  const bytes = new TextEncoder().encode(JSON.stringify(p)).byteLength;
  assert(bytes < 20_000, `Body ${bytes} B`);
  assert(p.lines!.length >= 1);
  assert(SHOP_BODY_BUDGET_BYTES < 20_000);
});

Deno.test("Determinismus: gleiche Eingabe -> gleicher Payload, unabhängig von Schlüsselreihenfolge der Adresse", () => {
  const a = buildOrderPayload({ ...base, shop: shopFieldsFromGift(giftOrder, giftItems, "paid") });
  const b = buildOrderPayload({ ...base, shop: shopFieldsFromGift({ ...giftOrder }, [...giftItems], "paid") });
  assertEquals(JSON.stringify(a), JSON.stringify(b));
  const c = buildOrderPayload({ ...base, shop: shopFieldsFromGift(Object.fromEntries(Object.entries(giftOrder).reverse()), giftItems, "paid") });
  assertEquals(JSON.stringify(a), JSON.stringify(c));
});

// ── loadShopFields mit Fake-Supabase ──
// deno-lint-ignore no-explicit-any
function fake(tables: Record<string, { data?: any; error?: { message: string } }>, calls: string[] = []): any {
  return {
    from(t: string) {
      calls.push(t);
      const res = tables[t] ?? { data: null };
      // deno-lint-ignore no-explicit-any
      const q: any = { select: () => q, eq: () => q, order: () => q, maybeSingle: () => Promise.resolve({ data: res.data ?? null, error: res.error ?? null }), then: (f: (v: unknown) => unknown) => Promise.resolve({ data: res.data ?? null, error: res.error ?? null }).then(f) };
      return q;
    },
  };
}

Deno.test("loadShopFields: je order_type die richtige Tabelle", async () => {
  const c1: string[] = [];
  const r1 = await loadShopFields(fake({ catering_orders: { data: cateringRow } }, c1), { order_type: "catering", order_number: "CAT-1" }, "paid");
  assert(r1.ok && r1.fields?.orderKind === "catering");
  assertEquals(c1, ["catering_orders"]);

  const c2: string[] = [];
  const r2 = await loadShopFields(fake({ gift_orders: { data: giftOrder }, gift_order_items: { data: giftItems } }, c2), { order_type: "gift_basket", gift_order_id: "g1" }, "paid");
  assert(r2.ok && r2.fields?.orderKind === "gift_basket" && r2.fields.lines?.length === 1);
  assertEquals(c2, ["gift_orders", "gift_order_items"]);

  const c3: string[] = [];
  const r3 = await loadShopFields(fake({ vouchers: { data: { amount_cents: 2500, message: null } } }, c3), { order_type: "voucher", voucher_id: "v1" }, "paid");
  assert(r3.ok && r3.fields?.orderKind === "voucher");
  assertEquals(c3, ["vouchers"]);

  const c4: string[] = [];
  const r4 = await loadShopFields(fake({}, c4), { order_type: "event", order_number: "E1" }, "paid");
  assertEquals(r4, { ok: true, fields: null });
  assertEquals(c4, []);
});

Deno.test("loadShopFields: Mischbestellung liest zusätzlich gift_orders", async () => {
  const r = await loadShopFields(
    fake({ catering_orders: { data: cateringRow }, gift_orders: { data: giftOrder }, gift_order_items: { data: giftItems } }),
    { order_type: "catering", order_number: "CAT-1", gift_order_id: "g1" }, "paid",
  );
  assert(r.ok && r.fields?.lines?.length === 3);
});

Deno.test("loadShopFields: Lesefehler -> ok:false (Aufrufer sendet Altpayload), wirft nie", async () => {
  const r = await loadShopFields(fake({ catering_orders: { error: { message: "boom" } } }), { order_type: "catering", order_number: "CAT-1" }, "paid");
  assertEquals(r.ok, false);
  const r2 = await loadShopFields(
    fake({ catering_orders: { data: cateringRow }, gift_orders: { data: null } }),
    { order_type: "catering", order_number: "CAT-1", gift_order_id: "g1" }, "paid",
  );
  assertEquals(r2.ok, false);
  const thrower = { from() { throw new Error("netz"); } };
  assertEquals((await loadShopFields(thrower, { order_type: "voucher", voucher_id: "v" }, "paid")).ok, false);
  // Fehlender Datensatz -> Altpayload, kein Fehler
  assertEquals(await loadShopFields(fake({}), { order_type: "catering", order_number: "X" }, "paid"), { ok: true, fields: null });
});

Deno.test("Zahlstatus kommt aus der Session, nicht aus der DB", async () => {
  const r = await loadShopFields(fake({ vouchers: { data: { amount_cents: 100 } } }), { order_type: "voucher", voucher_id: "v" }, "unpaid");
  assert(r.ok && r.fields?.paymentStatus === "unpaid");
});

const u16 = (s: string) => s.length; // JS-Länge = UTF-16-Einheiten wie Zod .max()

Deno.test("UTF-16-Grenze: Emoji an der Grenze überschreitet Zod-Limits nie", () => {
  const emoji = "😀"; // 2 UTF-16-Einheiten
  const p = buildOrderPayload({
    ...base,
    shop: {
      giftMessage: "a".repeat(499) + emoji + "b", // Emoji beginnt an Einheit 499
      deliveryAddress: { street: "x".repeat(499) + emoji },
      lines: [{ name: "n".repeat(119) + emoji + "z", variant: "v".repeat(99) + emoji, qty: 1, unitCents: 1 }],
      paymentStatus: "p".repeat(39) + emoji,
    },
  });
  assert(u16(p.giftMessage!) <= 500);
  assertEquals(p.giftMessage, "a".repeat(499)); // halbes Emoji entfällt, kein loses Surrogat
  assert(u16((p.deliveryAddress as Record<string, string>).street) <= 500);
  assert(u16(p.lines![0].name) <= 200 && u16(p.lines![0].variant!) <= 200);
  assert(u16(p.paymentStatus!) <= 40);
  const big = buildOrderPayload({ ...base, shop: { giftMessage: emoji.repeat(400) } });
  assertEquals(u16(big.giftMessage!), 500); // 250 ganze Emojis
  assert(!/[\ud800-\udbff]$/.test(big.giftMessage!));
});

Deno.test("Jahr vor 2000 -> handoverDate entfällt", () => {
  assertFalse("handoverDate" in buildOrderPayload({ ...base, shop: { handoverDate: "1999-12-31" } }));
  assertEquals(buildOrderPayload({ ...base, shop: { handoverDate: "2000-01-01" } }).handoverDate, "2000-01-01");
});

Deno.test("Budget-Kürzung: Sammelzeile erhält die Summe", () => {
  const items = Array.from({ length: 50 }, (_, i) => ({ id: String(i), name: `${i}-${"ä".repeat(300)}`, quantity: 1, price: 2 }));
  const p = buildOrderPayload({ ...base, message: "m".repeat(4000), shop: shopFieldsFromCatering({ ...cateringRow, items }, null, "paid") });
  assertEquals(p.lines!.reduce((a, l) => a + l.qty * l.unitCents, 0), 10000);
  assert(p.lines!.at(-1)!.name.startsWith("weitere Positionen"));
});

// ── Geschenkkorb "Zahlung vor Ort": Übergabe nach Bestätigung ──
const onSiteOrder = {
  order_number: "GK-26-00013", status: "reserved", payment_method: "on_site",
  customer_name: "Max Muster", customer_email: "max@example.com", customer_phone: "+49 170 1234567",
  total_cents: 19800, handover: "pickup", handover_date: "2026-12-23", handover_time: "14:00-16:00",
  gift_message: null, age_confirmed_at: "2026-12-19T10:00:00Z",
};

// deno-lint-ignore no-explicit-any
type Ins = any[];
// Fake mit Outbox: merkt sich Inserts, kennt vorhandene Einträge
// deno-lint-ignore no-explicit-any
function fakeOutbox(order: any, inserted: Ins, existing: boolean, insertError?: string): any {
  return {
    from(t: string) {
      // deno-lint-ignore no-explicit-any
      const q: any = {
        select: () => q, eq: () => q, order: () => q,
        maybeSingle: () => Promise.resolve({
          data: t === "gift_orders" ? order : t === "maestro_handoff_outbox" ? (existing ? { id: "o1" } : null) : null, error: null,
        }),
        insert: (row: unknown) => { inserted.push(row); return Promise.resolve({ error: insertError ? { message: insertError } : null }); },
        then: (f: (v: unknown) => unknown) => Promise.resolve({ data: t === "gift_order_items" ? giftItems : null, error: null }).then(f),
      };
      return q;
    },
  };
}

async function mitFlag<T>(wert: string | undefined, f: () => Promise<T>): Promise<T> {
  const alt = Deno.env.get("MAESTRO_HANDOFF_ENABLED");
  if (wert === undefined) Deno.env.delete("MAESTRO_HANDOFF_ENABLED"); else Deno.env.set("MAESTRO_HANDOFF_ENABLED", wert);
  try { return await f(); } finally { if (alt === undefined) Deno.env.delete("MAESTRO_HANDOFF_ENABLED"); else Deno.env.set("MAESTRO_HANDOFF_ENABLED", alt); }
}

Deno.test("Vor-Ort-Übergabe: Payload mit Positionen, Abholung, Kunde, Betrag, Zahlstatus offen, ohne Transaktion", async () => {
  const ins: Ins = [];
  const r = await mitFlag("true", () => enqueueGiftOnSiteHandoff(fakeOutbox(onSiteOrder, ins, false), "g1"));
  assertEquals(r, { ok: true, status: "inserted" });
  assertEquals(ins.length, 1);
  assertEquals(ins[0].delivery_event_id, giftOnSiteDeliveryEventId("GK-26-00013"));
  assertEquals(ins[0].delivery_event_id, "order_GK-26-00013_onsite");
  assertEquals(ins[0].status, "pending");
  const p = ins[0].payload;
  assertEquals(p.sourceSystem, "events-storia-v1");
  assertEquals(p.sourceOrderId, "GK-26-00013");
  assertEquals(p.orderNumber, "GK-26-00013");
  assertEquals(p.orderKind, "gift_basket");
  assertEquals(p.handover, "pickup");
  assertEquals(p.handoverDate, "2026-12-23");
  assertEquals(p.handoverTime, "14:00");
  assertEquals(p.paymentStatus, "unpaid");
  assertEquals(p.amountTotalCents, 19800);
  assertEquals(p.customerName, "Max Muster");
  assertEquals(p.customerEmail, "max@example.com");
  assertEquals(p.phone, "+49 170 1234567");
  assertEquals(p.lines, [{ name: "Korb Klassik", variant: "Geschenkkorb – Rotwein", qty: 2, unitCents: 9900 }]);
  assertFalse("transaction" in p);
  assertFalse("deliveryAddress" in p);
  assert(noNulls(p));
  assertEquals(ins[0].raw_body.includes('"paymentStatus":"unpaid"'), true);
});

Deno.test("Vor-Ort-Übergabe: idempotent, vorhandener Outbox-Eintrag -> kein zweiter Insert", async () => {
  const ins: Ins = [];
  const r = await mitFlag("true", () => enqueueGiftOnSiteHandoff(fakeOutbox(onSiteOrder, ins, true), "g1"));
  assertEquals(r, { ok: true, status: "duplicate" });
  assertEquals(ins.length, 0);
});

Deno.test("Vor-Ort-Übergabe: Flag aus -> nichts; nicht reserviert / online -> übersprungen", async () => {
  const ins: Ins = [];
  assertEquals(await mitFlag(undefined, () => enqueueGiftOnSiteHandoff(fakeOutbox(onSiteOrder, ins, false), "g1")), { ok: true, status: "disabled" });
  assertEquals(await mitFlag("TRUE", () => enqueueGiftOnSiteHandoff(fakeOutbox(onSiteOrder, ins, false), "g1")), { ok: true, status: "disabled" });
  const expired = await mitFlag("true", () => enqueueGiftOnSiteHandoff(fakeOutbox({ ...onSiteOrder, status: "expired" }, ins, false), "g1"));
  assertEquals(expired.ok && expired.status, "skipped");
  const online = await mitFlag("true", () => enqueueGiftOnSiteHandoff(fakeOutbox({ ...onSiteOrder, payment_method: "online" }, ins, false), "g1"));
  assertEquals(online.ok && online.status, "skipped");
  const missing = await mitFlag("true", () => enqueueGiftOnSiteHandoff(fakeOutbox(null, ins, false), "g1"));
  assertEquals(missing.ok && missing.status, "skipped");
  assertEquals(ins.length, 0);
});

Deno.test("Vor-Ort-Übergabe: DB-Fehler -> ok:false, wirft nie", async () => {
  const ins: Ins = [];
  const r = await mitFlag("true", () => enqueueGiftOnSiteHandoff(fakeOutbox(onSiteOrder, ins, false, "boom"), "g1"));
  assertEquals(r.ok, false);
  const thrower = { from() { throw new Error("netz"); } };
  const r2 = await mitFlag("true", () => enqueueGiftOnSiteHandoff(thrower, "g1"));
  assertEquals(r2.ok, false);
});

Deno.test("Vor-Ort-Übergabe: Testbestellung (is_test) wird übersprungen, nichts in der Outbox", async () => {
  const ins: Ins = [];
  const r = await mitFlag("true", () => enqueueGiftOnSiteHandoff(fakeOutbox({ ...onSiteOrder, is_test: true }, ins, false), "g1"));
  assertEquals(r, { ok: true, status: "skipped", reason: "test_order" });
  assertEquals(ins.length, 0);
  // is_test=false bleibt unverändert
  const r2 = await mitFlag("true", () => enqueueGiftOnSiteHandoff(fakeOutbox({ ...onSiteOrder, is_test: false }, ins, false), "g1"));
  assertEquals(r2, { ok: true, status: "inserted" });
});

// ── Signatur in Gegenrichtung (MAESTRO -> Shop), gleiches Verfahren wie signBody ──
Deno.test("verifyBodySignature: gültige Signatur von signBody wird akzeptiert", async () => {
  const body = JSON.stringify({ orderNumber: "GK-26-00013", status: "handed_over" });
  const { header } = await signBody(body, "geheim");
  assertEquals(await verifyBodySignature(body, header, "geheim"), { ok: true });
});

Deno.test("verifyBodySignature: falsches Geheimnis, veränderter Body, fehlender oder kaputter Header werden abgelehnt", async () => {
  const body = '{"a":1}';
  const { header } = await signBody(body, "geheim");
  assertEquals(await verifyBodySignature(body, header, "anderes"), { ok: false, reason: "bad_signature" });
  assertEquals(await verifyBodySignature('{"a":2}', header, "geheim"), { ok: false, reason: "bad_signature" });
  assertEquals(await verifyBodySignature(body, null, "geheim"), { ok: false, reason: "missing_header" });
  assertEquals(await verifyBodySignature(body, "t=abc,v1=zz", "geheim"), { ok: false, reason: "malformed_header" });
});

Deno.test("verifyBodySignature: Zeitstempel: 300 s Vergangenheit, nur 60 s Zukunft", async () => {
  const body = "{}";
  const { header, timestamp } = await signBody(body, "geheim");
  assertEquals(await verifyBodySignature(body, header, "geheim", timestamp + 299), { ok: true });
  assertEquals(await verifyBodySignature(body, header, "geheim", timestamp + 301), { ok: false, reason: "stale_timestamp" });
  assertEquals(await verifyBodySignature(body, header, "geheim", timestamp - 60), { ok: true });
  assertEquals(await verifyBodySignature(body, header, "geheim", timestamp - 61), { ok: false, reason: "stale_timestamp" });
});

// ── Angaben des Gastes zu genau dieser Bestellung (Lieferschein in MAESTRO) ──
const gast = { customer_name: "Erika Beispiel", customer_phone: "+49 89 1234567", notes: "Bitte am Hintereingang klingeln" };

Deno.test("loadShopFields: Catering liefert Name, Telefon und Nachricht der Bestellung, nie interne Notizen", async () => {
  const r = await loadShopFields(
    fake({ catering_orders: { data: { ...cateringRow, ...gast, internal_notes: "INTERN" } } }),
    { order_type: "catering", order_number: "CAT-1" }, "paid",
  );
  assert(r.ok);
  assertEquals(r.contact, { name: "Erika Beispiel", phone: "+49 89 1234567", message: "Bitte am Hintereingang klingeln" });
  assertFalse(JSON.stringify(r).includes("INTERN"));
});

Deno.test("loadShopFields: Geschenkkorb liefert Name und Telefon, keine Nachricht (Grußtext bleibt eigenes Feld)", async () => {
  const r = await loadShopFields(
    fake({
      gift_orders: { data: { ...giftOrder, ...gast, gift_message: "Alles Gute", internal_note: "INTERN" } },
      gift_order_items: { data: giftItems },
    }),
    { order_type: "gift_basket", gift_order_id: "g1" }, "paid",
  );
  assert(r.ok);
  assertEquals(r.contact, { name: "Erika Beispiel", phone: "+49 89 1234567" });
});

Deno.test("loadShopFields: liest die Spalten der Angaben, nie internal_notes/internal_note", async () => {
  const selects: Record<string, string> = {};
  const spy = {
    from(t: string) {
      // deno-lint-ignore no-explicit-any
      const q: any = {
        select: (c: string) => (selects[t] = c, q), eq: () => q, order: () => q,
        maybeSingle: () => Promise.resolve({ data: t === "catering_orders" ? cateringRow : giftOrder, error: null }),
        then: (f: (v: unknown) => unknown) => Promise.resolve({ data: giftItems, error: null }).then(f),
      };
      return q;
    },
  };
  await loadShopFields(spy, { order_type: "catering", order_number: "CAT-1", gift_order_id: "g1" }, "paid");
  for (const t of ["catering_orders", "gift_orders"]) {
    assert(selects[t].includes("customer_name") && selects[t].includes("customer_phone"));
    assertFalse(selects[t].includes("internal_note"));
  }
  assert(/(^|, )notes(,|$)/.test(selects.catering_orders));
});

Deno.test("shopContact: leere Werte fehlen (Stripe-Rückfall), zu lange werden auf die MAESTRO-Grenzen gekürzt", () => {
  assertEquals(shopContact({ customer_name: "  ", customer_phone: null }, ""), {});
  const c = shopContact({ customer_name: "n".repeat(300), customer_phone: "1".repeat(80) }, `${"a".repeat(1999)}\u{1F355}${"b".repeat(100)}`);
  assertEquals(c.name?.length, 200);
  assertEquals(c.phone?.length, 60);
  assertEquals(c.message, "a".repeat(1999)); // angeschnittenes Emoji entfällt ganz
});

Deno.test("Payload mit langer Nachricht und 50 Positionen bleibt unter dem Body-Limit", () => {
  const contact = shopContact(gast, "ü\n".repeat(2000));
  const lines = Array.from({ length: 50 }, (_, i) => ({ id: String(i), name: `${i}-${"ä".repeat(300)}`, quantity: 1, price: 2 }));
  const p = buildOrderPayload({
    ...base, phone: contact.phone, message: contact.message,
    shop: shopFieldsFromCatering({ ...cateringRow, items: lines }, null, "paid"),
  });
  assert(new TextEncoder().encode(JSON.stringify(p)).byteLength < 20_000);
  assertEquals(p.message, contact.message);
});

Deno.test("Vor-Ort-Übergabe: zu langer Name und zu lange Telefonnummer werden gekürzt", async () => {
  const ins: Ins = [];
  const lang = { ...onSiteOrder, customer_name: "n".repeat(300), customer_phone: "1".repeat(80) };
  await mitFlag("true", () => enqueueGiftOnSiteHandoff(fakeOutbox(lang, ins, false), "g1"));
  assertEquals(ins[0].payload.customerName.length, 200);
  assertEquals(ins[0].payload.phone.length, 60);
});
