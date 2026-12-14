// Ratsche für die Outbox-Bereinigung (Migration 20261214120000_maestro_outbox_bereinigung.sql).
// Die Bereinigung entfernt eine feste Feldliste aus payload.voucher. Kommt in MaestroVoucher ein neues Freitext-Feld dazu und
// niemand ergänzt die SQL-Liste, bliebe es für immer in der Outbox. Dieser Test koppelt beides: die Felder, die der Shop wirklich
// in `voucher` schreibt (ausser dem Motiv), müssen GENAU der Liste in der Migration entsprechen.
// Lauf: deno test --allow-env --allow-read supabase/functions/_shared/outboxBereinigung_test.ts
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { gutscheinMetadaten, uebergebeGutscheinKauf } from "./gutscheinMaestro.ts";

Deno.env.set("MAESTRO_HANDOFF_ENABLED", "true");

// deno-lint-ignore no-explicit-any
type Zeile = Record<string, any>;

/** Nur das, was uebergebeGutscheinKauf braucht: vouchers lesen/ändern, Outbox prüfen/einfügen. */
function datenbank(vormerkung: Zeile) {
  const outbox: Zeile[] = [];
  const db = {
    from(t: string) {
      // deno-lint-ignore no-explicit-any
      const q: any = {
        select: () => q,
        eq: () => q,
        update: () => q,
        maybeSingle: () => Promise.resolve({ data: t === "vouchers" ? vormerkung : (outbox[0] ?? null), error: null }),
        insert: (z: Zeile) => (outbox.push(z), Promise.resolve({ error: null })),
        then: (ok: (v: { error: null }) => unknown) => Promise.resolve({ error: null }).then(ok),
      };
      return q;
    },
  };
  return { db, outbox };
}

function felderAusMigration(): string[] {
  const sql = Deno.readTextFileSync(new URL("../../migrations/20261214120000_maestro_outbox_bereinigung.sql", import.meta.url));
  const treffer = /c_felder\s+constant\s+text\[\]\s*:=\s*ARRAY\[([^\]]*)\]/.exec(sql);
  if (!treffer) throw new Error("c_felder in der Migration nicht gefunden");
  return [...treffer[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
}

Deno.test("Bereinigungsliste der Migration == Freitext-Felder von payload.voucher (alles ausser design)", async () => {
  const VOUCHER_ID = "3f2b8c1a-9d4e-4f6a-8b7c-1d2e3f4a5b6c";
  const md = gutscheinMetadaten({
    voucherId: VOUCHER_ID, weg: "maestro", kaeuferEmail: "kauf@example.com", language: "de", design: "festlich", occasion: "Zum 40.",
  });
  const d = datenbank({ amount_cents: 5000, recipient_name: "Paul", purchaser_name: "Karin", message: "Alles Gute!" });
  await uebergebeGutscheinKauf(
    d.db,
    {
      id: "cs_1", livemode: true, payment_status: "paid", payment_intent: "pi_1", amount_total: 5000, currency: "eur",
      customer_details: { name: "Karin Beispiel", email: "kauf@example.com" }, metadata: md.session,
    },
    { id: "evt_1", created: 1_797_000_000 },
  );
  assertEquals(d.outbox.length, 1);
  const felder = Object.keys(d.outbox[0].payload.voucher).filter((k) => k !== "design").sort();
  assertEquals(
    felder,
    felderAusMigration(),
    "MaestroVoucher und scrub_maestro_handoff_outbox() (c_felder) laufen auseinander: neue Freitext-Felder in die Migration-Liste " +
      "bzw. in eine neue Migration übernehmen, sonst bleiben sie dauerhaft in der Outbox",
  );
});
