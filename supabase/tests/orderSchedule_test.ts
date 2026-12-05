// deno test supabase/tests/orderSchedule_test.ts — Paritätstest: Checkout-Fassung = Server-Fassung
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { checkOrderSchedule as client, SCHEDULE_MESSAGES } from "../../src/lib/orderSchedule.ts";
import { checkOrderSchedule as server } from "../functions/_shared/orderSchedule.ts";
import { ORDER_MESSAGES } from "../functions/_shared/orderQuote.ts";

Deno.test("Termin-Regeln: Client und Server liefern über viele Fälle (Sommer-/Winterzeit, Wochenende, Pizza) dasselbe", () => {
  const nows = ["2026-03-27T08:00:00Z", "2026-07-01T10:00:00Z", "2026-10-24T20:00:00Z", "2026-12-01T10:30:00Z", "2026-12-04T22:59:30Z", "2026-12-04T23:00:30Z"];
  const dates = ["2026-03-28", "2026-03-29", "2026-07-02", "2026-10-25", "2026-12-01", "2026-12-02", "2026-12-05", "2026-12-06", "2027-12-04", "2028-06-10"];
  const times = ["09:00", "10:00", "11:59", "12:00", "14:30", "15:00", "18:00", "22:30", "23:00"];
  let n = 0;
  for (const now of nows) for (const date of dates) for (const time of times) for (const isPickup of [true, false]) for (const isPizzaOnly of [true, false]) for (const kind of ["catering", "event"] as const) {
    const p = { kind, isPickup, isPizzaOnly, date, time };
    assertEquals(client(p, new Date(now)), server(p, new Date(now)), JSON.stringify([p, now]));
    n++;
  }
  assertEquals(n, 6 * 10 * 9 * 2 * 2 * 2);
});

Deno.test("Meldungen identisch (de/en)", () => {
  for (const [k, v] of Object.entries(SCHEDULE_MESSAGES)) assertEquals(v, ORDER_MESSAGES[k as keyof typeof ORDER_MESSAGES]);
});

Deno.test("Kein Slot vor 11:00, auch sonntags: Lieferung UND Abholung, alle Bestellarten, Client und Server gleich", () => {
  const now = new Date("2026-11-20T10:00:00Z"); // Freitag; die Daten unten liegen Wochen später, die Do-Frist ist also offen
  for (const date of ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"]) { // Fr, Sa, So, Mo
    for (const isPickup of [true, false]) {
      for (const isPizzaOnly of [false, true]) {
        for (const time of ["00:00", "06:00", "09:00", "09:30", "10:00", "10:30", "10:59"]) {
          const p = { kind: "catering" as const, isPickup, isPizzaOnly, date, time };
          assertEquals(client(p, now), "schedule_too_early", JSON.stringify(p));
          assertEquals(server(p, now), "schedule_too_early", JSON.stringify(p));
        }
      }
      // 11:00 ist erlaubt (nicht-Pizza), auch Sa/So
      const ok = { kind: "catering" as const, isPickup, isPizzaOnly: false, date, time: "11:00" };
      assertEquals(client(ok, now), null, JSON.stringify(ok));
      assertEquals(server(ok, now), null, JSON.stringify(ok));
    }
    // Events: ebenfalls keine Zeit vor 11:00; Abendzeiten bleiben frei
    for (const time of ["09:00", "10:30"]) {
      const evt = { kind: "event" as const, isPickup: false, isPizzaOnly: false, date, time };
      assertEquals(client(evt, now), "schedule_too_early");
      assertEquals(server(evt, now), "schedule_too_early");
    }
    const evtOk = { kind: "event" as const, isPickup: false, isPizzaOnly: false, date, time: "17:30" };
    assertEquals(client(evtOk, now), null);
    assertEquals(server(evtOk, now), null);
  }
  // Ungültige Uhrzeit zählt als zu früh (kein Umgehen per Format)
  const bad = { kind: "catering" as const, isPickup: true, isPizzaOnly: false, date: "2026-12-14", time: "9:00x" };
  assertEquals(server(bad, now), "schedule_too_early");
  assertEquals(client(bad, now), "schedule_too_early");
});

Deno.test("Kein Enddatum: Catering und Pizza weit im Voraus ok, nur das Sicherheitslimit (730 Tage) greift", () => {
  const now = new Date("2026-11-22T10:00:00Z");
  for (const isPizzaOnly of [true, false]) {
    for (const [date, want] of [["2026-11-23", null], ["2026-12-22", null], ["2027-11-22", null], ["2028-11-21", null], ["2028-11-22", "schedule_too_far"], ["2028-11-23", "schedule_too_far"], ["2030-01-01", "schedule_too_far"]] as const) {
      // 2028-11-21 = heute + 730 Tage (Schaltjahr 2028), Dienstag; 12:00 liegt im Pizza-Fenster
      const p = { kind: "catering" as const, isPickup: true, isPizzaOnly, date, time: "12:00" };
      assertEquals(client(p, now), want, JSON.stringify(p));
      assertEquals(server(p, now), want, JSON.stringify(p));
    }
  }
  // Pizza in 30 Minuten (zu kurzfristig) und in 365 Tagen (ok)
  const pizza = (date: string, time: string) => ({ kind: "catering" as const, isPickup: false, isPizzaOnly: true, date, time });
  const n30 = new Date("2026-11-23T10:00:00Z"); // Mo 11:00 Berlin
  assertEquals(client(pizza("2026-11-23", "12:00"), new Date("2026-11-23T10:40:00Z")), "schedule_pizza_lead_time"); // 11:40 -> 12:00 in 20 min
  assertEquals(server(pizza("2026-11-23", "12:00"), new Date("2026-11-23T10:40:00Z")), "schedule_pizza_lead_time");
  assertEquals(client(pizza("2026-11-23", "12:00"), n30), null);
  assertEquals(server(pizza("2026-11-23", "12:00"), n30), null);
  assertEquals(client(pizza("2027-11-22", "19:00"), now), null); // Montag in 365 Tagen
  assertEquals(server(pizza("2027-11-22", "19:00"), now), null);
});

Deno.test("Pizza-Abholung: 11:00-22:00 durchgehend; Pizza-Lieferung behält ihre Fenster; Client und Server gleich", () => {
  const now = new Date("2026-11-20T10:00:00Z");
  const date = "2026-12-14"; // Montag, Wochen später
  for (const [time, pickup, delivery] of [
    ["11:00", null, "schedule_pizza_window"], ["15:30", null, "schedule_pizza_window"], ["17:00", null, "schedule_pizza_window"],
    ["12:00", null, null], ["22:00", null, null], ["22:30", "schedule_pizza_window", null], ["10:30", "schedule_too_early", "schedule_too_early"],
  ] as const) {
    for (const [isPickup, expected] of [[true, pickup], [false, delivery]] as const) {
      const p = { kind: "catering" as const, isPickup, isPizzaOnly: true, date, time };
      assertEquals(client(p, now), expected, `client ${isPickup ? "Abholung" : "Lieferung"} ${time}`);
      assertEquals(server(p, now), expected, `server ${isPickup ? "Abholung" : "Lieferung"} ${time}`);
    }
  }
});
