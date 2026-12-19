// Knöpfe des Admins je Bestellung (giftNextActions): abgelaufene Vor-Ort-Bestellung darf "Übergeben + bezahlt", online nie.
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { giftNextActions } from "../../src/components/admin/gift/giftNext.ts";

Deno.test("expired + Vor-Ort: nur Übergeben + bezahlt", () => {
  assertEquals(giftNextActions({ status: "expired", payment_method: "on_site" }), [{ to: "handed_over", label: "Übergeben + bezahlt" }]);
});
Deno.test("expired + online: keine Knöpfe", () => {
  assertEquals(giftNextActions({ status: "expired", payment_method: "online" }), []);
});
Deno.test("übrige Stände unverändert", () => {
  assertEquals(giftNextActions({ status: "reserved", payment_method: "on_site" }).map((a) => a.to), ["ready", "handed_over", "cancelled"]);
  assertEquals(giftNextActions({ status: "paid", payment_method: "online" }).map((a) => a.to), ["ready", "handed_over", "cancelled"]);
  assertEquals(giftNextActions({ status: "ready", payment_method: "on_site" }).map((a) => a.to), ["handed_over", "cancelled"]);
  assertEquals(giftNextActions({ status: "handed_over", payment_method: "on_site" }), []);
  assertEquals(giftNextActions({ status: "cancelled", payment_method: "online" }), []);
});
