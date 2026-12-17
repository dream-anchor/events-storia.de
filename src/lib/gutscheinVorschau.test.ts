// Betrag, Anlass und Datum der Gutschein-Vorschau. Ausführen: npx tsx --test src/lib/gutscheinVorschau.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  anlassFuerServer,
  betragAlsText,
  betragAusUrlCents,
  ausgestelltAmText,
  formatEuro,
  gedruckterAnlass,
  GRENZEN,
  gueltigBisText,
  parseBetragCents,
  STANDARD_ANLASS,
  vorschauBetragCents,
  wahlNachMotivwechsel,
} from "./gutscheinVorschau";

test("Betrag: Komma und Punkt, ein bis zwei Nachkommastellen, Grenzen 10 und 500 Euro", () => {
  assert.equal(parseBetragCents("75"), 7500);
  assert.equal(parseBetragCents("12,5"), 1250);
  assert.equal(parseBetragCents("12.50"), 1250);
  assert.equal(parseBetragCents(" 10 "), 1000);
  assert.equal(parseBetragCents("500"), 50000);
  assert.equal(parseBetragCents("75 €"), 7500);
});

test("Betrag: alles, was der Server ablehnen würde, ist ungültig", () => {
  for (const schlecht of ["", " ", "abc", "9,99", "9", "500,01", "501", "1000", "12,345", "-20", "1e2", "0x20", "12,5,5"]) {
    assert.equal(parseBetragCents(schlecht), null, `"${schlecht}" muss abgelehnt werden`);
  }
});

test("Vorschau-Betrag: gültig wie eingegeben, außerhalb auf die Grenze, unlesbar = letzter gültiger", () => {
  assert.equal(vorschauBetragCents("60", 7500), 6000);
  assert.equal(vorschauBetragCents("5", 7500), 1000);
  assert.equal(vorschauBetragCents("9999", 7500), 50000);
  assert.equal(vorschauBetragCents("", 7500), 7500);
  assert.equal(vorschauBetragCents("abc", 4200), 4200);
});

test("Euro-Anzeige mit Komma und geschütztem Leerzeichen", () => {
  assert.equal(formatEuro(7500), "75,00 €");
  assert.equal(formatEuro(1250), "12,50 €");
});

test("Anlass: Vorgabe je Motiv, nie Frohe Weihnachten als Standard", () => {
  assert.equal(STANDARD_ANLASS.festlich, "Mit den besten Wünschen");
  assert.equal(STANDARD_ANLASS.schlicht, "Mit Dank und Freude");
  assert.equal(STANDARD_ANLASS.geburtstag, "Alles Gute zum Geburtstag");
  assert.equal(gedruckterAnlass("festlich", "standard", ""), "Mit den besten Wünschen");
  assert.equal(gedruckterAnlass("schlicht", "weihnachten", ""), "Frohe Weihnachten");
  assert.equal(gedruckterAnlass("festlich", "eigen", "  Zum Examen "), "Zum Examen");
  assert.equal(gedruckterAnlass("festlich", "eigen", "   "), "Mit den besten Wünschen");
});

test("occasion zum Server: null, solange die Vorgabe des Motivs gilt", () => {
  assert.equal(anlassFuerServer("festlich", "standard", ""), null);
  assert.equal(anlassFuerServer("geburtstag", "geburtstag", ""), null);
  assert.equal(anlassFuerServer("festlich", "eigen", ""), null);
  assert.equal(anlassFuerServer("festlich", "hochzeit", ""), "Herzlichen Glückwunsch zur Hochzeit");
  assert.equal(anlassFuerServer("schlicht", "eigen", "Zum bestandenen Examen"), "Zum bestandenen Examen");
  assert.equal(anlassFuerServer("schlicht", "eigen", "x".repeat(60))?.length, GRENZEN.anlass);
});

test("Datum: Berliner Kalendertag", () => {
  assert.equal(ausgestelltAmText(new Date("2026-12-14T12:00:00Z")), "14.12.2026");
  // 23:30 UTC am Silvester ist in Berlin schon der 1. Januar
  assert.equal(ausgestelltAmText(new Date("2026-12-31T23:30:00Z")), "01.01.2027");
});

test("Gültig bis: 31.12. des dritten Jahres nach der Ausstellung, wie auf dem gedruckten Gutschein", () => {
  assert.equal(gueltigBisText(new Date("2026-12-13T10:00:00Z")), "31.12.2029");
  assert.equal(gueltigBisText(new Date("2027-01-01T00:00:00Z")), "31.12.2030");
  assert.equal(gueltigBisText(new Date("2026-12-31T23:59:59Z")), "31.12.2029");
});

test("Motivwechsel: eigener Anlass bleibt, sonst folgt die Auswahl dem Motiv (auch für die Kacheln)", () => {
  assert.equal(wahlNachMotivwechsel("geburtstag", "standard"), "geburtstag");
  assert.equal(wahlNachMotivwechsel("festlich", "geburtstag"), "standard");
  assert.equal(wahlNachMotivwechsel("schlicht", "weihnachten"), "standard");
  assert.equal(wahlNachMotivwechsel("geburtstag", "eigen"), "eigen");
  assert.equal(gedruckterAnlass("festlich", wahlNachMotivwechsel("festlich", "eigen"), "Zum Einstand"), "Zum Einstand");
  assert.equal(gedruckterAnlass("geburtstag", wahlNachMotivwechsel("geburtstag", "standard"), ""), "Alles Gute zum Geburtstag");
});

test("Betrag aus der Adresse: 10 bis 500 Euro, alles andere wird ignoriert", () => {
  assert.equal(betragAusUrlCents("100"), 10000);
  assert.equal(betragAusUrlCents("10"), 1000);
  assert.equal(betragAusUrlCents("500"), 50000);
  assert.equal(betragAusUrlCents("12,50"), 1250);
  assert.equal(betragAusUrlCents(null), null);
  assert.equal(betragAusUrlCents(""), null);
  assert.equal(betragAusUrlCents("9"), null);
  assert.equal(betragAusUrlCents("501"), null);
  assert.equal(betragAusUrlCents("-50"), null);
  assert.equal(betragAusUrlCents("abc"), null);
  assert.equal(betragAusUrlCents("1e2"), null);
});

test("Betrag als Text fürs Freitextfeld", () => {
  assert.equal(betragAlsText(10000), "100");
  assert.equal(betragAlsText(1250), "12,50");
});
