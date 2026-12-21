/**
 * Geschenkkorb: Rechnung per Mail an den Kunden (LexOffice-PDF im Anhang).
 * Geschäftsregel (Inhaber, 21.12.2026): nur ONLINE bezahlte Bestellungen bekommen Rechnung + Mail; vor Ort nie.
 *
 * Genutzt von send-gift-invoice-email (Aufruf von Hand, Admin/Service-Role), handle-stripe-webhook (direkt nach dem
 * Erzeugen der Rechnung) und gift-expire-reservations (Sweep 3d, Wiederholung).
 *
 * Idempotenz: gift_orders.invoice_email_sent_at wird VOR dem Versand bedingt gesetzt (nur wenn noch NULL); schlägt der
 * Versand fehl, wird der Marker wieder geleert. Lieber eine fehlende als eine doppelte Mail.
 *
 * Altbestand-Schutz: Die Automatik (opts.auto) schreibt nur Bestellungen an, die ab GIFT_INVOICE_MAIL_AUTO_FROM bezahlt
 * wurden. Der Aufruf von Hand prüft den Stichtag bewusst nicht (Einzel-Nachversand nach Freigabe des Inhabers).
 */
import { sendEmailWithFallback } from "./email-sender.ts";
import { SEPARATOR_HTML } from "./email-i18n.ts";
import { fetchInvoiceNumber, fetchInvoicePdf, pdfToBase64 } from "./lexofficePdf.ts";
import { FROM, wrap } from "./giftMail.ts";

// deno-lint-ignore no-explicit-any
type Supa = any;

/** Stichtag der Automatik (UTC). Wird unmittelbar vor dem Ausrollen gesetzt; ältere Zahlungen werden NIE automatisch angeschrieben. */
export const GIFT_INVOICE_MAIL_AUTO_FROM = "2026-12-21T19:30:20.000Z";
export const GIFT_INVOICE_MAIL_MAX_ATTEMPTS = 3;

const ARCHIVE = "info@events-storia.de";
// PNG statt WebP: ältere Outlook-Versionen zeigen kein WebP an (public/storia-logo.png, 280 px breit für scharfe 140 px).
export const LOGO_URL = "https://www.events-storia.de/storia-logo.png";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export interface GiftInvoiceMailOrder {
  id: string; order_number: string; customer_name: string; customer_email: string;
  payment_method: string; is_test: boolean; paid_at: string | null;
  lexoffice_invoice_id: string | null; invoice_email_sent_at: string | null; invoice_email_attempts: number;
}

export type GiftInvoiceMailBlockCode = "not_online" | "test_order" | "no_invoice" | "already_sent" | "legacy_order" | "attempts_exhausted";
export interface GiftInvoiceMailBlock { code: GiftInvoiceMailBlockCode; message: string }

function fmtBerlin(iso: string): string {
  try {
    return new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** Gründe, aus denen NIE eine Rechnungsmail verschickt wird (gilt für Hand-Aufruf und Automatik). null = Versand erlaubt. */
export function giftInvoiceMailBlocker(
  o: Pick<GiftInvoiceMailOrder, "payment_method" | "is_test" | "lexoffice_invoice_id" | "invoice_email_sent_at">,
): GiftInvoiceMailBlock | null {
  if (o.payment_method !== "online") return { code: "not_online", message: "Vor Ort bezahlte Bestellungen erhalten keine Rechnung per Mail." };
  if (o.is_test) return { code: "test_order", message: "Testbestellung – es wird keine Rechnung verschickt." };
  if (!o.lexoffice_invoice_id || o.lexoffice_invoice_id.startsWith("pending")) {
    return { code: "no_invoice", message: "Für diese Bestellung liegt noch keine fertige Rechnung vor." };
  }
  if (o.invoice_email_sent_at) {
    return { code: "already_sent", message: `Die Rechnung wurde bereits am ${fmtBerlin(o.invoice_email_sent_at)} verschickt.` };
  }
  return null;
}

/** Zusätzliche Sperren NUR für die Automatik: Altbestand (vor dem Stichtag bezahlt) und ausgeschöpfte Versuche. */
export function giftInvoiceMailAutoBlocker(
  o: Pick<GiftInvoiceMailOrder, "paid_at" | "invoice_email_attempts">,
  autoFrom: string = GIFT_INVOICE_MAIL_AUTO_FROM,
): GiftInvoiceMailBlock | null {
  const from = Date.parse(autoFrom);
  const paid = o.paid_at ? Date.parse(o.paid_at) : NaN;
  // Ohne gültigen Stichtag oder ohne Zahlzeitpunkt wird nichts automatisch verschickt (sichere Seite).
  if (!Number.isFinite(from) || !Number.isFinite(paid) || paid < from) {
    return { code: "legacy_order", message: "Bestellung liegt vor dem Stichtag der Automatik – kein automatischer Versand." };
  }
  if ((o.invoice_email_attempts ?? 0) >= GIFT_INVOICE_MAIL_MAX_ATTEMPTS) {
    return { code: "attempts_exhausted", message: `Automatischer Versand nach ${GIFT_INVOICE_MAIL_MAX_ATTEMPTS} Fehlversuchen eingestellt.` };
  }
  return null;
}

export function giftInvoiceFilename(invoiceNumber: string): string {
  return `STORIA_Rechnung_${invoiceNumber.replace(/[^a-zA-Z0-9_.-]/g, "_")}.pdf`;
}

/** Zweisprachig (Regel: alle Kunden-Mails): deutscher Block oben, Trenner, englischer Block, Firmenzeile einmal am Ende. */
export function buildGiftInvoiceMail(
  o: Pick<GiftInvoiceMailOrder, "order_number" | "customer_name">,
  invoiceNumber: string,
): { subject: string; html: string } {
  const name = esc(o.customer_name);
  const nr = esc(o.order_number);
  const inv = esc(invoiceNumber);
  const logo = `<p style="margin:0 0 24px"><img src="${LOGO_URL}" alt="STORIA" width="140" style="display:block;width:140px;height:auto;border:0"></p>`;
  const de = `<p>Guten Tag ${name},</p>
    <p>vielen Dank für Ihre Bestellung bei STORIA. Anbei erhalten Sie die Rechnung <b>${inv}</b> zu Ihrer Geschenkkorb-Bestellung <b>${nr}</b> als PDF.</p>
    <p>Bei Fragen erreichen Sie uns jederzeit unter <a href="mailto:${ARCHIVE}">${ARCHIVE}</a>.</p>
    <p>Viele Grüße<br>Ihr STORIA-Team</p>`;
  const en = `<p style="font-size:12px;color:#b45309;margin:0 0 12px">English version</p>
    <p>Dear ${name},</p>
    <p>thank you for your order at STORIA. Please find attached invoice <b>${inv}</b> for your gift basket order <b>${nr}</b> as a PDF.</p>
    <p>If you have any questions, you can reach us at any time at <a href="mailto:${ARCHIVE}">${ARCHIVE}</a>.</p>
    <p>Kind regards<br>Your STORIA team</p>`;
  return {
    subject: `Ihre Rechnung zur Geschenkkorb-Bestellung ${o.order_number} / Your invoice for gift basket order ${o.order_number}`,
    html: wrap(`${logo}${de}${SEPARATOR_HTML}${en}`),
  };
}

export type GiftInvoiceMailResult =
  | { status: "sent"; order_number: string; recipient: string; bcc: string | null; subject: string; invoice_number: string; pdf_bytes: number; provider: string; test: boolean }
  | { status: "dry_run"; order_number: string; recipient: string; bcc: string | null; subject: string; invoice_number: string; filename: string; pdf_bytes: number; test: boolean }
  | { status: "blocked"; code: GiftInvoiceMailBlockCode; message: string; order_number: string }
  | { status: "not_found"; message: string }
  /** attempts/exhausted nur bei opts.auto: exhausted ist genau EINMAL true (beim Übergang auf den letzten Fehlversuch). */
  | { status: "failed"; message: string; order_number: string; attempts?: number; exhausted?: boolean };

export interface SendGiftInvoiceMailOptions {
  /** nichts senden, nichts schreiben: nur zurückgeben, was gesendet würde */
  dryRun?: boolean;
  /** Anzahl PDF-Abrufversuche (Standard 5; Webhook nutzt weniger, der Sweep holt nach) */
  pdfAttempts?: number;
  /** Automatik (Webhook/Sweep): Stichtag + Versuchszähler gelten. Hand-Aufruf: false. */
  auto?: boolean;
  /**
   * Testversand (nur Hand-Aufruf): Mail geht AUSSCHLIESSLICH an diese Adresse (nicht an den Kunden, kein BCC), Betreff mit
   * "[TEST] ". Es wird NICHTS in die Datenbank geschrieben (kein Versand-Marker, kein Versuchszähler). Die Sperre
   * "bereits verschickt" gilt nicht, alle übrigen Sperren schon.
   */
  testRecipient?: string;
  /** nur für Tests: Ersatz für Mailversand und LexOffice-Abruf */
  deps?: Partial<GiftInvoiceMailDeps>;
}
export interface GiftInvoiceMailDeps {
  send: typeof sendEmailWithFallback;
  fetchNumber: typeof fetchInvoiceNumber;
  fetchPdf: typeof fetchInvoicePdf;
  apiKey: string | undefined;
}

const COLS = "id, order_number, customer_name, customer_email, payment_method, is_test, paid_at, lexoffice_invoice_id, invoice_email_sent_at, invoice_email_attempts";

export async function sendGiftInvoiceMail(
  supabase: Supa,
  ref: { id?: string; order_number?: string },
  opts: SendGiftInvoiceMailOptions = {},
): Promise<GiftInvoiceMailResult> {
  let q = supabase.from("gift_orders").select(COLS);
  q = ref.id ? q.eq("id", ref.id) : q.eq("order_number", ref.order_number);
  const { data: o, error } = await q.maybeSingle();
  if (error) return { status: "not_found", message: `Bestellung konnte nicht geladen werden: ${error.message}` };
  if (!o) return { status: "not_found", message: "Bestellung nicht gefunden." };
  const order = o as GiftInvoiceMailOrder;

  const test = opts.testRecipient?.trim() || null;
  const d: GiftInvoiceMailDeps = {
    send: sendEmailWithFallback, fetchNumber: fetchInvoiceNumber, fetchPdf: fetchInvoicePdf,
    apiKey: opts.deps?.apiKey ?? Deno.env.get("LEXOFFICE_API_KEY"), ...opts.deps,
  };

  // Testversand: "bereits verschickt" gilt nicht, Stichtag/Versuchszähler der Automatik ebenfalls nicht
  const block = test
    ? giftInvoiceMailBlocker({ ...order, invoice_email_sent_at: null })
    : giftInvoiceMailBlocker(order) ?? (opts.auto ? giftInvoiceMailAutoBlocker(order) : null);
  if (block) return { status: "blocked", ...block, order_number: order.order_number };

  // Fehlversuch der Automatik zählen (bedingt auf den gelesenen Stand, damit parallele Läufe nicht doppelt zählen/alarmieren)
  const fail = async (message: string): Promise<GiftInvoiceMailResult> => {
    if (!opts.auto || opts.dryRun || test) return { status: "failed", message, order_number: order.order_number };
    const next = (order.invoice_email_attempts ?? 0) + 1;
    const { data: counted } = await supabase.from("gift_orders").update({ invoice_email_attempts: next })
      .eq("id", order.id).eq("invoice_email_attempts", order.invoice_email_attempts ?? 0).select("id");
    const mine = Array.isArray(counted) && counted.length > 0;
    return { status: "failed", message, order_number: order.order_number, attempts: next, exhausted: mine && next >= GIFT_INVOICE_MAIL_MAX_ATTEMPTS };
  };

  const apiKey = d.apiKey;
  if (!apiKey) return fail("LexOffice-Zugang ist nicht eingerichtet (LEXOFFICE_API_KEY fehlt).");
  const invoiceId = order.lexoffice_invoice_id!;

  // 1) Erst alles Versandfertige holen (kein Marker, solange nichts versandfertig ist)
  const invoiceNumber = await d.fetchNumber(invoiceId, apiKey);
  if (!invoiceNumber) return fail("Die Rechnungsnummer konnte nicht aus LexOffice gelesen werden.");
  const pdf = await d.fetchPdf(invoiceId, apiKey, {
    attempts: opts.pdfAttempts,
    log: (step, details) => console.log(`[GIFT-INVOICE-MAIL] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`),
  });
  if (!pdf) return fail("Das Rechnungs-PDF konnte nicht von LexOffice geladen werden (eventuell noch nicht bereit).");

  const mail = buildGiftInvoiceMail(order, invoiceNumber);
  const filename = giftInvoiceFilename(invoiceNumber);
  const subject = test ? `[TEST] ${mail.subject}` : mail.subject;
  const attachments = () => [{ filename, contentBase64: pdfToBase64(pdf), contentType: "application/pdf" }];
  const base = { order_number: order.order_number, recipient: test ?? order.customer_email, bcc: test ? null : ARCHIVE, subject, invoice_number: invoiceNumber, pdf_bytes: pdf.length, test: !!test };
  if (opts.dryRun) return { status: "dry_run", ...base, filename };

  // Testversand: nur an die Testadresse, kein BCC, KEIN Datenbank-Schreibzugriff (weder Marker noch Zähler)
  if (test) {
    try {
      const r = await d.send({ from: FROM, to: test, replyTo: ARCHIVE, subject, html: mail.html, attachments: attachments() });
      if (!r.success) return { status: "failed", message: `Die Test-Rechnungsmail konnte nicht zugestellt werden (Hauptversand: ${r.resendError ?? "unbekannt"}; Ersatzversand: ${r.smtpError ?? "unbekannt"}).`, order_number: order.order_number };
      return { status: "sent", ...base, provider: r.provider };
    } catch (e) {
      return { status: "failed", message: `Die Test-Rechnungsmail konnte nicht zugestellt werden: ${e instanceof Error ? e.message : String(e)}`, order_number: order.order_number };
    }
  }

  // 2) Als gesendet markieren (bedingt): nur EIN Aufruf gewinnt
  const { data: claimed, error: claimErr } = await supabase.from("gift_orders").update({ invoice_email_sent_at: new Date().toISOString() })
    .eq("id", order.id).is("invoice_email_sent_at", null).select("id");
  if (claimErr) return fail(`Versand-Marker konnte nicht gesetzt werden: ${claimErr.message}`);
  if (!claimed || claimed.length === 0) {
    return { status: "blocked", code: "already_sent", message: "Die Rechnung wird bzw. wurde bereits von einem anderen Vorgang verschickt.", order_number: order.order_number };
  }

  // 3) Versand; bei Fehlschlag Marker wieder leeren (späterer Versuch möglich)
  const release = () => supabase.from("gift_orders").update({ invoice_email_sent_at: null }).eq("id", order.id);
  try {
    const r = await d.send({
      from: FROM, to: order.customer_email, bcc: ARCHIVE, replyTo: ARCHIVE,
      subject, html: mail.html, attachments: attachments(),
    });
    if (!r.success) {
      await release();
      return fail(`Die Rechnungsmail konnte nicht zugestellt werden (Hauptversand: ${r.resendError ?? "unbekannt"}; Ersatzversand: ${r.smtpError ?? "unbekannt"}).`);
    }
    return { status: "sent", ...base, provider: r.provider };
  } catch (e) {
    await release();
    return fail(`Die Rechnungsmail konnte nicht zugestellt werden: ${e instanceof Error ? e.message : String(e)}`);
  }
}
