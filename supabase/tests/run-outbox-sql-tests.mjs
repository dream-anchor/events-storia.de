// Führt supabase/tests/outbox_bereinigung.sql gegen eine In-Memory-Datenbank (PGlite) aus. Keine echte Datenbank nötig.
//   npm i --no-save @electric-sql/pglite && node supabase/tests/run-outbox-sql-tests.mjs
// Ablauf: outbox_stub_schema.sql -> Outbox-Tabelle -> Konflikt-Trigger -> Bereinigungs-Migration (zweimal, Idempotenz) -> Test
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, p), "utf8");
const db = new PGlite();
db.onNotice?.((n) => console.log("  NOTICE:", n.message));

// pg_cron gibt es in PGlite nicht: nur die Extension-Zeile fällt weg, der Job-Teil läuft gegen den Stub in outbox_stub_schema.sql.
const ohneExtension = (sql) => sql.replace("CREATE EXTENSION IF NOT EXISTS pg_cron;", "");
const steps = [
  ["outbox_stub_schema.sql", "outbox_stub_schema.sql"],
  ["20260716214944 (Outbox-Tabelle)", "../migrations/20260716214944_1925c45a-8b80-43b4-9a4e-a3589a34602a.sql"],
  ["20260830165948 (Konflikt-Trigger)", "../migrations/20260830165948_ea481cf7-b442-48c2-a5a9-e09366aa2a5b.sql"],
  ["20261214120000 (Bereinigung)", "../migrations/20261214120000_maestro_outbox_bereinigung.sql", ohneExtension],
  ["20261214120000 (Bereinigung, 2. Anwendung)", "../migrations/20261214120000_maestro_outbox_bereinigung.sql", ohneExtension],
  ["outbox_bereinigung.sql", "outbox_bereinigung.sql"],
];
for (const [label, path, prep = (s) => s] of steps) {
  try {
    await db.exec(prep(read(path)));
    console.log(`ok   ${label}`);
  } catch (e) {
    console.error(`FAIL ${label}: ${e.message}`);
    if (e.detail) console.error("     detail:", e.detail);
    process.exit(1);
  }
}
console.log("alle Outbox-SQL-Tests bestanden");
