import { assert, assertEquals, assertStringIncludes, assertThrows } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import {
  buildStatementText,
  customerConfirmationMail,
  formatReceivedAt,
  normalizeReference,
  operatorNotificationMail,
  parseWithdrawalInput,
  WithdrawalValidationError,
} from "./contractWithdrawal.ts";

const base = {
  confirmed: true,
  contract_type: "gift_basket",
  customer_name: "  Maria   Muster ",
  contract_reference: "gk-26-00012",
  confirmation_email: "Maria@Example.DE",
  language: "de",
};

Deno.test("Pflichtangaben § 356a Abs. 2: Name, Vertrag, E-Mail; normalisiert", () => {
  const i = parseWithdrawalInput(base);
  assertEquals(i.customer_name, "Maria Muster");
  assertEquals(i.contract_reference, "gk-26-00012");
  assertEquals(i.confirmation_email, "maria@example.de");
  assertEquals(i.partial_scope, null);
  assertEquals(i.order_date, null);
  assertEquals(i.language, "de");
});

Deno.test("Ohne Bestätigungsschritt (§ 356a Abs. 3) wird abgelehnt", () => {
  const e = assertThrows(() => parseWithdrawalInput({ ...base, confirmed: undefined }), WithdrawalValidationError);
  assertEquals((e as WithdrawalValidationError).field, "confirmed");
});

Deno.test("Fehlende/ungültige Pflichtfelder", () => {
  for (const [field, patch] of [
    ["customer_name", { customer_name: " " }],
    ["contract_reference", { contract_reference: "x" }],
    ["confirmation_email", { confirmation_email: "kein-mail" }],
    ["contract_type", { contract_type: "pizza" }],
    ["order_date", { order_date: "14.12.2026" }],
  ] as const) {
    const e = assertThrows(() => parseWithdrawalInput({ ...base, ...patch }), WithdrawalValidationError);
    assertEquals((e as WithdrawalValidationError).field, field);
  }
});

Deno.test("Freiwillige Angaben: Teilwiderruf und Bestelldatum", () => {
  const i = parseWithdrawalInput({ ...base, partial_scope: "nur der Wein\r\n", order_date: "2026-12-01" });
  assertEquals(i.partial_scope, "nur der Wein");
  assertEquals(i.order_date, "2026-12-01");
  const t = buildStatementText(i);
  assertStringIncludes(t, "folgenden Teil");
  assertStringIncludes(t, "Widerrufener Teil: nur der Wein");
  assertStringIncludes(t, "Bestellt am: 01.12.2026");
});

Deno.test("Erklärung ganzer Vertrag DE/EN", () => {
  assertStringIncludes(buildStatementText(parseWithdrawalInput(base)), "Hiermit widerrufe ich den von mir abgeschlossenen Vertrag.");
  const en = buildStatementText(parseWithdrawalInput({ ...base, language: "en", contract_type: "voucher" }));
  assertStringIncludes(en, "I hereby withdraw from the contract concluded by me.");
  assertStringIncludes(en, "purchase of a voucher");
});

Deno.test("Zeitstempel in deutscher Zeit mit Sekunden", () => {
  assertEquals(formatReceivedAt("2026-12-14T14:04:09.123Z", "de"), "14.12.2026, 15:04:09 Uhr (MEZ)");
  assertEquals(formatReceivedAt("2026-07-01T10:00:00Z", "de"), "01.07.2026, 12:00:00 Uhr (MESZ)");
});

Deno.test("Eingangsbestätigung enthält Inhalt + Datum/Uhrzeit, keine Wirksamkeitszusage, HTML escaped", () => {
  const i = parseWithdrawalInput({ ...base, customer_name: "<b>Eve</b>" });
  const w = { reference_number: "WR-26-00001", received_at: "2026-12-14T14:04:09Z", statement_text: buildStatementText(i) };
  const m = customerConfirmationMail(i, w);
  assertStringIncludes(m.subject, "WR-26-00001");
  assertStringIncludes(m.html, "14.12.2026, 15:04:09 Uhr");
  assertStringIncludes(m.html, "Hiermit widerrufe ich");
  assertStringIncludes(m.html, "&lt;b&gt;Eve&lt;/b&gt;");
  assert(!m.html.includes("<b>Eve</b>"));
  assert(!/wirksam/i.test(m.html));
});

Deno.test("Betriebsmail: Zuordnung und Mail-Abgleich", () => {
  const i = parseWithdrawalInput(base);
  const w = { reference_number: "WR-26-00002", received_at: "2026-12-14T14:04:09Z", statement_text: buildStatementText(i) };
  const hit = operatorNotificationMail(i, w, { giftOrder: { order_number: "GK-26-00012", status: "paid", customer_email: "maria@example.de", created_at: "2026-12-01T10:00:00Z" } }, true);
  assertStringIncludes(hit.html, "GK-26-00012");
  assertStringIncludes(hit.html, "stimmt überein");
  const miss = operatorNotificationMail(i, w, {}, false);
  assertStringIncludes(miss.html, "manuell prüfen");
  assertStringIncludes(miss.html, "FEHLGESCHLAGEN");
});

Deno.test("Referenz-Normalisierung", () => {
  assertEquals(normalizeReference(" gk-26-00012 "), "GK-26-00012");
  assertEquals(normalizeReference("ab cd 12"), "ABCD12");
});
