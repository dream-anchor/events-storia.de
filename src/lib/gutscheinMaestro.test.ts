// Erkennung von Gutscheinen, die in MAESTRO verwaltet werden. Ausführen: npx tsx --test src/lib/gutscheinMaestro.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { istMaestroGutscheinCode, MAESTRO_GUTSCHEIN_PRAEFIX } from "./gutscheinMaestro";

test("Platzhalter-Code des Shops für MAESTRO-Gutscheine wird erkannt", () => {
  assert.equal(istMaestroGutscheinCode(`MAESTRO-${crypto.randomUUID().slice(0, 12).toUpperCase()}`), true);
  assert.equal(istMaestroGutscheinCode("MAESTRO-ABCDEF123456"), true);
});

test("Schreibweise und Leerraum spielen keine Rolle", () => {
  assert.equal(istMaestroGutscheinCode("maestro-abc123"), true);
  assert.equal(istMaestroGutscheinCode("  MAESTRO-ABC123 "), true);
});

test("Shop-Gutscheine werden nicht erfasst", () => {
  assert.equal(istMaestroGutscheinCode("STORIA-ABCD-1234"), false);
  assert.equal(istMaestroGutscheinCode("PENDING-ABCDEF123456"), false);
  assert.equal(istMaestroGutscheinCode("XMAESTRO-ABC"), false);
  assert.equal(istMaestroGutscheinCode("MAESTRO"), false);
  assert.equal(istMaestroGutscheinCode("MAESTRO_ABC"), false);
});

test("fehlender Code ist kein MAESTRO-Gutschein", () => {
  assert.equal(istMaestroGutscheinCode(null), false);
  assert.equal(istMaestroGutscheinCode(undefined), false);
  assert.equal(istMaestroGutscheinCode(""), false);
});

test("Präfix ist exakt das, was create-voucher-checkout vergibt", () => {
  assert.equal(MAESTRO_GUTSCHEIN_PRAEFIX, "MAESTRO-");
});
