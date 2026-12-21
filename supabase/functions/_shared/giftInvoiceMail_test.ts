import { assert, assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { ensureGiftInvoice, type GiftInvoiceOrder } from "./giftInvoice.ts";
import {
  buildGiftInvoiceMail, giftInvoiceFilename, giftInvoiceMailAutoBlocker, giftInvoiceMailBlocker,
  GIFT_INVOICE_MAIL_AUTO_FROM, GIFT_INVOICE_MAIL_MAX_ATTEMPTS,
} from "./giftInvoiceMail.ts";

const ok = { payment_method: "online", is_test: false, lexoffice_invoice_id: "86153448-aaaa-bbbb-cccc-000000000000", invoice_email_sent_at: null };

Deno.test("Regel: vor Ort bezahlt => keine Rechnung, kein Datenbank- und kein LexOffice-Aufruf", async () => {
  const explode = new Proxy({}, { get() { throw new Error("darf nicht aufgerufen werden"); } });
  const order = { id: "o1", order_number: "GK-26-00013", lexoffice_invoice_id: null, payment_method: "on_site" } as unknown as GiftInvoiceOrder & { lexoffice_invoice_id: null; payment_method: string };
  assertEquals(await ensureGiftInvoice(explode, order), { outcome: "not_online" });
  // ohne Angabe der Zahlart ebenfalls keine Rechnung (sichere Seite)
  assertEquals(await ensureGiftInvoice(explode, { ...order, payment_method: undefined }), { outcome: "not_online" });
});

Deno.test("Regel: Rechnungsmail nur für online bezahlte Bestellungen", () => {
  assertEquals(giftInvoiceMailBlocker(ok), null);
  assertEquals(giftInvoiceMailBlocker({ ...ok, payment_method: "on_site" })?.code, "not_online");
});

Deno.test("Rechnungsmail: Testbestellung wird nie angeschrieben", () => {
  assertEquals(giftInvoiceMailBlocker({ ...ok, is_test: true })?.code, "test_order");
});

Deno.test("Rechnungsmail: ohne fertige Rechnung kein Versand (fehlt oder pending-Anspruch)", () => {
  assertEquals(giftInvoiceMailBlocker({ ...ok, lexoffice_invoice_id: null })?.code, "no_invoice");
  assertEquals(giftInvoiceMailBlocker({ ...ok, lexoffice_invoice_id: "pending" })?.code, "no_invoice");
  assertEquals(giftInvoiceMailBlocker({ ...ok, lexoffice_invoice_id: "pending:1800000000000" })?.code, "no_invoice");
});

Deno.test("Regel: Rechnungsmail nie doppelt", () => {
  const b = giftInvoiceMailBlocker({ ...ok, invoice_email_sent_at: "2026-12-22T10:00:00Z" });
  assertEquals(b?.code, "already_sent");
  assert(b!.message.includes("22.12.26"));
});

Deno.test("Regel: Altbestand (vor dem Stichtag bezahlt) wird nie automatisch angeschrieben", () => {
  const from = "2026-12-21T20:00:00.000Z";
  assertEquals(giftInvoiceMailAutoBlocker({ paid_at: "2026-12-21T15:46:09.765Z", invoice_email_attempts: 0 }, from)?.code, "legacy_order"); // GK-26-00018
  assertEquals(giftInvoiceMailAutoBlocker({ paid_at: "2026-12-21T19:59:59.999Z", invoice_email_attempts: 0 }, from)?.code, "legacy_order");
  assertEquals(giftInvoiceMailAutoBlocker({ paid_at: "2026-12-21T20:00:00.000Z", invoice_email_attempts: 0 }, from), null);
  assertEquals(giftInvoiceMailAutoBlocker({ paid_at: null, invoice_email_attempts: 0 }, from)?.code, "legacy_order");
  assertEquals(giftInvoiceMailAutoBlocker({ paid_at: "2027-01-01T00:00:00Z", invoice_email_attempts: 0 }, "kein-datum")?.code, "legacy_order");
});

Deno.test("Stichtag im Code ist gesetzt und liegt nach der letzten Alt-Zahlung (GK-26-00018)", () => {
  const from = Date.parse(GIFT_INVOICE_MAIL_AUTO_FROM);
  assert(Number.isFinite(from), "GIFT_INVOICE_MAIL_AUTO_FROM muss ein gültiger Zeitpunkt sein");
  assert(from > Date.parse("2026-12-21T15:46:09.765Z"));
  assertEquals(giftInvoiceMailAutoBlocker({ paid_at: "2026-12-21T15:46:09.765Z", invoice_email_attempts: 0 })?.code, "legacy_order");
});

Deno.test("Regel: Automatik hört nach 3 Fehlversuchen auf", () => {
  const from = "2026-12-21T20:00:00.000Z";
  const paid_at = "2026-12-22T09:00:00Z";
  assertEquals(GIFT_INVOICE_MAIL_MAX_ATTEMPTS, 3);
  assertEquals(giftInvoiceMailAutoBlocker({ paid_at, invoice_email_attempts: 2 }, from), null);
  assertEquals(giftInvoiceMailAutoBlocker({ paid_at, invoice_email_attempts: 3 }, from)?.code, "attempts_exhausted");
});

Deno.test("Rechnungsmail: zweisprachig (Deutsch oben, Englisch darunter), Viele Grüße, Dateiname", () => {
  const m = buildGiftInvoiceMail({ order_number: "GK-26-00020", customer_name: "Anna <b>Test</b>" }, "RE-2026-0412");
  assertEquals(m.subject, "Ihre Rechnung zur Geschenkkorb-Bestellung GK-26-00020 / Your invoice for gift basket order GK-26-00020");
  const de = m.html.indexOf("Viele Grüße"), en = m.html.indexOf("English version");
  assert(de > 0 && en > de);
  assert(!m.html.includes("Herzliche Grüße"));
  assert(m.html.includes("RE-2026-0412") && m.html.includes("GK-26-00020"));
  assert(m.html.includes("Anna &lt;b&gt;Test&lt;/b&gt;"));
  assertEquals(m.html.split("Speranza GmbH").length - 1, 1); // Firmenzeile nur einmal
  assertEquals(giftInvoiceFilename("RE 2026/0412"), "STORIA_Rechnung_RE_2026_0412.pdf");
});

import { LOGO_URL } from "./giftInvoiceMail.ts";
Deno.test("Rechnungsmail: Logo ist eine PNG-Datei (Outlook zeigt kein WebP)", () => {
  assert(LOGO_URL.endsWith("/storia-logo.png"));
});
