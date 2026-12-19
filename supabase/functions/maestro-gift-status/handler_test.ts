// Tests für maestro-gift-status: Signatur, Eingabeprüfung, Abbildung der Datenbank-Antworten auf HTTP-Codes.
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { signBody } from "../_shared/maestroHandoff.ts";
import { handleGiftStatusRequest, type RpcClient } from "./handler.ts";

const SECRET = "test-geheimnis";
const body = (o: Record<string, unknown>) => JSON.stringify(o);

function fake(result: { data?: unknown; error?: { message: string } | null }): RpcClient & { calls: Array<{ fn: string; args: Record<string, unknown> }> } {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  return {
    calls,
    rpc(fn, args) {
      calls.push({ fn, args });
      return Promise.resolve({ data: result.data ?? null, error: result.error ?? null });
    },
  };
}
async function call(raw: string, db: RpcClient, over: { secret?: string | undefined; header?: string | null; method?: string; now?: number } = {}) {
  const header = over.header !== undefined ? over.header : (await signBody(raw, SECRET)).header;
  return handleGiftStatusRequest(over.method ?? "POST", raw, header, { secret: "secret" in over ? over.secret : SECRET, supabase: db, nowSeconds: over.now });
}

Deno.test("ohne Geheimnis: 503, nichts wird gerufen (fail-closed)", async () => {
  const db = fake({});
  const r = await call(body({ orderNumber: "GK-26-00013", status: "handed_over" }), db, { secret: undefined });
  assertEquals(r.status, 503);
  assertEquals(db.calls.length, 0);
});

Deno.test("nur POST", async () => {
  assertEquals((await call("", fake({}), { method: "GET" })).status, 405);
});

Deno.test("fehlende, falsche oder veraltete Signatur: 401, nichts wird gerufen", async () => {
  const db = fake({});
  const raw = body({ orderNumber: "GK-26-00013", status: "handed_over" });
  assertEquals((await call(raw, db, { header: null })).status, 401);
  assertEquals((await call(raw, db, { header: (await signBody(raw, "falsch")).header })).status, 401);
  const { header, timestamp } = await signBody(raw, SECRET);
  assertEquals((await call(raw, db, { header, now: timestamp + 400 })).status, 401);
  assertEquals((await call(raw + " ", db, { header })).status, 401); // Body nach dem Signieren verändert
  assertEquals((await call(raw, db, { header: null })).body, { error: "unauthorized" }); // kein Grund im Körper
  assertEquals(db.calls.length, 0);
});

Deno.test("Eingaben: ungültige Bestellnummer oder Status -> 400; erlaubt sind nur bereit, übergeben, storniert", async () => {
  const db = fake({});
  assertEquals((await call("kein json", db)).status, 400);
  assertEquals((await call(body({ orderNumber: "XX-1", status: "ready" }), db)).body.error, "invalid_order_number");
  assertEquals((await call(body({ orderNumber: "GK-26-00013", status: "paid" }), db)).body.error, "invalid_status");
  assertEquals((await call(body({ orderNumber: "GK-26-00013", status: "expired" }), db)).status, 400);
  assertEquals((await call(body({ orderNumber: "GK-26-00013" }), db)).status, 400);
  assertEquals(db.calls.length, 0);
});

Deno.test("Erfolg: ruft gift_service_set_status mit Nummer und Status, meldet neuen Status und Zahlung zurück", async () => {
  const db = fake({ data: { ok: true, unchanged: false, status: "handed_over", oversold: false, conflict: false, paymentMethod: "on_site", paid: true } });
  const r = await call(body({ orderNumber: "GK-26-00013", status: "handed_over" }), db);
  assertEquals(r.status, 200);
  assertEquals(db.calls, [{ fn: "gift_service_set_status", args: { p_order_number: "GK-26-00013", p_status: "handed_over" } }]);
  assertEquals(r.body, { ok: true, orderNumber: "GK-26-00013", status: "handed_over", unchanged: false, oversold: false, conflict: false, paymentMethod: "on_site", paid: true });
});

Deno.test("Wiederholung (Zielstatus schon erreicht) ist Erfolg mit unchanged", async () => {
  const db = fake({ data: { ok: true, unchanged: true, status: "handed_over", oversold: false, conflict: false, paymentMethod: "on_site", paid: true } });
  const r = await call(body({ orderNumber: "GK-26-00013", status: "handed_over" }), db);
  assertEquals(r.status, 200);
  assertEquals(r.body.unchanged, true);
});

Deno.test("Fehlerabbildung: unbekannt 404, unzulässiger Übergang 409 mit aktuellem Status, Datenbankfehler 500", async () => {
  const raw = body({ orderNumber: "GK-26-00013", status: "cancelled" });
  assertEquals((await call(raw, fake({ data: { ok: false, error: "order_not_found" } }))).status, 404);
  const r409 = await call(raw, fake({ data: { ok: false, error: "invalid_transition", status: "handed_over" } }));
  assertEquals(r409.status, 409);
  assertEquals(r409.body, { error: "invalid_transition", status: "handed_over" });
  const gemeldet: string[] = [];
  const r500 = await handleGiftStatusRequest("POST", raw, (await signBody(raw, SECRET)).header, {
    secret: SECRET, supabase: fake({ error: { message: "boom" } }), onError: (m) => gemeldet.push(m),
  });
  assertEquals(r500.status, 500);
  assertEquals(r500.body, { error: "internal_error" }); // keine internen Details nach außen
  assertEquals(gemeldet.length, 1);
});
