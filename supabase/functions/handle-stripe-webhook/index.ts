import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { getCorsHeaders } from '../_shared/cors.ts';
import { reportEdgeError } from '../_shared/reportError.ts';
import { sendEmailWithFallback } from '../_shared/email-sender.ts';
import { buildVoucherPdf, generateVoucherCode } from '../_shared/voucher-pdf.ts';
import { isGiftSessionMetadata } from '../_shared/giftWebhook.ts';
import { sendGiftMails } from '../_shared/giftMail.ts';
import { ensureGiftInvoice } from '../_shared/giftInvoice.ts';
import { sendGiftInvoiceMail } from '../_shared/giftInvoiceMail.ts';
import { asyncHoldExtensionUntil, computeExpectedMixedAmount, giftLinkedToCatering, isMixedAmountOk, shouldHandleGiftInCatering } from '../_shared/giftMixed.ts';
import { markEventBookingPaid } from '../_shared/eventPayment.ts';
import { shouldSplitOfferAsEventPackage } from '../_shared/eventVatSplit.ts';
import { cateringDeliveryVatPercent } from '../_shared/vatRules.ts';
import { alertIfDoublePayment, checkPaymentMatchesOrder } from '../_shared/paymentGuard.ts';
import {
  buildOrderPayload,
  enqueueMaestroHandoff,
  handoffEnabled,
  loadShopFields,
  type MaestroPaymentType,
  type MaestroTransaction,
} from '../_shared/maestroHandoff.ts';
import {
  findeGutscheinKauf,
  GutscheinUebergabeError,
  istMaestroGutschein,
  uebergebeGutscheinErstattung,
  uebergebeGutscheinKauf,
  uebergebeGutscheinRueckbuchung,
} from '../_shared/gutscheinMaestro.ts';

const logStep = (step: string, details?: Record<string, unknown>) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[STRIPE-WEBHOOK] ${step}${detailsStr}`);
};

const meldeGutscheinHinweis = async (hinweis?: string) => {
  if (hinweis) await reportEdgeError({ source: 'edge:handle-stripe-webhook:gutschein', severity: 'error', message: hinweis });
};

/** Metadaten für Protokoll und Betreiber-Mail. Bei Gutscheinen ohne Anlass, Namen und Widmung: nur, was den Fall zuordnet. */
const metadatenFuerProtokoll = (metadata: Record<string, string>) =>
  metadata.order_type === 'voucher'
    ? Object.fromEntries(Object.entries(metadata).filter(([feld]) => ['order_type', 'order_number', 'voucher_id', 'voucher_route'].includes(feld)))
    : metadata;

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    logStep("Webhook received");

    // ─── Stripe signature verification ───
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
    if (!stripeKey || !webhookSecret) {
      throw new Error("Missing STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET");
    }

    const stripe = new Stripe(stripeKey, { apiVersion: '2025-08-27.basil' });
    const signature = req.headers.get("stripe-signature");
    if (!signature) {
      logStep("ERROR: Missing stripe-signature header");
      return new Response(JSON.stringify({ error: "Missing signature" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.text();
    let event: Stripe.Event;
    try {
      event = await stripe.webhooks.constructEventAsync(body, signature, webhookSecret);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logStep("ERROR: Invalid signature", { error: msg });
      return new Response(JSON.stringify({ error: "Invalid signature" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    logStep("Event verified", { type: event.type, id: event.id });

    // ─── Initialize Supabase with service role (bypasses RLS) ───
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );

    // ─── Route by event type ───
    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      // Kartenzahlungen melden Erfolg über 'completed'. Asynchrone Methoden
      // (z.B. SEPA-Lastschrift) melden Erfolg erst über 'async_payment_succeeded'.
      // Beide durchlaufen exakt dieselbe Nachverarbeitung: processCheckoutPaid
      // routet anhand derselben Metadata-Logik an den korrekten der 7 Pfade.
      // Idempotenz stellt jeder Pfad selbst sicher (Status-Check vor Verarbeitung),
      // sodass ein doppeltes bzw. nachgelagertes Event eine bereits bezahlte
      // Zahlung nicht erneut verarbeitet.
      const session = event.data.object as Stripe.Checkout.Session;
      if (istMaestroGutschein(session.metadata)) {
        // ━━━ GUTSCHEIN ÜBER MAESTRO ━━━ kein Code, kein PDF, keine Mail aus dem Shop (gutscheinMaestro.ts)
        const { hinweis } = await uebergebeGutscheinKauf(supabase, session, event);
        await meldeGutscheinHinweis(hinweis);
        logStep("Voucher handed over to MAESTRO", { sessionId: session.id, paymentStatus: session.payment_status });
        return new Response(JSON.stringify({ received: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const result = await processCheckoutPaid(supabase, stripe, session, event.type);
      if (result.skippedUnpaid) {
        // Billie in Mischsession: Korb-Hold bis zum asynchronen Ergebnis halten (nur bei gift_order_id, sonst unverändert)
        if (shouldHandleGiftInCatering(session.metadata)) await extendGiftHoldForAsync(supabase, session);
        // Noch nicht bezahlt → Bestellung ohne Transaktion übergeben (ein Eintrag).
        await maestroEnqueueOrder(supabase, session, event.id);
        return new Response(JSON.stringify({ received: true, action: "skipped_unpaid" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      // Zahlung erfolgreich → EIN Handoff mit Bestell- UND Transaktionsdaten
      await maestroEnqueuePayment(supabase, session, event.id);

    } else if (event.type === "checkout.session.async_payment_failed") {
      // ━━━ SEPA / asynchrone Zahlung FEHLGESCHLAGEN ━━━
      // Wird ausschließlich für asynchrone Methoden ausgelöst, NIE für Karten
      // → bestehende Kartenpfade sind hiervon nicht betroffen.
      const session = event.data.object as Stripe.Checkout.Session;
      await processCheckoutFailed(supabase, session);
    } else if (event.type === "charge.refunded") {
      // ━━━ RÜCKERSTATTUNG (voll oder teilweise) ━━━
      const charge = event.data.object as Stripe.Charge;
      // Vor allen Nebenwirkungen: ist der Kauf nicht ladbar, wiederholt Stripe das ganze Ereignis (500).
      const { kauf: gutschein, hinweis } = await findeGutscheinKauf(supabase, stripe, { paymentIntent: charge.payment_intent, charge: charge.id, metadaten: charge.metadata });
      await meldeGutscheinHinweis(hinweis);
      if (gutschein) await meldeGutscheinHinweis((await uebergebeGutscheinErstattung(supabase, stripe, gutschein, charge, event)).hinweis);
      await handleChargeRefunded(supabase, charge);
      if (!gutschein) await maestroEnqueueRefund(supabase, charge, event.id);
    } else if (event.type === "charge.dispute.created") {
      // ━━━ CHARGEBACK / DISPUTE eröffnet ━━━
      const dispute = event.data.object as Stripe.Dispute;
      // dispute.metadata gehört dem Streitfall und ist leer: der Kauf kommt vom PaymentIntent. Reihenfolge wie bei der Erstattung.
      const { kauf: gutschein, hinweis } = await findeGutscheinKauf(supabase, stripe, { paymentIntent: dispute.payment_intent, charge: dispute.charge });
      await meldeGutscheinHinweis(hinweis);
      if (gutschein) await meldeGutscheinHinweis((await uebergebeGutscheinRueckbuchung(supabase, gutschein, dispute, event)).hinweis);
      await handleChargeDisputeCreated(supabase, dispute);
      if (!gutschein) await maestroEnqueueDispute(supabase, dispute, event.id);
    } else if (event.type === "checkout.session.expired") {
      const expiredSession = event.data.object as Stripe.Checkout.Session;
      logStep("Checkout session expired", { sessionId: expiredSession.id });
      if (isGiftSessionMetadata(expiredSession.metadata) || shouldHandleGiftInCatering(expiredSession.metadata)) {
        // Geschenkkorb (auch Mischbestellung mit Catering): Bestand-Hold freigeben, Bestellung verfallen lassen
        await handleGiftSessionEnded(supabase, expiredSession, "expired");
      }
      // Alle anderen Bestellarten: unverändert (nur Log)
    } else {
      logStep("Unhandled event type", { type: event.type });
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logStep("FATAL ERROR", { message: msg });
    const meldung = reportEdgeError({ source: 'edge:handle-stripe-webhook', severity: 'critical', message: msg });
    if (error instanceof GutscheinUebergabeError) await meldung;
    // P2: Bei transienten Fehlern (Timeouts, 5xx bei LexOffice/DB) → 500 zurück,
    // damit Stripe automatisch retryen kann. Bei permanenten/logischen Fehlern
    // → 200, damit keine Endlos-Retries entstehen.
    // Geschenkkorb-Verarbeitungsfehler (DB/RPC) immer 500: Stripe wiederholt, die Verarbeitung ist idempotent
    // Gutschein über MAESTRO ebenso: ohne Übergabe gäbe es zur Zahlung keinen Gutschein
    const transient = error instanceof GiftRetryError || error instanceof GutscheinUebergabeError || /timeout|timed out|ETIMEDOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN|fetch failed|network|503|502|504|too many connections|deadlock/i.test(msg);
    return new Response(JSON.stringify({ received: !transient, error: msg }), {
      status: transient ? 500 : 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// SHARED: Nachverarbeitung einer bezahlten Checkout-Session
//
// Gemeinsame Verarbeitung für 'checkout.session.completed' (Karte) und
// 'checkout.session.async_payment_succeeded' (SEPA & andere asynchrone
// Zahlungsarten). Routet anhand derselben Metadata-Logik an genau einen
// der 7 bestehenden Zahlungspfade. Das Verhalten für Kartenzahlungen bleibt
// unverändert (identische Verzweigung wie zuvor).
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function processCheckoutPaid(
  supabase: ReturnType<typeof createClient>,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  eventType: string,
): Promise<{ skippedUnpaid: boolean }> {
  const metadata = session.metadata || {};

  logStep("Processing paid checkout", {
    eventType,
    sessionId: session.id,
    paymentStatus: session.payment_status,
    metadata: metadatenFuerProtokoll(metadata),
  });

  // Only process if payment is actually received. Bei Kartenzahlung ist dies
  // bereits bei 'completed' der Fall; bei SEPA erst bei 'async_payment_succeeded'
  // (bei 'completed' ist die Session dann noch 'unpaid' → hier korrekt geskippt).
  if (session.payment_status !== "paid") {
    logStep("Payment not yet received, skipping", {
      eventType,
      paymentStatus: session.payment_status,
    });
    return { skippedUnpaid: true };
  }

  const orderType = metadata.order_type;
  const orderNumber = metadata.order_number;

  if (orderType === "catering" && orderNumber) {
    // ━━━ CATERING ORDER PAYMENT ━━━
    await handleCateringPayment(supabase, session, orderNumber, metadata);
    // Mischbestellung: verknüpfte Geschenkkorb-Bestellung (nur wenn die Session gift_order_id trägt, sonst unverändert)
    if (shouldHandleGiftInCatering(metadata)) {
      await handleGiftInCateringPayment(supabase, session, orderNumber, metadata);
    }
  } else if (isGiftSessionMetadata(metadata)) {
    // ━━━ GESCHENKKORB-SHOP (order_type=gift_basket) ━━━
    await handleGiftPayment(supabase, session, metadata);
  } else if (metadata.option_id && metadata.inquiry_id) {
    // ━━━ EVENT OFFER PAYMENT ━━━
    await handleEventOfferPayment(supabase, stripe, session, metadata);
  } else if (metadata.option_quantities && metadata.inquiry_id) {
    // ━━━ MULTI-OPTION EVENT PAYMENT (create-payment-session) ━━━
    await handleMultiOptionPayment(supabase, stripe, session, metadata);
  } else if (orderType === "event" && orderNumber) {
    // ━━━ EVENT BOOKING DIRECT PAYMENT ━━━
    await handleEventBookingPayment(supabase, session, orderNumber, metadata);
  } else if (metadata.payment_id && metadata.source === 'maestro') {
    // ━━━ MAESTRO PAYMENT (Anzahlung / Vorauszahlung via Admin) ━━━
    await handleMaestroPayment(supabase, stripe, session, metadata);
  } else if (metadata.kind === 'prepayment_per_person' && metadata.event_id) {
    // ━━━ PREPAYMENT mit anpassbarer Personenzahl ━━━
    await handlePrepaymentPerPerson(supabase, stripe, session, metadata);
  } else if (metadata.balance_link_slug) {
    // ━━━ RESTZAHLUNG über öffentlichen Zahlungslink (/restzahlung/:slug) ━━━
    await handleBalanceLinkPayment(supabase, stripe, session, metadata);
  } else if (metadata.order_type === 'voucher' && metadata.voucher_id) {
    // ━━━ GUTSCHEIN-KAUF ━━━
    await handleVoucherPayment(supabase, session, metadata);
  } else {
    logStep("Unknown payment type, no matching metadata", { metadata: metadatenFuerProtokoll(metadata) });
  }

  return { skippedUnpaid: false };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// GESCHENKKORB-SHOP: Zahlung / Verfall (Tabellen gift_*, Edge Function create-gift-order)
//
// Idempotent: Status 'paid' wird nicht erneut verarbeitet, Mails/Rechnung haben eigene Marker
// (confirmation_sent_at, lexoffice_invoice_id), sodass Stripe-Wiederholungen nichts doppeln.
// Maestro-Handoff läuft unverändert über maestroEnqueuePayment (metadata.order_number = GK-…).
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** Fehler bei der Verarbeitung einer Geschenkkorb-Zahlung/-Session: Webhook antwortet 500, damit Stripe erneut zustellt. */
class GiftRetryError extends Error {}

async function handleGiftPayment(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  session: Stripe.Checkout.Session,
  metadata: Record<string, string>,
  /** Mischbestellung: erwarteter Gesamtbetrag der Catering-Session (Catering + Korb); sonst total_cents der Korb-Bestellung */
  expectedAmountCents?: number,
) {
  const giftOrderId = metadata.gift_order_id;
  logStep("Processing gift basket payment", { giftOrderId, sessionId: session.id });

  const { data: order, error: fetchErr } = await supabase
    .from("gift_orders")
    .select("*")
    .eq("id", giftOrderId)
    .maybeSingle();
  if (fetchErr) throw new GiftRetryError(`gift order lookup failed: ${fetchErr.message}`); // -> HTTP 500, Stripe wiederholt
  if (!order) {
    logStep("ERROR: gift order not found", { giftOrderId });
    await sendOperatorAlert(
      `Geschenkkorb: Zahlung ohne Bestellung · Session ${session.id}`,
      `<p>Zahlung eingegangen, aber keine Bestellung <code>${esc(giftOrderId)}</code> gefunden. Bitte prüfen/erstatten.</p>`,
    );
    return;
  }

  const alreadyPaid = ["paid", "ready", "handed_over"].includes(order.status);
  if (!alreadyPaid) {
    // Plausibilitätsprüfung VOR jeder Bestätigung: falsche Session oder abweichender Betrag werden nie automatisch als bezahlt gebucht.
    const problems: string[] = [];
    if (order.stripe_session_id && order.stripe_session_id !== session.id) {
      problems.push(`SESSION ABWEICHEND: Stripe ${session.id}, gespeichert ${order.stripe_session_id}`);
    }
    if (expectedAmountCents === undefined) {
      if (typeof session.amount_total !== "number" || session.amount_total !== order.total_cents) {
        problems.push(`BETRAG ABWEICHEND: Stripe ${session.amount_total} ct, Bestellung ${order.total_cents} ct`);
      }
    } else if (!isMixedAmountOk(session.amount_total, expectedAmountCents)) {
      problems.push(`BETRAG ABWEICHEND (Mischzahlung): Stripe ${session.amount_total} ct, erwartet ${expectedAmountCents} ct (Catering + Korb)`);
    }
    if (problems.length > 0) {
      const note = [order.internal_note, `${new Date().toISOString()} Zahlung NICHT automatisch bestätigt: ${problems.join("; ")}`].filter(Boolean).join("\n");
      const { error: noteErr } = await supabase.from("gift_orders").update({ internal_note: note }).eq("id", order.id);
      if (noteErr) throw new GiftRetryError(`gift order note failed: ${noteErr.message}`);
      await sendOperatorAlert(
        `Geschenkkorb ${order.order_number}: Zahlung prüfen (NICHT bestätigt)`,
        `<p>${problems.map(esc).join("<br>")}</p><p>Bestellung ${esc(order.order_number)} (${esc(order.customer_name)}, ${esc(order.customer_email)}) bleibt unbestätigt, Bestand nicht abgebucht, keine Mail/Rechnung. Bitte in Stripe prüfen und manuell erstatten oder bestätigen.</p>`,
      );
      return;
    }

    const notes: string[] = [];
    if (order.status === "cancelled" || order.status === "expired") {
      notes.push(`Zahlung nach Status "${order.status}" eingegangen`);
    }
    if (!order.stripe_session_id) {
      await supabase.from("gift_orders").update({ stripe_session_id: session.id }).eq("id", order.id);
    }

    // Bestand dekrementieren (idempotent); Fehler -> Exception -> Stripe wiederholt
    const { data: consume, error: consumeErr } = await supabase.rpc("gift_consume_stock", { p_order_id: order.id });
    if (consumeErr) throw new GiftRetryError(`gift_consume_stock failed: ${consumeErr.message}`);
    if (consume?.oversold) notes.push("ÜBERVERKAUF: Ware nicht mehr verfügbar – Kunde kontaktieren oder erstatten");

    const { error: updErr } = await supabase
      .from("gift_orders")
      .update({
        status: "paid",
        paid_at: new Date().toISOString(),
        stripe_payment_intent_id: (session.payment_intent as string) || null,
        internal_note: notes.length ? [order.internal_note, ...notes].filter(Boolean).join("\n") : order.internal_note,
      })
      .eq("id", order.id);
    if (updErr) throw new GiftRetryError(`gift order update failed: ${updErr.message}`);
    order.internal_note = notes.length ? notes.join("; ") : order.internal_note;

    if (notes.length) {
      await sendOperatorAlert(
        `Geschenkkorb ${order.order_number}: Prüfung nötig`,
        `<p>${notes.map(esc).join("<br>")}</p><p>Bestellung: ${esc(order.order_number)}, Kunde: ${esc(order.customer_name)} (${esc(order.customer_email)})</p>`,
      );
    }
  } else {
    logStep("Gift order already paid, ensuring mails/invoice only", { orderNumber: order.order_number });
  }

  // Bestätigungsmail (Kunde + Betrieb) – eigene Idempotenz; Fehler blockiert den Webhook nicht
  try {
    await sendGiftMails(supabase, order.id, "paid");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logStep("Gift confirmation mail failed (non-fatal)", { error: msg });
    await sendOperatorAlert(`Geschenkkorb ${order.order_number}: Bestätigungsmail fehlgeschlagen`, `<p>${esc(msg)}</p><p>Bitte Kunde manuell informieren.</p>`);
  }

  // Rechnung (LexOffice), nur echte Bestellungen mit vorhandener Steuer-Aufteilung. Anspruch/Verwaisung/Aufruf: ensureGiftInvoice
  // (gemeinsam mit dem Ablauf-Sweep, der fehlgeschlagene Rechnungen bis zu 3x wiederholt).
  if (!order.is_test) {
    const inv = await ensureGiftInvoice(supabase, order);
    if (inv.outcome === "created") {
      logStep("Gift invoice created", { orderNumber: order.order_number });
      // Rechnung per Mail an den Kunden (nur online, nur ab Stichtag; eigene Idempotenz). Fehlschlag rollt die Rechnung NICHT
      // zurück: nur loggen, der Ablauf-Sweep (3d) versucht es erneut. Wenige PDF-Versuche, das PDF ist oft noch nicht bereit.
      try {
        const mail = await sendGiftInvoiceMail(supabase, { id: order.id }, { auto: true, pdfAttempts: 2 });
        logStep("Gift invoice mail", { orderNumber: order.order_number, status: mail.status, detail: mail.status === "sent" ? mail.invoice_number : "message" in mail ? mail.message : undefined });
        if (mail.status === "failed" && mail.exhausted) {
          await sendOperatorAlert(`Geschenkkorb ${order.order_number}: Rechnungsmail nicht zugestellt`, `<p>${esc(mail.message)}</p><p>Es gibt keinen weiteren automatischen Versuch. Bitte die Rechnung von Hand an den Kunden schicken.</p>`);
        }
      } catch (e) {
        logStep("Gift invoice mail failed (non-fatal, Sweep wiederholt)", { error: e instanceof Error ? e.message : String(e) });
      }
    } else if (inv.outcome === "not_online") {
      logStep("Gift order not paid online, no invoice", { orderNumber: order.order_number });
    } else if (inv.outcome === "claimed_elsewhere") {
      logStep("Gift invoice already claimed/created, skipping", { orderNumber: order.order_number });
    } else if (inv.outcome === "no_vat_split") {
      await sendOperatorAlert(
        `Geschenkkorb ${order.order_number}: Rechnung manuell erstellen`,
        "<p>Keine Steuer-Aufteilung (7 %/19 %) am Korb hinterlegt (Steuerberater). Rechnung wurde NICHT automatisch erzeugt.</p>",
      );
    } else {
      logStep("Gift invoice failed (non-fatal, Sweep wiederholt)", { error: inv.error });
      await sendOperatorAlert(`Geschenkkorb ${order.order_number}: Rechnung fehlgeschlagen`, `<p>${esc(inv.error)}</p><p>Der Ablauf-Sweep versucht es bis zu 3-mal erneut.</p>`);
    }
  }
}

/**
 * Mischbestellung (Catering-Session mit gift_order_id): nach der Catering-Verarbeitung die verknüpfte Korb-Bestellung bestätigen.
 * Wiederverwendet handleGiftPayment (Bestand, Status paid, Mail, zweite Rechnung); idempotent über dessen Status/Marker.
 */
async function handleGiftInCateringPayment(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  session: Stripe.Checkout.Session,
  cateringOrderNumber: string,
  metadata: Record<string, string>,
) {
  const giftOrderId = metadata.gift_order_id;
  const { data: cat, error: catErr } = await supabase
    .from("catering_orders").select("total_amount, payment_status").eq("order_number", cateringOrderNumber).maybeSingle();
  if (catErr) throw new GiftRetryError(`catering order lookup failed: ${catErr.message}`);
  const { data: gift, error: giftErr } = await supabase
    .from("gift_orders").select("handover, catering_order_number, total_cents, order_number").eq("id", giftOrderId).maybeSingle();
  if (giftErr) throw new GiftRetryError(`gift order lookup failed: ${giftErr.message}`);
  if (!cat || !gift || !giftLinkedToCatering(gift, cateringOrderNumber)) {
    logStep("ERROR: mixed order link broken", { cateringOrderNumber, giftOrderId, hasCatering: !!cat, hasGift: !!gift });
    await sendOperatorAlert(
      `Mischbestellung ${cateringOrderNumber}: Verknüpfung fehlerhaft`,
      `<p>Zahlung eingegangen (Session ${esc(session.id)}), aber Catering-Bestellung und Geschenkkorb-Bestellung <code>${esc(giftOrderId)}</code> sind nicht korrekt verknüpft. Korb NICHT bestätigt. Bitte in Stripe prüfen.</p>`,
    );
    return;
  }
  if (cat.payment_status !== "paid") {
    // Catering-Verarbeitung nicht durchgelaufen (z. B. DB-Fehler): Stripe wiederholt, beide Teile werden idempotent nachgeholt
    throw new GiftRetryError(`catering order ${cateringOrderNumber} not marked paid yet`);
  }
  await handleGiftPayment(supabase, session, metadata, computeExpectedMixedAmount(Number(cat.total_amount), gift.total_cents));
}

/** Billie (unpaid bei 'completed'): Hold der verknüpften Korb-Bestellung bis Ende des Catering-Tages verlängern. */
async function extendGiftHoldForAsync(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  session: Stripe.Checkout.Session,
) {
  const giftOrderId = session.metadata?.gift_order_id;
  if (!giftOrderId) return;
  const { data: g, error: gErr } = await supabase.from("gift_orders").select("handover_date, status").eq("id", giftOrderId).maybeSingle();
  if (gErr) throw new GiftRetryError(`gift order lookup failed: ${gErr.message}`);
  if (!g || g.status !== "pending") return;
  const { data: holds, error: hErr } = await supabase.from("gift_stock_holds").select("expires_at").eq("order_id", giftOrderId).eq("status", "held");
  if (hErr) throw new GiftRetryError(`gift holds lookup failed: ${hErr.message}`);
  const earliest = (holds ?? []).map((h: { expires_at: string }) => h.expires_at).sort()[0] ?? null;
  const until = asyncHoldExtensionUntil(session.metadata, session.payment_status, g.handover_date, earliest);
  if (!until) return;
  const { error: uErr } = await supabase.from("gift_stock_holds").update({ expires_at: until.toISOString() }).eq("order_id", giftOrderId).eq("status", "held");
  if (uErr) throw new GiftRetryError(`gift hold extend failed: ${uErr.message}`);
  logStep("Gift hold extended for async payment", { giftOrderId, until: until.toISOString() });
}

/** Session abgelaufen / Async-Zahlung fehlgeschlagen: Hold freigeben und offene Bestellung beenden (nie eine bezahlte). */
async function handleGiftSessionEnded(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  session: Stripe.Checkout.Session,
  newStatus: "expired" | "cancelled",
) {
  const giftOrderId = session.metadata?.gift_order_id;
  if (!giftOrderId) return;
  const { data: updated, error } = await supabase
    .from("gift_orders")
    .update({ status: newStatus, ...(newStatus === "cancelled" ? { cancelled_at: new Date().toISOString() } : {}) })
    .eq("id", giftOrderId)
    .eq("status", "pending")
    .select("id");
  if (error) throw new GiftRetryError(`gift order status update failed: ${error.message}`);
  if (updated && updated.length > 0) {
    const { error: relErr } = await supabase.rpc("gift_release_stock", { p_order_id: giftOrderId });
    if (relErr) throw new GiftRetryError(`gift_release_stock failed: ${relErr.message}`);
    logStep("Gift order ended, stock released", { giftOrderId, newStatus });
  } else {
    logStep("Gift order not pending (already paid/ended), nothing to release", { giftOrderId });
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ASYNC PAYMENT FAILED (SEPA-Lastschrift etc.)
//
// Spiegelt einen fehlgeschlagenen asynchronen Zahlungsversuch. Ein 'failed'-
// Status wird NUR dort gesetzt, wo das jeweilige Schema diesen Wert kennt:
//   • v2_payments.status            → Enum enthält 'failed'
//   • catering_orders.payment_status → freies Text-Feld (kein CHECK)
// Tabellen ohne 'failed'-Wert (event_payments, event_bookings, vouchers) werden
// bewusst NICHT im Status verändert (kein ungültiger Enum-Wert), sondern nur per
// activity_log/Operator-Alert gespiegelt. Ein fehlgeschlagener SEPA-Versuch kann
// vom Kunden i.d.R. erneut angestoßen werden.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function processCheckoutFailed(
  supabase: ReturnType<typeof createClient>,
  session: Stripe.Checkout.Session,
) {
  const metadata = session.metadata || {};
  const sessId = session.id;
  const piId = (session.payment_intent as string) || null;

  logStep("Async payment FAILED", {
    sessionId: sessId,
    paymentStatus: session.payment_status,
    metadata: metadatenFuerProtokoll(metadata),
  });

  const reflected: string[] = [];

  // 0) Geschenkkorb: Hold freigeben, Bestellung stornieren (kein Eintrag in den übrigen Tabellen)
  if (isGiftSessionMetadata(metadata) || shouldHandleGiftInCatering(metadata)) {
    await handleGiftSessionEnded(supabase, session, "cancelled");
    reflected.push(`gift_orders:${metadata.gift_order_id}`);
  }

  // 1) v2_payments (Angebot / Multi-Option / Prepayment / Balance) — Enum kennt 'failed'.
  //    Falls für diese Session bereits eine Zeile existiert (i.d.R. wird sie erst
  //    bei Erfolg angelegt) und noch nicht bezahlt/erstattet ist → 'failed'.
  {
    const { data: rows } = await supabase
      .from("v2_payments")
      .select("id, status, event_id, notes")
      .eq("stripe_checkout_session_id", sessId);
    for (const row of rows ?? []) {
      if (row.status === "paid" || row.status === "refunded") continue;
      await supabase
        .from("v2_payments")
        .update({
          status: "failed",
          notes: appendNote(row.notes, `Async/SEPA payment failed (session ${sessId})`),
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      reflected.push(`v2_payments:${row.id}`);
      if (row.event_id) {
        await logActivity(supabase, {
          entity_type: "event_inquiry",
          entity_id: row.event_id,
          action: "async_payment_failed",
          description: `Asynchrone Zahlung fehlgeschlagen (Session ${sessId})`,
          metadata: { stripe_session_id: sessId, stripe_payment_intent: piId },
        });
      }
    }
  }

  // 2) catering_orders — payment_status ist freies Text-Feld (kein 'paid' überschreiben)
  if (metadata.order_type === "catering" && metadata.order_number) {
    const { data: order } = await supabase
      .from("catering_orders")
      .select("id, payment_status")
      .eq("order_number", metadata.order_number)
      .maybeSingle();
    if (order && order.payment_status !== "paid" && order.payment_status !== "refunded") {
      await supabase
        .from("catering_orders")
        .update({ payment_status: "failed" })
        .eq("id", order.id);
      reflected.push(`catering_orders:${order.id}`);
      await logActivity(supabase, {
        entity_type: "catering_order",
        entity_id: order.id,
        action: "async_payment_failed",
        description: `Asynchrone Zahlung fehlgeschlagen (Session ${sessId})`,
        metadata: { stripe_session_id: sessId, stripe_payment_intent: piId },
      });
    }
  }

  if (reflected.length === 0) {
    // event_payments/maestro, event_bookings, vouchers: kein 'failed'-Status im
    // Schema → nur protokolliert. (Siehe Banner-Kommentar oben.)
    logStep("Async fail: no 'failed'-capable status for this path, logged only", { metadata: metadatenFuerProtokoll(metadata) });
  }

  // Operator-Benachrichtigung über bestehenden Resend-Mechanismus.
  await sendOperatorAlert(
    `Zahlung fehlgeschlagen (SEPA/async) · Session ${sessId}`,
    `<p>Eine asynchrone Zahlung ist fehlgeschlagen.</p>
     <ul>
       <li><strong>Session:</strong> ${esc(sessId)}</li>
       <li><strong>PaymentIntent:</strong> ${esc(piId ?? "—")}</li>
       <li><strong>Metadata:</strong> ${esc(JSON.stringify(metadatenFuerProtokoll(metadata)))}</li>
       <li><strong>Reflektiert in:</strong> ${esc(reflected.join(", ") || "nur Log")}</li>
     </ul>`,
  );

  // TODO(A3): Dedizierte Kunden-Benachrichtigung bei fehlgeschlagener Zahlung.
  // Im bestehenden Code existiert KEIN Kunden-Fehlschlag-Mailer
  // (send-payment-confirmation-v2 ist ausschließlich für Erfolg gedacht).
  // Bewusst NICHT erfunden – bei Bedarf eigene Function/Template ergänzen.

  logStep("Async payment failed processing complete", { sessId, reflected });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Shared Helpers für Async-Fail / Refund / Dispute
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** Hängt eine zeitgestempelte Notizzeile an ein bestehendes notes-Feld an. */
function appendNote(existing: string | null | undefined, addition: string): string {
  const line = `[${new Date().toISOString()}] ${addition}`;
  return existing ? `${existing}\n${line}` : line;
}

/** Operator-Alert per Resend (nutzt denselben Mechanismus wie der Prepayment-Pfad). */
async function sendOperatorAlert(subject: string, html: string) {
  try {
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) {
      logStep("RESEND_API_KEY missing, skipping operator alert (non-fatal)");
      return;
    }
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}` },
      body: JSON.stringify({
        from: "STORIA Events <info@events-storia.de>",
        to: ["info@events-storia.de"],
        subject,
        html,
      }),
    });
    logStep("Operator alert sent", { subject });
  } catch (e) {
    logStep("Operator alert failed (non-fatal)", { error: e instanceof Error ? e.message : String(e) });
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// CHARGE REFUNDED
//
// Spiegelt eine Stripe-Rückerstattung in Maestro. Refunds sind nicht an die
// Checkout-Metadata gebunden → das Matching erfolgt über den PaymentIntent
// (charge.payment_intent), der in allen Zahlungstabellen als
// stripe_payment_intent_id gespeichert ist.
//   • Vollständige Rückerstattung → Status 'refunded' (bzw. catering: 'refunded')
//   • Teilweise Rückerstattung   → v2_payments/event_payments: kein passender
//     Enum-Wert ⇒ nur Notiz + Log; catering/event_bookings: 'partial'.
// Idempotent: bereits 'refunded' markierte Zeilen werden übersprungen.
//
// LexOffice-Storno: void-lexoffice-invoice EXISTIERT, ist aber admin-auth-gated
// (requireAuth erwartet ein User-JWT) und daher NICHT aus dem Service-Role-
// Webhook-Kontext aufrufbar (würde 403 liefern). Deshalb hier bewusst KEIN
// Auto-Storno; die nötigen IDs werden geloggt/gemailt (siehe TODO unten).
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function handleChargeRefunded(
  supabase: ReturnType<typeof createClient>,
  charge: Stripe.Charge,
) {
  const piId = (charge.payment_intent as string) || null;
  const amount = charge.amount ?? 0;
  const amountRefunded = charge.amount_refunded ?? 0;
  const fully = amount > 0 && amountRefunded >= amount;
  const partialStatus = fully ? "refunded" : "partial";

  logStep("Charge refunded", {
    chargeId: charge.id,
    paymentIntent: piId,
    amount,
    amountRefunded,
    fully,
  });

  if (!piId) {
    logStep("Charge without payment_intent – cannot map to a payment, logged only", { chargeId: charge.id });
    return;
  }

  const note = `Stripe refund ${fully ? "(voll)" : "(teilweise)"}: ${formatEUR(amountRefunded / 100)} von ${formatEUR(amount / 100)} (charge ${charge.id})`;
  const reflected: string[] = [];
  const lexofficeToVoid: Array<{ orderId: string; voucherId: string }> = [];

  // v2_payments (Enum kennt 'refunded'; kein 'partial')
  {
    const { data: rows } = await supabase
      .from("v2_payments")
      .select("id, status, event_id, notes, lexoffice_invoice_id")
      .eq("stripe_payment_intent_id", piId);
    for (const row of rows ?? []) {
      if (row.status === "refunded") continue; // idempotent
      const update: Record<string, unknown> = {
        notes: appendNote(row.notes, note),
        updated_at: new Date().toISOString(),
      };
      if (fully) update.status = "refunded"; // Teil-Refund: kein Enum-Wert → nur Notiz
      await supabase.from("v2_payments").update(update).eq("id", row.id);
      reflected.push(`v2_payments:${row.id}`);
      if (row.event_id) {
        await logActivity(supabase, {
          entity_type: "event_inquiry",
          entity_id: row.event_id,
          action: fully ? "payment_refunded" : "payment_partially_refunded",
          description: note,
          metadata: {
            stripe_charge_id: charge.id,
            stripe_payment_intent: piId,
            amount_refunded_cents: amountRefunded,
          },
        });
        if (fully && row.lexoffice_invoice_id) {
          lexofficeToVoid.push({ orderId: row.event_id, voucherId: row.lexoffice_invoice_id });
        }
      }
    }
  }

  // event_payments / Maestro (Enum kennt 'refunded', kein 'partial'/'failed')
  {
    const { data: rows } = await supabase
      .from("event_payments")
      .select("id, status")
      .eq("stripe_payment_intent_id", piId);
    for (const row of rows ?? []) {
      if (row.status === "refunded") continue;
      if (fully) {
        await supabase
          .from("event_payments")
          .update({ status: "refunded", updated_at: new Date().toISOString() })
          .eq("id", row.id);
        reflected.push(`event_payments:${row.id}`);
      }
    }
  }

  // catering_orders (payment_status freies Text-Feld → 'refunded' / 'partial')
  {
    const { data: rows } = await supabase
      .from("catering_orders")
      .select("id, payment_status")
      .eq("stripe_payment_intent_id", piId);
    for (const row of rows ?? []) {
      if (row.payment_status === "refunded") continue;
      await supabase.from("catering_orders").update({ payment_status: partialStatus }).eq("id", row.id);
      reflected.push(`catering_orders:${row.id}`);
      await logActivity(supabase, {
        entity_type: "catering_order",
        entity_id: row.id,
        action: fully ? "payment_refunded" : "payment_partially_refunded",
        description: note,
        metadata: { stripe_charge_id: charge.id, amount_refunded_cents: amountRefunded },
      });
    }
  }

  // event_bookings (CHECK-Enum kennt 'refunded' und 'partial')
  {
    const { data: rows } = await supabase
      .from("event_bookings")
      .select("id, payment_status")
      .eq("stripe_payment_intent_id", piId);
    for (const row of rows ?? []) {
      if (row.payment_status === "refunded") continue;
      await supabase.from("event_bookings").update({ payment_status: partialStatus }).eq("id", row.id);
      reflected.push(`event_bookings:${row.id}`);
    }
  }

  // gift_orders (Geschenkkorb): volle Erstattung -> Status 'refunded' (nur bezahlte/bereite/übergebene Bestellungen),
  // Teil-Erstattung nur als Notiz. Bestand wird NICHT automatisch zurückgebucht (Admin: "Bestand wieder einbuchen").
  {
    const { data: rows } = await supabase
      .from("gift_orders")
      .select("id, status, internal_note, order_number")
      .eq("stripe_payment_intent_id", piId);
    for (const row of rows ?? []) {
      if (row.status === "refunded") continue; // idempotent
      const update: Record<string, unknown> = { internal_note: appendNote(row.internal_note, note) };
      if (fully && ["paid", "ready", "handed_over"].includes(row.status)) update.status = "refunded";
      const { error: gErr } = await supabase.from("gift_orders").update(update).eq("id", row.id);
      if (gErr) throw new GiftRetryError(`gift order refund mirror failed: ${gErr.message}`); // -> HTTP 500, Stripe wiederholt
      reflected.push(`gift_orders:${row.id}`);
    }
  }

  // TODO(A3): LexOffice-Storno anstoßen. void-lexoffice-invoice existiert, ist
  // aber admin-auth-gated und daher nicht aus dem Webhook (Service-Role) aufrufbar.
  // Optionen: (a) void-lexoffice-invoice um einen service-role-tauglichen,
  // signaturgeschützten Pfad erweitern, oder (b) Admin storniert manuell anhand
  // der hier geloggten orderId/voucherId. Bewusst nicht selbst implementiert.
  if (lexofficeToVoid.length > 0) {
    logStep("TODO: LexOffice void required (admin/manual) — void-lexoffice-invoice is admin-auth-gated", { lexofficeToVoid });
  }

  await sendOperatorAlert(
    `Refund eingegangen: ${formatEUR(amountRefunded / 100)} (charge ${charge.id})`,
    `<p>Stripe hat eine Rückerstattung gemeldet.</p>
     <ul>
       <li><strong>Charge:</strong> ${esc(charge.id)}</li>
       <li><strong>PaymentIntent:</strong> ${esc(piId)}</li>
       <li><strong>Erstattet:</strong> ${formatEUR(amountRefunded / 100)} / ${formatEUR(amount / 100)} ${fully ? "(voll)" : "(teilweise)"}</li>
       <li><strong>Reflektiert in:</strong> ${esc(reflected.join(", ") || "nichts gefunden")}</li>
       ${lexofficeToVoid.length ? `<li><strong>LexOffice-Storno nötig (manuell):</strong> ${esc(JSON.stringify(lexofficeToVoid))}</li>` : ""}
     </ul>`,
  );

  logStep("Charge refund processing complete", { chargeId: charge.id, reflected });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// CHARGE DISPUTE CREATED (Chargeback)
//
// Bewusste konservative Annahme: Ein Dispute ist noch KEIN endgültiger Verlust,
// und das v2_payment_status-Enum kennt keinen 'disputed'-Wert. Um Downstream-
// Views (die 'paid' als vereinnahmt werten) nicht zu verfälschen, wird der
// Zahlungsstatus NICHT verändert. Der Dispute wird per notes + activity_log +
// Operator-Alert gespiegelt, damit das Team fristgerecht reagieren kann.
// LexOffice-Reaktion (Storno/Gutschrift) bleibt bewusst manuell.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function handleChargeDisputeCreated(
  supabase: ReturnType<typeof createClient>,
  dispute: Stripe.Dispute,
) {
  const piId = (dispute.payment_intent as string) || null;
  const chargeId = (dispute.charge as string) || null;

  logStep("Charge dispute created", {
    disputeId: dispute.id,
    charge: chargeId,
    paymentIntent: piId,
    reason: dispute.reason,
    status: dispute.status,
    amount: dispute.amount,
  });

  const note = `Stripe DISPUTE eröffnet (${dispute.reason}, Status ${dispute.status}): ${formatEUR((dispute.amount ?? 0) / 100)} — dispute ${dispute.id}`;
  const reflected: string[] = [];

  if (piId) {
    const { data: rows } = await supabase
      .from("v2_payments")
      .select("id, event_id, notes")
      .eq("stripe_payment_intent_id", piId);
    for (const row of rows ?? []) {
      await supabase
        .from("v2_payments")
        .update({ notes: appendNote(row.notes, note), updated_at: new Date().toISOString() })
        .eq("id", row.id);
      reflected.push(`v2_payments:${row.id}`);
      if (row.event_id) {
        await logActivity(supabase, {
          entity_type: "event_inquiry",
          entity_id: row.event_id,
          action: "payment_disputed",
          description: note,
          metadata: {
            dispute_id: dispute.id,
            stripe_charge_id: chargeId,
            reason: dispute.reason,
            status: dispute.status,
          },
        });
      }
    }
  }

  // gift_orders: nur Notiz (Dispute ≠ Verlust, Status bleibt)
  if (piId) {
    const { data: rows } = await supabase.from("gift_orders").select("id, internal_note").eq("stripe_payment_intent_id", piId);
    for (const row of rows ?? []) {
      const { error: gErr } = await supabase.from("gift_orders").update({ internal_note: appendNote(row.internal_note, note) }).eq("id", row.id);
      if (gErr) throw new GiftRetryError(`gift order dispute note failed: ${gErr.message}`);
      reflected.push(`gift_orders:${row.id}`);
    }
  }

  // TODO(A3): LexOffice-Reaktion auf Dispute bewusst NICHT automatisiert
  // (void-lexoffice-invoice admin-auth-gated; Dispute ≠ Verlust). Team entscheidet.

  await sendOperatorAlert(
    `⚠️ Zahlungs-Dispute eröffnet (${dispute.reason})`,
    `<p>Für eine Zahlung wurde ein Dispute/Chargeback eröffnet.</p>
     <ul>
       <li><strong>Dispute:</strong> ${esc(dispute.id)}</li>
       <li><strong>Charge:</strong> ${esc(chargeId ?? "—")}</li>
       <li><strong>PaymentIntent:</strong> ${esc(piId ?? "—")}</li>
       <li><strong>Grund:</strong> ${esc(dispute.reason ?? "—")}</li>
       <li><strong>Status:</strong> ${esc(dispute.status ?? "—")}</li>
       <li><strong>Betrag:</strong> ${formatEUR((dispute.amount ?? 0) / 100)}</li>
       <li><strong>Reflektiert in:</strong> ${esc(reflected.join(", ") || "nichts gefunden")}</li>
     </ul>
     <p>Bitte Fristen in Stripe beachten und ggf. Beweise einreichen.</p>`,
  );

  logStep("Dispute processing complete", { disputeId: dispute.id, reflected });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// CATERING ORDER: Update status + LexOffice + notifications
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// deno-lint-ignore no-explicit-any
async function handleCateringPayment(
  supabase: any,
  session: Stripe.Checkout.Session,
  orderNumber: string,
  metadata: Record<string, string>
) {
  logStep("Processing catering payment", { orderNumber });

  // 1. Fetch order from DB
  const { data: order, error: orderError } = await supabase
    .from("catering_orders")
    .select("*")
    .eq("order_number", orderNumber)
    .single();

  if (orderError || !order) {
    logStep("ERROR: Catering order not found", { orderNumber, error: orderError?.message });
    return;
  }

  // 2. Check if already processed (idempotency)
  if (order.payment_status === "paid") {
    logStep("Order already marked as paid, skipping", { orderNumber });
    // Zweite, abweichende Zahlung für dieselbe Bestellung = Doppelzahlung: nicht still überspringen, Betreiber alarmieren
    await alertIfDoublePayment(order, session, orderNumber, {
      report: (message) => reportEdgeError({ source: "edge:handle-stripe-webhook", severity: "critical", message }),
      alert: sendOperatorAlert,
      esc,
    });
    return;
  }

  // 2b. Storniert oder Betrag weicht ab: NICHT bestätigen (keine stille Wiederbelebung), Betreiber alarmieren, Zahlung protokollieren
  const guard = checkPaymentMatchesOrder(order, session, !!metadata.gift_order_id);
  if (!guard.ok) {
    logStep("ERROR: payment does not match order, NOT confirming", { orderNumber, reason: guard.reason, detail: guard.detail });
    reportEdgeError({
      source: "edge:handle-stripe-webhook", severity: "critical",
      message: `payment_order_mismatch:${guard.reason} order=${orderNumber} session=${session.id} ${guard.detail}`,
    });
    await sendOperatorAlert(
      `Zahlung ohne passende Bestellung: ${orderNumber}`,
      `<p>Stripe-Zahlung (Session ${esc(session.id)}) für Bestellung ${esc(orderNumber)} eingegangen, aber ${esc(guard.detail)}. Die Bestellung wurde NICHT bestätigt. Bitte prüfen und ggf. zurückerstatten oder manuell bestätigen.</p>`,
    );
    return;
  }

  // 3. Update payment status + stripe reference
  const { error: updateError } = await supabase
    .from("catering_orders")
    .update({
      payment_status: "paid",
      status: "confirmed",
      stripe_payment_intent_id: session.payment_intent as string || null,
    })
    .eq("id", order.id);

  if (updateError) {
    logStep("ERROR: Failed to update payment status", { error: updateError.message });
    return;
  }

  logStep("Payment status updated to paid", { orderId: order.id });

  // 4. Log activity
  await logActivity(supabase, {
    entity_type: "catering_order",
    entity_id: order.id,
    action: "payment_confirmed",
    description: `Stripe-Zahlung bestätigt: ${formatEUR(order.total_amount)} (Session: ${session.id})`,
    metadata: {
      stripe_session_id: session.id,
      payment_intent: session.payment_intent,
      amount: order.total_amount,
    },
  });

  // 5. Create LexOffice invoice (fire-and-forget, non-blocking)
  let lexofficeDocumentId: string | null = null;
  const lexofficePayload = buildLexofficePayload(order, metadata);
  try {
    const lexResponse = await fetch(
      `${Deno.env.get("SUPABASE_URL")}/functions/v1/create-lexoffice-invoice`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify(lexofficePayload),
      }
    );

    if (lexResponse.ok) {
      const lexResult = await lexResponse.json();
      lexofficeDocumentId = lexResult.documentId || null;
      if (lexofficeDocumentId) {
        logStep("LexOffice invoice created", {
          invoiceId: lexofficeDocumentId,
          documentType: lexResult.documentType,
        });
      } else {
        logStep("LexOffice response OK but no documentId (non-fatal)", { result: lexResult });
      }
    } else {
      const errText = await lexResponse.text();
      logStep("LexOffice invoice failed (non-fatal)", { status: lexResponse.status, error: errText });
    }
  } catch (lexErr) {
    logStep("LexOffice error (non-fatal)", {
      error: lexErr instanceof Error ? lexErr.message : String(lexErr),
    });
  }

  // 6. Fetch invoice PDF from LexOffice and email it (non-blocking)
  if (lexofficeDocumentId) {
    await sendInvoicePdfByEmail(lexofficeDocumentId, order);
  } else {
    logStep("Skipping invoice PDF email – no LexOffice document ID");
  }

  // 7. Send notification emails (fire-and-forget)
  const notificationPayload = buildNotificationPayload(order);
  try {
    const notifResponse = await fetch(
      `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-order-notification`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify(notificationPayload),
      }
    );

    if (notifResponse.ok) {
      logStep("Order notification sent");
    } else {
      const errText = await notifResponse.text();
      logStep("Order notification failed (non-fatal)", { error: errText });
    }
  } catch (notifErr) {
    logStep("Notification error (non-fatal)", {
      error: notifErr instanceof Error ? notifErr.message : String(notifErr),
    });
  }

  logStep("Catering payment processing complete", { orderNumber, orderId: order.id });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// EVENT OFFER PAYMENT (from payment links)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// deno-lint-ignore no-explicit-any
async function handleEventOfferPayment(
  supabase: any,
  _stripe: Stripe,
  session: Stripe.Checkout.Session,
  metadata: Record<string, string>
) {
  const optionId = metadata.option_id;
  const inquiryId = metadata.inquiry_id;
  const paymentType = metadata.payment_type as 'full' | 'deposit' | undefined;
  const totalAmount = metadata.total_amount ? parseFloat(metadata.total_amount) : null;
  const amountPaid = session.amount_total ? session.amount_total / 100 : null;

  logStep("Processing event offer payment", { optionId, inquiryId, paymentType, amountPaid });

  // paid_amount + remaining_amount aktualisieren (für Anzahlungs-Flow)
  if (inquiryId && amountPaid !== null) {
    const updatePayment: Record<string, unknown> = {
      paid_amount: amountPaid,
      payment_type: paymentType || 'full',
    };
    if (paymentType === 'deposit' && totalAmount !== null) {
      updatePayment.remaining_amount = totalAmount - amountPaid;
    } else {
      updatePayment.remaining_amount = 0;
    }
    await supabase
      .from('event_inquiries')
      .update(updatePayment)
      .eq('id', inquiryId);
    logStep("Paid amount updated", updatePayment);
  }

  // Inline payment processing (no more Edge→Edge HTTP call)
  await processEventOfferPaymentInline(supabase, session, optionId, inquiryId);
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// INLINE OFFER PAYMENT PROCESSING (replaces handle-offer-payment HTTP call)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// deno-lint-ignore no-explicit-any
async function processEventOfferPaymentInline(
  supabase: any,
  session: Stripe.Checkout.Session,
  optionId: string,
  inquiryId: string | undefined,
) {
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!optionId || !UUID_RE.test(optionId)) {
    logStep("Invalid optionId, skipping inline payment", { optionId });
    return;
  }

  // Lookup option (supports both v2 UUID and legacy source_option_id)
  const { data: option, error: optErr } = await supabase
    .from("v2_offer_options")
    .select("id, event_id, package_id, label, guest_count, menu_selection, amount_total, stripe_payment_link_id, source_option_id, offer_mode, packages(package_type)")
    .or(`id.eq.${optionId},source_option_id.eq.${optionId}`)
    .maybeSingle();

  if (optErr || !option) {
    logStep("v2_offer_option not found for inline processing", { optionId, error: optErr?.message });
    return;
  }

  // Idempotency: already processed?
  const { data: existingPayment } = await supabase
    .from("v2_payments")
    .select("id, event_id")
    .eq("source_offer_option_id", option.id)
    .maybeSingle();

  if (existingPayment) {
    logStep("v2_payment already exists (idempotent)", { paymentId: existingPayment.id });
    return;
  }

  // Load v2_event
  const { data: ev, error: evErr } = await supabase
    .from("v2_events")
    .select("id, customer_id, date, time_from, event_time, booking_number, status")
    .eq("id", option.event_id)
    .single();

  if (evErr || !ev) {
    logStep("v2_event not found", { eventId: option.event_id });
    return;
  }

  // Load customer
  const { data: customer, error: custErr } = await supabase
    .from("v2_customers")
    .select("id, name, email, company, phone")
    .eq("id", ev.customer_id)
    .single();

  if (custErr || !customer) {
    logStep("v2_customer not found", { customerId: ev.customer_id });
    return;
  }

  // Insert v2_payments
  const sessionAmountCents = typeof session.amount_total === "number" ? session.amount_total : null;
  const fullAmountCents = Math.round(option.amount_total * 100);
  const amountCents = sessionAmountCents && sessionAmountCents > 0 ? sessionAmountCents : fullAmountCents;
  const metaPaymentType = (session.metadata?.payment_type as string | undefined)?.toLowerCase();
  const paymentType: "full" | "deposit" =
    metaPaymentType === "deposit" || metaPaymentType === "full"
      ? (metaPaymentType as "full" | "deposit")
      : amountCents < fullAmountCents - 1
        ? "deposit"
        : "full";
  const { data: paymentData, error: payErr } = await supabase
    .from("v2_payments")
    .insert({
      event_id: ev.id,
      amount_cents: amountCents,
      payment_type: paymentType,
      status: "paid",
      stripe_checkout_session_id: session.id,
      stripe_payment_intent_id: session.payment_intent as string,
      paid_at: new Date().toISOString(),
      paid_via: "stripe_checkout",
      source_offer_option_id: option.id,
    })
    .select()
    .single();

  if (payErr) {
    if (payErr.code === "23505") {
      logStep("v2_payment unique violation (race), already exists");
      return;
    }
    logStep("Failed to create v2_payment", { error: payErr.message });
    return;
  }

  // Generate booking number if missing
  let bookingNumber = ev.booking_number;
  if (!bookingNumber) {
    const currentYear = new Date().getFullYear();
    const { data: seqNum, error: seqErr } = await supabase.rpc('get_next_order_number', {
      p_prefix: 'EVT', p_year: currentYear,
    });
    bookingNumber = seqErr
      ? `EVT-${currentYear}-${Date.now().toString().slice(-4)}`
      : `EVT-${currentYear}-${String(seqNum).padStart(4, '0')}`;
  }

  // Promote event. v2_event_status has no 'confirmed' value, so we keep
  // 'paid' for both full and deposit payments. The open balance is derived
  // from v2_events.amount_total minus the sum of v2_payments. We track the
  // deposit case in offer_phase so the UI can distinguish "Anzahlung" from
  // "voll bezahlt".
  await supabase
    .from("v2_events")
    .update({
      status: "paid",
      offer_phase: paymentType === "deposit" ? "deposit_paid" : "paid",
      booking_number: bookingNumber,
      package_id: option.package_id,
      menu_selection: option.menu_selection,
      guest_count: option.guest_count,
      amount_total: option.amount_total,
      status_changed_at: new Date().toISOString(),
    })
    .eq("id", ev.id);

  logStep("v2_event promoted", { eventId: ev.id, bookingNumber, paymentType });

  // Mark chosen option + deactivate siblings
  await supabase
    .from("v2_offer_options")
    .update({ is_chosen: true, chosen_at: new Date().toISOString() })
    .eq("id", option.id);

  await supabase
    .from("v2_offer_options")
    .update({ is_active: false })
    .eq("event_id", ev.id)
    .neq("id", option.id);

  // Create LexOffice invoice (non-fatal)
  try {
    const lexofficePayload = {
      orderId: ev.id,
      orderNumber: bookingNumber,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone || '',
      companyName: customer.company || undefined,
      billingAddress: {
        name: customer.company || customer.name,
        street: '', zip: '', city: '', country: 'DE',
      },
      items: [{
        id: option.package_id || 'offer-package', // kein `event-`-Präfix: Split nur über isEventPackage
        // 70/30 nur für reine Pakete mit Getränken (event und gruppenreisen) ohne Zusatzposten (BMF 22.12.2025,
        // Entscheidung 27.11.2026); Speisen-Pakete und Angebote mit Zusatzposten wie bisher eine 7-%-Zeile
        isEventPackage: shouldSplitOfferAsEventPackage({
          offerMode: option.offer_mode,
          packageType: Array.isArray(option.packages) ? option.packages[0]?.package_type : option.packages?.package_type,
          menuSelection: option.menu_selection,
          packageId: option.package_id,
        }),
        name: `Event-Paket: ${option.label}`,
        quantity: option.guest_count,
        price: option.amount_total / option.guest_count,
      }],
      subtotal: option.amount_total,
      deliveryCost: 0,
      minimumOrderSurcharge: 0,
      grandTotal: option.amount_total,
      isPickup: false,
      documentType: 'invoice',
      isPaid: true,
      desiredDate: ev.date || undefined,
      desiredTime: ev.event_time || ev.time_from || undefined,
      paymentMethod: 'stripe',
      isEventBooking: true,
    };

    const lexRes = await fetch(
      `${Deno.env.get("SUPABASE_URL")}/functions/v1/create-lexoffice-invoice`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify(lexofficePayload),
      }
    );

    if (lexRes.ok) {
      const lexResult = await lexRes.json();
      if (lexResult.invoiceId || lexResult.quotationId) {
        const invoiceId = lexResult.invoiceId || lexResult.quotationId;
        const documentType = lexResult.invoiceId ? 'invoice' : 'quotation';

        await supabase.from("v2_events").update({
          invoice_lexoffice_id: invoiceId,
          invoice_lexoffice_number: lexResult.invoiceNumber || null,
          lexoffice_document_type: documentType,
        }).eq("id", ev.id);

        await supabase.from("v2_payments").update({
          lexoffice_invoice_id: invoiceId,
          lexoffice_invoice_number: lexResult.invoiceNumber || null,
        }).eq("id", paymentData.id);

        logStep("LexOffice invoice created and linked", { invoiceId, documentType });
      }
    } else {
      logStep("LexOffice invoice creation failed (non-fatal)", { status: lexRes.status });
    }
  } catch (lexErr) {
    logStep("LexOffice error (non-fatal)", { error: lexErr instanceof Error ? lexErr.message : String(lexErr) });
  }

  logStep("Event offer payment processed inline", { eventId: ev.id, bookingNumber });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// EVENT BOOKING DIRECT PAYMENT (EVT-BUCHUNG prefix)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// deno-lint-ignore no-explicit-any
async function handleEventBookingPayment(
  supabase: any,
  session: Stripe.Checkout.Session,
  orderNumber: string,
  _metadata: Record<string, string>
) {
  logStep("Processing event booking payment", { orderNumber });

  const { data: booking, error: bookingError } = await supabase
    .from("event_bookings")
    .select("*")
    .eq("booking_number", orderNumber)
    .single();

  if (bookingError || !booking) {
    logStep("ERROR: Event booking not found", { orderNumber, error: bookingError?.message });
    return;
  }

  if (booking.payment_status === "paid") {
    logStep("Event booking already paid, skipping", { orderNumber });
    return;
  }

  const { error: updateError } = await supabase
    .from("event_bookings")
    .update({
      payment_status: "paid",
      status: "confirmed",
      stripe_payment_intent_id: session.payment_intent as string || null,
    })
    .eq("id", booking.id);

  if (updateError) {
    logStep("ERROR: Failed to update event booking", { error: updateError.message });
    return;
  }

  // Seit der Abdichtung (22.11.2026) legt der Server EVT-Buchungen "offen" an; erst die bestätigte Zahlung setzt 'paid'
  // und trägt v2_payments ein (_shared/eventPayment.ts, getestet).
  const marked = await markEventBookingPaid(supabase, booking, session);
  if (!marked.ok) {
    // werfen, damit der Webhook 500 liefert und Stripe erneut zustellt (payment_status der Buchung ist noch nicht 'paid')
    throw new GiftRetryError(`event booking paid-marking failed (${marked.step}): ${marked.message}`);
  }

  logStep("Event booking payment confirmed", { bookingId: booking.id });

  await logActivity(supabase, {
    entity_type: "event_booking",
    entity_id: booking.id,
    action: "payment_confirmed",
    description: `Stripe-Zahlung bestätigt: ${formatEUR(booking.total_amount)}`,
    metadata: { stripe_session_id: session.id },
  });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MAESTRO PAYMENT (Anzahlung / Vorauszahlung)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// deno-lint-ignore no-explicit-any
async function handleMaestroPayment(
  supabase: any,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  metadata: Record<string, string>
) {
  const paymentId = metadata.payment_id;
  const inquiryId = metadata.inquiry_id;
  const paymentType = metadata.payment_type;

  logStep("Processing maestro payment", { paymentId, inquiryId, paymentType });

  // Idempotenz-Check
  const { data: existing } = await supabase
    .from('event_payments')
    .select('id, status')
    .eq('id', paymentId)
    .single();

  if (existing?.status === 'paid') {
    logStep("Maestro payment already marked as paid, skipping", { paymentId });
    return;
  }

  // Zahlungsmethode ermitteln (card, sepa_debit, billie, ...)
  let paidVia = 'unknown';
  try {
    if (session.payment_intent) {
      const pi = await stripe.paymentIntents.retrieve(session.payment_intent as string);
      if (pi.payment_method) {
        const pm = await stripe.paymentMethods.retrieve(pi.payment_method as string);
        paidVia = pm.type;
      }
    }
  } catch (err) {
    logStep("Could not retrieve payment method (non-fatal)", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // event_payments aktualisieren
  const { error: updateError } = await supabase
    .from('event_payments')
    .update({
      status: 'paid',
      paid_at: new Date().toISOString(),
      paid_via: paidVia,
      stripe_payment_intent_id: session.payment_intent as string || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', paymentId);

  if (updateError) {
    logStep("ERROR: Failed to update maestro payment", { error: updateError.message });
    return;
  }

  logStep("Maestro payment marked as paid", { paymentId, paidVia });

  // Activity Log
  await logActivity(supabase, {
    entity_type: 'event_inquiry',
    entity_id: inquiryId,
    action: `maestro_${paymentType}_paid`,
    description: `Zahlung eingegangen: ${formatEUR((session.amount_total || 0) / 100)} via ${paidVia}`,
    metadata: {
      payment_id: paymentId,
      payment_type: paymentType,
      stripe_session_id: session.id,
      stripe_payment_intent: session.payment_intent,
      paid_via: paidVia,
      amount_cents: session.amount_total,
    },
  });

  // ── UStG-konforme Anzahlungs- / Schlussrechnung erzeugen ────────────────
  await triggerInvoiceForPayment(paymentId, inquiryId, paymentType);

  logStep("Maestro payment processing complete", { paymentId, inquiryId });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MULTI-OPTION EVENT PAYMENT (from create-payment-session)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// deno-lint-ignore no-explicit-any
async function handleMultiOptionPayment(
  supabase: any,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  metadata: Record<string, string>
) {
  const inquiryId = metadata.inquiry_id;
  const paymentType = (metadata.payment_type || 'full') as 'full' | 'deposit';
  const totalAmount = metadata.total_amount ? parseFloat(metadata.total_amount) : null;
  const depositPercent = metadata.deposit_percent ? parseFloat(metadata.deposit_percent) : 20;
  const amountPaid = session.amount_total ? session.amount_total / 100 : null;

  let optionQuantities: Array<{ optionId: string; quantity: number }> = [];
  try {
    optionQuantities = JSON.parse(metadata.option_quantities);
  } catch {
    logStep("ERROR: Could not parse option_quantities", { raw: metadata.option_quantities });
    return;
  }

  logStep("Processing multi-option payment", {
    inquiryId, paymentType, amountPaid, totalAmount, options: optionQuantities.length,
  });

  // Idempotenz: Prüfe ob bereits ein v2_payment für diese Inquiry+Session existiert
  const { data: existingPayment } = await supabase
    .from("v2_payments")
    .select("id")
    .eq("event_id", inquiryId)
    .eq("stripe_checkout_session_id", session.id)
    .maybeSingle();

  if (existingPayment) {
    logStep("Multi-option payment already processed (idempotent skip)", { paymentId: existingPayment.id });
    return;
  }

  // paid_amount + remaining_amount auf event_inquiries aktualisieren
  if (amountPaid !== null) {
    const updatePayment: Record<string, unknown> = {
      paid_amount: amountPaid,
      payment_type: paymentType,
    };
    if (paymentType === 'deposit' && totalAmount !== null) {
      updatePayment.remaining_amount = totalAmount - amountPaid;
    } else {
      updatePayment.remaining_amount = 0;
    }
    await supabase
      .from('event_inquiries')
      .update(updatePayment)
      .eq('id', inquiryId);
    logStep("Paid amount updated on inquiry", updatePayment);
  }

  // offer_phase → confirmed, status → confirmed
  await supabase
    .from('event_inquiries')
    .update({
      offer_phase: 'confirmed',
      status: 'confirmed',
      updated_at: new Date().toISOString(),
    } as Record<string, unknown>)
    .eq('id', inquiryId);

  // Mark chosen options with selected_quantity + deactivate non-chosen
  const chosenIds: string[] = [];
  for (const { optionId: oid, quantity } of optionQuantities) {
    if (quantity > 0) {
      chosenIds.push(oid);
      await supabase
        .from('v2_offer_options')
        .update({
          is_chosen: true,
          chosen_at: new Date().toISOString(),
          selected_quantity: quantity,
        })
        .eq('id', oid)
        .eq('event_id', inquiryId);
    }
  }

  // Deactivate non-chosen options
  if (chosenIds.length > 0) {
    const { data: allOpts } = await supabase
      .from('v2_offer_options')
      .select('id')
      .eq('event_id', inquiryId);
    if (allOpts) {
      const deactivateIds = (allOpts as Array<{ id: string }>)
        .map(o => o.id)
        .filter(id => !chosenIds.includes(id));
      for (const did of deactivateIds) {
        await supabase
          .from('v2_offer_options')
          .update({ is_active: false })
          .eq('id', did);
      }
    }
  }

  logStep("Multi-option: marked chosen options", { chosenIds, optionQuantities });

  // v2_payments-Eintrag anlegen
  const amountCents = amountPaid ? Math.round(amountPaid * 100) : (session.amount_total || 0);

  // Zahlungsmethode ermitteln
  let paidVia = 'stripe_checkout';
  try {
    if (session.payment_intent) {
      const pi = await stripe.paymentIntents.retrieve(session.payment_intent as string);
      if (pi.payment_method) {
        const pm = await stripe.paymentMethods.retrieve(pi.payment_method as string);
        paidVia = pm.type || 'stripe_checkout';
      }
    }
  } catch { /* non-fatal */ }

  const { data: insertedPayment, error: paymentInsertError } = await supabase
    .from('v2_payments')
    .insert({
      event_id: inquiryId,
      amount_cents: amountCents,
      payment_type: paymentType,
      status: 'paid',
      stripe_checkout_session_id: session.id,
      stripe_payment_intent_id: (session.payment_intent as string) || null,
      paid_at: new Date().toISOString(),
      paid_via: paidVia,
    })
    .select('id')
    .single();

  if (paymentInsertError) {
    logStep("v2_payments insert error", { error: paymentInsertError.message });
  }
  const insertedPaymentId = insertedPayment?.id as string | undefined;

  // Booking-Nummer generieren falls nötig
  const { data: ev } = await supabase
    .from('v2_events')
    .select('id, booking_number')
    .eq('id', inquiryId)
    .maybeSingle();

  if (ev && !ev.booking_number) {
    const currentYear = new Date().getFullYear();
    const { data: nextNum } = await supabase.rpc('get_next_order_number', {
      p_prefix: 'EVT', p_year: currentYear,
    });
    const bookingNumber = `EVT-${currentYear}-${String(nextNum || 9999).padStart(4, '0')}`;
    await supabase.from('v2_events').update({
      booking_number: bookingNumber,
      status: 'paid',
      offer_phase: 'confirmed',
      updated_at: new Date().toISOString(),
    } as Record<string, unknown>).eq('id', inquiryId);
    logStep("Booking number generated", { bookingNumber });
  }

  // ── LexOffice: bei Anzahlung eine UStG-konforme Anzahlungsrechnung,
  //    bei Vollzahlung eine reguläre Rechnung erzeugen (non-blocking).
  try {
    if (paymentType === 'deposit' && insertedPaymentId) {
      const lexResp = await fetch(
        `${Deno.env.get("SUPABASE_URL")}/functions/v1/create-lexoffice-downpayment-invoice`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({ payment_id: insertedPaymentId }),
        }
      );
      if (lexResp.ok) {
        logStep("LexOffice Anzahlungsrechnung getriggert", { paymentId: insertedPaymentId });
      } else {
        logStep("Anzahlungsrechnung failed (non-fatal)", { status: lexResp.status, body: await lexResp.text() });
      }
    } else {
      const lexResp = await fetch(
        `${Deno.env.get("SUPABASE_URL")}/functions/v1/create-manual-invoice`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({ inquiryId, useSelectedQuantity: true }),
        }
      );
      if (lexResp.ok) {
        logStep("LexOffice Rechnung getriggert (full)", { inquiryId });
      } else {
        logStep("LexOffice Rechnung failed (non-fatal)", { status: lexResp.status });
      }
    }
  } catch (err) {
    logStep("LexOffice invoice error (non-fatal)", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Activity Log
  await logActivity(supabase, {
    entity_type: 'event_inquiry',
    entity_id: inquiryId,
    action: `multi_option_${paymentType}_paid`,
    description: `Multi-Option Zahlung eingegangen: ${formatEUR(amountPaid || 0)} (${optionQuantities.length} Optionen)`,
    metadata: {
      payment_type: paymentType,
      stripe_session_id: session.id,
      stripe_payment_intent: session.payment_intent,
      paid_via: paidVia,
      amount_cents: session.amount_total,
      option_quantities: optionQuantities,
    },
  });

  logStep("Multi-option payment processing complete", { inquiryId });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// INVOICE PDF EMAIL (via LexOffice + Resend)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// deno-lint-ignore no-explicit-any
async function sendInvoicePdfByEmail(documentId: string, order: any) {
  try {
    logStep("Fetching invoice PDF from LexOffice", { documentId });

    // Step c: Fetch PDF via get-lexoffice-document-by-id
    const pdfResponse = await fetch(
      `${Deno.env.get("SUPABASE_URL")}/functions/v1/get-lexoffice-document-by-id`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify({
          voucherId: documentId,
          voucherType: "invoice",
        }),
      }
    );

    if (!pdfResponse.ok) {
      const errText = await pdfResponse.text();
      logStep("Failed to fetch invoice PDF (non-fatal)", { status: pdfResponse.status, error: errText });
      return;
    }

    const pdfResult = await pdfResponse.json();
    const pdfBase64 = pdfResult.pdf;
    const filename = pdfResult.filename || `STORIA_Rechnung_${order.order_number}.pdf`;

    if (!pdfBase64) {
      logStep("No PDF content in response (non-fatal)", { documentId });
      return;
    }

    logStep("Invoice PDF fetched, sending email", { filename, pdfSize: pdfBase64.length });

    // Step d: Send PDF via Resend to customer + STORIA
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      logStep("RESEND_API_KEY not configured, skipping invoice email (non-fatal)");
      return;
    }

    const recipients = [order.customer_email, "info@events-storia.de"].filter(Boolean);
    const subject = `Ihre Rechnung – ${order.order_number} | STORIA Events`;
    const htmlBody = buildInvoiceEmailHtml(order);

    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: "STORIA Events <info@events-storia.de>",
        to: recipients,
        subject,
        html: htmlBody,
        attachments: [
          {
            filename,
            content: pdfBase64,
            content_type: "application/pdf",
          },
        ],
      }),
    });

    if (resendResponse.ok) {
      const resendResult = await resendResponse.json();
      logStep("Invoice PDF email sent successfully", {
        messageId: resendResult.id,
        recipients,
      });
    } else {
      const errText = await resendResponse.text();
      logStep("Invoice PDF email failed (non-fatal)", { status: resendResponse.status, error: errText });
    }
  } catch (err) {
    logStep("Invoice PDF email error (non-fatal)", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// deno-lint-ignore no-explicit-any
function buildInvoiceEmailHtml(order: any): string {
  const customerName = order.customer_name || "Kunde";
  const orderNumber = order.order_number || "";
  const totalFormatted = formatEUR(order.total_amount || 0);

  return `
<!DOCTYPE html>
<html lang="de">
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;background-color:#f7f7f7;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f7f7f7;padding:32px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
        <tr><td style="background-color:#1a1a1a;padding:24px 32px;">
          <h1 style="color:#ffffff;margin:0;font-size:22px;">STORIA Events</h1>
        </td></tr>
        <tr><td style="padding:32px;">
          <h2 style="color:#1a1a1a;margin:0 0 16px;">Ihre Rechnung</h2>
          <p style="color:#333;font-size:15px;line-height:1.6;margin:0 0 16px;">
            Guten Tag ${customerName},
          </p>
          <p style="color:#333;font-size:15px;line-height:1.6;margin:0 0 16px;">
            vielen Dank für Ihre Bestellung <strong>${orderNumber}</strong>.
            Anbei finden Sie Ihre Rechnung über <strong>${totalFormatted}</strong> als PDF-Dokument.
          </p>
          <p style="color:#333;font-size:15px;line-height:1.6;margin:0 0 24px;">
            Bei Fragen stehen wir Ihnen jederzeit gerne zur Verfügung.
          </p>
          <p style="color:#333;font-size:15px;line-height:1.6;margin:0;">
            Herzliche Grüße,<br/>
            <strong>Ihr STORIA Events Team</strong>
          </p>
        </td></tr>
        <tr><td style="background-color:#f0f0f0;padding:16px 32px;font-size:12px;color:#888;text-align:center;">
          STORIA Events · Karlstr. 47a · 80333 München<br/>
          info@events-storia.de · +49 89 51519696
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Helpers
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function formatEUR(amount: number): string {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
  }).format(amount);
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// UStG-Helper: Anzahlungsrechnung bzw. Schlussrechnung triggern
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// ━━━ Gästezahl-Differenz erfassen (Nachberechnung / Storno) ━━━
// Idempotent über stripe_session_id (Unique-Index).
// deno-lint-ignore no-explicit-any
async function recordGuestAdjustment(supabase: any, input: {
  eventId: string;
  paymentId: string | null;
  guestsBefore: number;
  guestsAfter: number;
  pricePerPersonCents: number;
  stripeSessionId: string;
  amountPaidCents: number;
}) {
  const delta = input.guestsAfter - input.guestsBefore;
  if (!delta) return;

  const deltaAmount = delta * (input.pricePerPersonCents || 0);
  const kind = delta > 0
    ? "surcharge"
    : (input.amountPaidCents > 0 ? "refund_due" : "note_only");
  const status = kind === "note_only" ? "waived" : "open";

  const { error } = await supabase.from("v2_guest_adjustments").insert({
    event_id: input.eventId,
    payment_id: input.paymentId,
    guests_before: input.guestsBefore,
    guests_after: input.guestsAfter,
    delta_guests: delta,
    price_per_person_cents: input.pricePerPersonCents || 0,
    delta_amount_cents: deltaAmount,
    kind,
    status,
    stripe_session_id: input.stripeSessionId,
    settled_at: status === "waived" ? new Date().toISOString() : null,
    notes: `Gästezahl bei Stripe angepasst: ${input.guestsBefore} → ${input.guestsAfter}`,
  });

  if (error && !String(error.message).includes("duplicate key")) {
    logStep("guest adjustment insert failed", { error: error.message });
    return;
  }

  await logActivity(supabase, {
    entity_type: "event_inquiry",
    entity_id: input.eventId,
    action: "guest_count_adjustment",
    description:
      `Gästezahl geändert: ${input.guestsBefore} → ${input.guestsAfter} (${delta > 0 ? "+" : ""}${delta}, ${formatEUR(deltaAmount / 100)})`,
    metadata: { kind, status, delta_guests: delta, delta_amount_cents: deltaAmount },
  });
}

async function triggerInvoiceForPayment(
  paymentId: string,
  inquiryId: string,
  paymentType: string,
) {
  try {
    if (paymentType === "deposit" || paymentType === "prepayment") {
      await fetch(
        `${Deno.env.get("SUPABASE_URL")}/functions/v1/create-lexoffice-downpayment-invoice`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({ payment_id: paymentId }),
        },
      );
      logStep("Anzahlungsrechnung getriggert", { paymentId });
    } else if (paymentType === "final") {
      await fetch(
        `${Deno.env.get("SUPABASE_URL")}/functions/v1/create-lexoffice-final-invoice`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({ inquiryId }),
        },
      );
      logStep("Schlussrechnung getriggert", { inquiryId });
    }
  } catch (err) {
    logStep("Invoice trigger error (non-fatal)", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// deno-lint-ignore no-explicit-any
async function logActivity(supabase: any, entry: {
  entity_type: string;
  entity_id: string;
  action: string;
  description?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await supabase.from("activity_logs").insert({
      entity_type: entry.entity_type,
      entity_id: entry.entity_id,
      action: entry.action,
      actor_email: "stripe-webhook@system",
      metadata: {
        ...entry.metadata,
        description: entry.description,
      },
    });
  } catch (err) {
    logStep("Failed to log activity (non-fatal)", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// deno-lint-ignore no-explicit-any
function buildLexofficePayload(order: any, metadata: Record<string, string>) {
  const items = (order.items || []).map((item: { id: string; name: string; quantity: number; price: number }) => ({
    id: item.id,
    name: item.name,
    quantity: item.quantity,
    price: item.price,
  }));
  // Lieferkosten: 7 % als Nebenleistung einer reinen Speisenlieferung, sonst 19 % (_shared/vatRules.ts, Entscheidung 27.11.2026).
  // Mischbestellung (Session trägt gift_order_id): Körbe fahren mit, bleibt 19 %. Gleiche Regel wie das Server-Angebot im Checkout.
  const deliveryTaxRatePercentage = cateringDeliveryVatPercent({
    itemIds: items.map((i: { id: string }) => String(i.id ?? "")),
    hasGiftBaskets: !!metadata?.gift_order_id,
  });

  return {
    orderId: order.id,
    orderNumber: order.order_number,
    customerName: order.customer_name,
    customerEmail: order.customer_email,
    customerPhone: order.customer_phone || "",
    companyName: order.company_name || undefined,
    billingAddress: {
      name: order.billing_name || order.company_name || order.customer_name,
      street: order.billing_street || "",
      zip: order.billing_zip || "",
      city: order.billing_city || "",
      country: order.billing_country || "Deutschland",
    },
    items,
    subtotal: (order.total_amount || 0) - (order.delivery_cost || 0) - (order.minimum_order_surcharge || 0),
    deliveryCost: order.delivery_cost || 0,
    deliveryTaxRatePercentage,
    minimumOrderSurcharge: order.minimum_order_surcharge || 0,
    distanceKm: order.calculated_distance_km || undefined,
    grandTotal: order.total_amount,
    isPickup: order.is_pickup || false,
    documentType: "invoice" as const,
    isPaid: true,
    desiredDate: order.desired_date || undefined,
    desiredTime: order.desired_time || undefined,
    deliveryAddress: !order.is_pickup
      ? [order.delivery_street, `${order.delivery_zip || ""} ${order.delivery_city || ""}`]
          .filter(Boolean)
          .join(", ")
          .trim() || undefined
      : undefined,
    deliveryFloor: order.delivery_floor || undefined,
    hasElevator: order.has_elevator || false,
    notes: order.notes || undefined,
    paymentMethod: "stripe" as const,
    isEventBooking: false,
  };
}

// deno-lint-ignore no-explicit-any
function buildNotificationPayload(order: any) {
  return {
    orderNumber: order.order_number,
    customerName: order.customer_name,
    customerEmail: order.customer_email,
    customerPhone: order.customer_phone || "",
    companyName: order.company_name || undefined,
    deliveryStreet: order.delivery_street,
    deliveryZip: order.delivery_zip,
    deliveryCity: order.delivery_city,
    deliveryFloor: order.delivery_floor,
    hasElevator: order.has_elevator,
    isPickup: order.is_pickup || false,
    desiredDate: order.desired_date,
    desiredTime: order.desired_time,
    notes: order.notes,
    items: order.items || [],
    subtotal: (order.total_amount || 0) - (order.delivery_cost || 0) - (order.minimum_order_surcharge || 0),
    deliveryCost: order.delivery_cost || 0,
    minimumOrderSurcharge: order.minimum_order_surcharge || 0,
    distanceKm: order.calculated_distance_km || undefined,
    grandTotal: order.total_amount,
    billingAddress: {
      name: order.billing_name || order.company_name || order.customer_name,
      street: order.billing_street || "",
      zip: order.billing_zip || "",
      city: order.billing_city || "",
      country: order.billing_country || "Deutschland",
    },
    paymentMethod: "stripe" as const,
    paymentStatus: "paid" as const,
    isEventBooking: false,
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PREPAYMENT mit anpassbarer Personenzahl (create-prepayment-link)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// deno-lint-ignore no-explicit-any
async function handlePrepaymentPerPerson(
  supabase: any,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  metadata: Record<string, string>,
) {
  const eventId = metadata.event_id;
  const minGuests = parseInt(metadata.min_guests || "0", 10);
  const pricePerPersonCents = parseInt(metadata.price_per_person_cents || "0", 10);

  logStep("Processing prepayment_per_person", { eventId, sessionId: session.id });

  // Idempotenz
  const { data: existing } = await supabase
    .from("v2_payments")
    .select("id, status")
    .eq("event_id", eventId)
    .eq("stripe_checkout_session_id", session.id)
    .maybeSingle();
  if (existing?.status === "paid") {
    logStep("prepayment already paid, skipping", { paymentId: existing.id });
    return;
  }

  // Final-Quantity aus Line Items lesen
  let finalGuests = minGuests;
  try {
    const items = await stripe.checkout.sessions.listLineItems(session.id, { limit: 1 });
    if (items.data[0]?.quantity) finalGuests = items.data[0].quantity;
  } catch (e) {
    logStep("listLineItems failed", { error: e instanceof Error ? e.message : String(e) });
  }

  const amountCents = session.amount_total ?? (pricePerPersonCents * finalGuests);

  // Referenz-Gästezahl (Angebotsstand) ermitteln — Basis für die Differenz
  const { data: eventRow } = await supabase
    .from("v2_events")
    .select("id, guests_quoted, guests_confirmed, guest_count")
    .eq("id", eventId)
    .maybeSingle();
  // Reihenfolge: explizit gespeicherter Angebotsstand → Basis aus dem Zahlungslink
  // (min_guests = kalkulierte Gästezahl des Angebots) → aktueller Event-Wert.
  // guest_count wird im Admin laufend gepflegt und taugt daher nicht als Baseline.
  const guestsQuoted: number =
    eventRow?.guests_quoted ?? (minGuests > 0 ? minGuests : null) ?? eventRow?.guest_count ?? 0;

  // Existing sent record finden (anhand stripe_payment_link_url)
  const linkUrl = (session as any).url || null;
  const { data: sentRow } = await supabase
    .from("v2_payments")
    .select("id")
    .eq("event_id", eventId)
    .eq("status", "sent")
    .ilike("notes", "%prepayment%")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let paymentId = sentRow?.id;

  // Payment-Methode ermitteln
  let paidVia = "card";
  try {
    if (session.payment_intent) {
      const pi = await stripe.paymentIntents.retrieve(session.payment_intent as string);
      if (pi.payment_method) {
        const pm = await stripe.paymentMethods.retrieve(pi.payment_method as string);
        paidVia = pm.type;
      }
    }
  } catch {/* nfat */}

  if (paymentId) {
    await supabase.from("v2_payments").update({
      status: "paid",
      amount_cents: amountCents,
      guests_charged: finalGuests,
      price_per_person_cents: pricePerPersonCents || null,
      paid_at: new Date().toISOString(),
      paid_via: paidVia,
      stripe_checkout_session_id: session.id,
      stripe_payment_intent_id: (session.payment_intent as string) || null,
      updated_at: new Date().toISOString(),
    }).eq("id", paymentId);
  } else {
    const { data: ins, error: insErr } = await supabase.from("v2_payments").insert({
      event_id: eventId,
      amount_cents: amountCents,
      payment_type: "final",
      status: "paid",
      guests_charged: finalGuests,
      price_per_person_cents: pricePerPersonCents || null,
      paid_at: new Date().toISOString(),
      paid_via: paidVia,
      stripe_checkout_session_id: session.id,
      stripe_payment_intent_id: (session.payment_intent as string) || null,
      notes: `Prepayment per Person (${finalGuests} Gäste)`,
    }).select("id").single();
    paymentId = ins?.id;
    if (insErr) {
      logStep("v2_payments insert FAILED", { error: insErr.message, eventId });
      try {
        await supabase.from("system_errors").insert({
          project: "events_storia",
          source: "handle-stripe-webhook",
          severity: "critical",
          message: `Zahlung konnte nicht gespeichert werden: ${insErr.message}`,
          payload: { event_id: eventId, session_id: session.id, amount_cents: amountCents },
        });
      } catch { /* non-fatal */ }
    }
  }

  // Gästezahlen am Event aktualisieren
  await supabase.from("v2_events").update({
    guest_count: finalGuests >= minGuests ? finalGuests : undefined,
    guests_quoted: eventRow?.guests_quoted ?? guestsQuoted,
    guests_confirmed: finalGuests,
    updated_at: new Date().toISOString(),
  }).eq("id", eventId);

  // Differenz zur kalkulierten Gästezahl als Adjustment erfassen
  await recordGuestAdjustment(supabase, {
    eventId,
    paymentId: paymentId ?? null,
    guestsBefore: guestsQuoted,
    guestsAfter: finalGuests,
    pricePerPersonCents,
    stripeSessionId: session.id,
    amountPaidCents: amountCents,
  });

  // LexOffice-Rechnung über den tatsächlich gezahlten Betrag (Pflichtregel)
  if (paymentId) {
    await triggerInvoiceForPayment(paymentId, eventId, "final");
  }

  // Activity log
  await logActivity(supabase, {
    entity_type: "event_inquiry",
    entity_id: eventId,
    action: "prepayment_per_person_paid",
    description: `Kunde hat ${finalGuests} Gäste bestätigt und ${formatEUR(amountCents / 100)} gezahlt (${paidVia})`,
    metadata: {
      payment_id: paymentId,
      final_guests: finalGuests,
      min_guests: minGuests,
      amount_cents: amountCents,
      price_per_person_cents: pricePerPersonCents,
      stripe_session_id: session.id,
      paid_via: paidVia,
    },
  });

  // Kunden-Bestätigung
  if (paymentId) {
    try {
      await supabase.functions.invoke("send-payment-confirmation-v2", {
        body: { payment_id: paymentId },
      });
    } catch (e) {
      logStep("confirmation email failed", { error: e instanceof Error ? e.message : String(e) });
    }
  }

  // Operator-Info via Resend
  try {
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (resendKey) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}` },
        body: JSON.stringify({
          from: "STORIA Events <info@events-storia.de>",
          to: ["info@events-storia.de"],
          subject: `Prepayment eingegangen: ${finalGuests} Gäste · ${formatEUR(amountCents / 100)}`,
          html: `<p>Ein Kunde hat per Stripe-Prepayment-Link gezahlt.</p>
                 <ul>
                   <li><strong>Event-ID:</strong> ${eventId}</li>
                   <li><strong>Finale Personenzahl:</strong> ${finalGuests} (Minimum war ${minGuests})</li>
                   <li><strong>Betrag:</strong> ${formatEUR(amountCents / 100)}</li>
                   <li><strong>Zahlungsart:</strong> ${paidVia}</li>
                   <li><strong>Stripe-Session:</strong> ${session.id}</li>
                 </ul>`,
        }),
      });
    }
  } catch (e) {
    logStep("operator email failed", { error: e instanceof Error ? e.message : String(e) });
  }

  logStep("prepayment_per_person processing complete", { paymentId, finalGuests, amountCents });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// VOUCHER PAYMENT: Code generieren, PDF bauen, E-Mails versenden (keine Rechnung, siehe unten)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// RESTZAHLUNG über öffentlichen Zahlungslink (create-balance-checkout)
// Der Kunde wählt dort selbst die Personenzahl. Die Zahlung muss in MAESTRO
// sichtbar sein (v2_payments), die Gästezahl am Event landen und eine Differenz
// zur Angebotsgröße als Adjustment erfasst werden.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// deno-lint-ignore no-explicit-any
async function handleBalanceLinkPayment(
  supabase: any,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  metadata: Record<string, string>,
) {
  const slug = metadata.balance_link_slug;
  logStep("Processing balance link payment", { slug, sessionId: session.id });

  const { data: link } = await supabase
    .from("balance_payment_links")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  const eventId: string | null = (metadata.event_id || link?.event_id || null) as string | null;
  const guestsPaid = parseInt(metadata.guests || "0", 10) || link?.default_guests || 0;
  const pricePerPersonCents =
    parseInt(metadata.price_per_person_cents || "0", 10) || link?.price_per_person_cents || 0;
  const amountCents = session.amount_total ?? 0;

  if (!eventId) {
    logStep("balance link without event_id — cannot attach payment", { slug });
    await supabase.from("system_errors").insert({
      project: "events_storia",
      source: "handle-stripe-webhook",
      severity: "critical",
      message:
        `Restzahlung über /restzahlung/${slug} kann keiner Anfrage zugeordnet werden (event_id fehlt am Zahlungslink).`,
      payload: { slug, session_id: session.id, amount_cents: amountCents, guests: guestsPaid },
    });
    await sendOperatorAlert(
      `Restzahlung ohne Zuordnung · ${slug}`,
      `<p>Eine Restzahlung ging ein, der Zahlungslink ist aber keiner Anfrage zugeordnet.</p>
       <ul><li>Slug: ${esc(slug)}</li><li>Betrag: ${formatEUR(amountCents / 100)}</li>
       <li>Gäste: ${guestsPaid}</li><li>Session: ${esc(session.id)}</li></ul>`,
    );
    return;
  }

  // Idempotenz
  const { data: existing } = await supabase
    .from("v2_payments")
    .select("id, status")
    .eq("stripe_checkout_session_id", session.id)
    .maybeSingle();
  if (existing?.status === "paid") {
    logStep("balance payment already paid, skipping", { paymentId: existing.id });
    return;
  }

  // Zahlungsart
  let paidVia = "card";
  try {
    if (session.payment_intent) {
      const pi = await stripe.paymentIntents.retrieve(session.payment_intent as string);
      if (pi.payment_method) {
        const pm = await stripe.paymentMethods.retrieve(pi.payment_method as string);
        paidVia = pm.type;
      }
    }
  } catch { /* non-fatal */ }

  const { data: eventRow } = await supabase
    .from("v2_events")
    .select("id, guests_quoted, guest_count")
    .eq("id", eventId)
    .maybeSingle();
  const guestsQuoted: number =
    eventRow?.guests_quoted ?? (link?.min_guests ?? 0) ?? eventRow?.guest_count ?? 0;

  let paymentId: string | null = existing?.id ?? null;
  const paidPatch = {
    status: "paid",
    amount_cents: amountCents,
    guests_charged: guestsPaid || null,
    price_per_person_cents: pricePerPersonCents || null,
    paid_at: new Date().toISOString(),
    paid_via: paidVia,
    stripe_checkout_session_id: session.id,
    stripe_payment_intent_id: (session.payment_intent as string) || null,
    updated_at: new Date().toISOString(),
  };

  if (paymentId) {
    await supabase.from("v2_payments").update(paidPatch).eq("id", paymentId);
  } else {
    // Offene "final"-Zeile dieses Events wiederverwenden, sonst neu anlegen
    const { data: sentRow } = await supabase
      .from("v2_payments")
      .select("id")
      .eq("event_id", eventId)
      .eq("payment_type", "final")
      .in("status", ["sent", "draft", "overdue"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (sentRow?.id) {
      paymentId = sentRow.id;
      await supabase.from("v2_payments").update({
        ...paidPatch,
        notes: `Restzahlung via /restzahlung/${slug} – ${guestsPaid} Gäste`,
      }).eq("id", paymentId);
    } else {
      const { data: ins, error: insErr } = await supabase.from("v2_payments").insert({
        event_id: eventId,
        payment_type: "final",
        ...paidPatch,
        notes: `Restzahlung via /restzahlung/${slug} – ${guestsPaid} Gäste`,
      }).select("id").single();
      paymentId = ins?.id ?? null;
      if (insErr) {
        logStep("balance v2_payments insert FAILED", { error: insErr.message, eventId });
        await supabase.from("system_errors").insert({
          project: "events_storia",
          source: "handle-stripe-webhook",
          severity: "critical",
          message: `Restzahlung konnte nicht gespeichert werden: ${insErr.message}`,
          payload: { event_id: eventId, session_id: session.id, amount_cents: amountCents },
        });
      }
    }
  }

  // Gästezahlen am Event festhalten
  await supabase.from("v2_events").update({
    guests_quoted: eventRow?.guests_quoted ?? guestsQuoted,
    guests_confirmed: guestsPaid || null,
    updated_at: new Date().toISOString(),
  }).eq("id", eventId);

  // Differenz zur Angebotsgröße erfassen
  await recordGuestAdjustment(supabase, {
    eventId,
    paymentId,
    guestsBefore: guestsQuoted,
    guestsAfter: guestsPaid,
    pricePerPersonCents,
    stripeSessionId: session.id,
    amountPaidCents: amountCents,
  });

  // LexOffice-Rechnung über den tatsächlich gezahlten Betrag (Pflichtregel)
  if (paymentId) {
    await triggerInvoiceForPayment(paymentId, eventId, "final");
    try {
      await supabase.functions.invoke("send-payment-confirmation-v2", {
        body: { payment_id: paymentId },
      });
    } catch (e) {
      logStep("balance confirmation email failed", { error: e instanceof Error ? e.message : String(e) });
    }
  }

  await logActivity(supabase, {
    entity_type: "event_inquiry",
    entity_id: eventId,
    action: "balance_payment_paid",
    description:
      `Restzahlung über Zahlungslink: ${guestsPaid} Gäste · ${formatEUR(amountCents / 100)} (${paidVia})`,
    metadata: {
      payment_id: paymentId,
      slug,
      guests: guestsPaid,
      guests_quoted: guestsQuoted,
      amount_cents: amountCents,
      stripe_session_id: session.id,
      paid_via: paidVia,
    },
  });

  logStep("balance link payment complete", { paymentId, guestsPaid, amountCents });
}

function formatEuroDE(n: number): string {
  return n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

async function handleVoucherPayment(
  supabase: ReturnType<typeof createClient>,
  session: Stripe.Checkout.Session,
  metadata: Record<string, string>,
) {
  const voucherId = metadata.voucher_id;
  const language = metadata.language === 'en' ? 'en' : 'de';
  logStep('Processing voucher payment', { voucherId, sessionId: session.id });

  // Idempotenz: Wenn bereits 'paid', abbrechen
  const { data: existing, error: fetchErr } = await supabase
    .from('vouchers')
    .select('*')
    .eq('id', voucherId)
    .single();

  if (fetchErr || !existing) {
    logStep('Voucher not found', { voucherId, fetchErr });
    return;
  }
  if (existing.status === 'paid') {
    logStep('Voucher already paid, skipping', { voucherId });
    return;
  }

  // Eindeutigen Code generieren (3 Versuche)
  let finalCode = '';
  for (let i = 0; i < 3; i++) {
    const candidate = generateVoucherCode();
    const { data: clash } = await supabase
      .from('vouchers').select('id').eq('code', candidate).maybeSingle();
    if (!clash) { finalCode = candidate; break; }
  }
  if (!finalCode) finalCode = generateVoucherCode() + '-' + Date.now().toString(36).slice(-3).toUpperCase();

  const validUntilDate = new Date(existing.valid_until + 'T00:00:00Z');
  const amountEuros = existing.amount_cents / 100;

  // PDF bauen
  let pdfBytes: Uint8Array | null = null;
  try {
    pdfBytes = await buildVoucherPdf({
      code: finalCode,
      amountEuros,
      validUntilDate,
      recipientName: existing.recipient_name,
      purchaserName: existing.purchaser_name,
      message: existing.message,
    });
    logStep('PDF built', { bytes: pdfBytes.length });
  } catch (e) {
    logStep('PDF build failed', { error: e instanceof Error ? e.message : String(e) });
  }

  // Status auf 'paid' setzen + Code speichern
  const { error: updErr } = await supabase
    .from('vouchers')
    .update({
      code: finalCode,
      status: 'paid',
      paid_at: new Date().toISOString(),
    })
    .eq('id', voucherId);
  if (updErr) logStep('Voucher update failed', { updErr });

  // Base64 für Mail-Anhang (chunked, damit große Arrays nicht den Stack sprengen)
  const pdfBase64 = pdfBytes ? bytesToBase64(pdfBytes) : null;
  const pdfAttachment = pdfBase64
    ? [{ filename: `STORIA-Gutschein-${finalCode}.pdf`, contentBase64: pdfBase64, contentType: 'application/pdf' }]
    : undefined;

  // E-Mail an Käufer (bilingual: DE zuerst, dann EN)
  try {
    const purchaserHtml = buildVoucherEmailHtml({
      code: finalCode,
      amountEuros,
      validUntilDate,
      recipientName: existing.recipient_name,
      purchaserName: existing.purchaser_name,
      message: existing.message,
      isPurchaser: true,
    });
    const purchaserSubject = 'Ihr STORIA-Gutschein / Your STORIA voucher';
    const r1 = await sendEmailWithFallback({
      from: 'STORIA <info@events-storia.de>',
      to: existing.purchaser_email,
      bcc: 'info@events-storia.de',
      replyTo: 'info@events-storia.de',
      subject: purchaserSubject,
      html: purchaserHtml,
      attachments: pdfAttachment,
    });
    logStep('Purchaser email', { success: r1.success, messageId: r1.messageId });
  } catch (e) {
    logStep('Purchaser email failed', { error: e instanceof Error ? e.message : String(e) });
  }

  // Optional: E-Mail an Empfänger
  if (existing.recipient_email && existing.recipient_email !== existing.purchaser_email) {
    try {
      const recipientHtml = buildVoucherEmailHtml({
        code: finalCode,
        amountEuros,
        validUntilDate,
        recipientName: existing.recipient_name,
        purchaserName: existing.purchaser_name,
        message: existing.message,
        isPurchaser: false,
      });
      const r2 = await sendEmailWithFallback({
        from: 'STORIA <info@events-storia.de>',
        to: existing.recipient_email,
        replyTo: 'info@events-storia.de',
        subject: 'Sie haben einen STORIA-Gutschein erhalten / You received a STORIA voucher',
        html: recipientHtml,
        attachments: pdfAttachment,
      });
      logStep('Recipient email', { success: r2.success, messageId: r2.messageId });
    } catch (e) {
      logStep('Recipient email failed', { error: e instanceof Error ? e.message : String(e) });
    }
  }

  // Keine Rechnung beim Verkauf: Der Gutschein ist ein Mehrzweck-Gutschein (§ 3 Abs. 15 UStG), die Umsatzsteuer
  // entsteht erst bei der Einlösung. Bis 13.12.2026 entstand hier eine LexOffice-Rechnung mit 19 % (Antoine: abschalten).

  logStep('Voucher processing complete', { voucherId });
}

function buildVoucherEmailHtml(args: {
  code: string;
  amountEuros: number;
  validUntilDate: Date;
  recipientName?: string | null;
  purchaserName?: string | null;
  message?: string | null;
  isPurchaser: boolean;
}): string {
  const { code, amountEuros, validUntilDate, recipientName, purchaserName, message, isPurchaser } = args;
  const validDE = validUntilDate.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const validEN = validUntilDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const amountStr = formatEuroDE(amountEuros);

  const greetingDE = isPurchaser
    ? 'vielen Dank für Ihren Gutschein-Kauf bei STORIA.'
    : `Sie haben einen STORIA-Gutschein${purchaserName ? ` von ${esc(purchaserName)}` : ''} erhalten.`;
  const greetingEN = isPurchaser
    ? 'thank you for your STORIA voucher purchase.'
    : `you received a STORIA voucher${purchaserName ? ` from ${esc(purchaserName)}` : ''}.`;

  const personalDE = message ? `<p style="font-style:italic;color:#555;border-left:3px solid #8B2020;padding:8px 14px;margin:16px 0;">„${esc(message)}"</p>` : '';
  const personalEN = personalDE;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#fafafa;font-family:Helvetica,Arial,sans-serif;color:#222;">
  <div style="max-width:600px;margin:0 auto;padding:24px;background:#ffffff;">
    <div style="text-align:center;padding-bottom:16px;border-bottom:1px solid #eee;">
      <div style="font-size:24px;font-weight:bold;color:#8B2020;letter-spacing:2px;">STORIA</div>
      <div style="font-size:12px;color:#888;">Ristorante · Maxvorstadt München</div>
    </div>

    <!-- DEUTSCH -->
    <h2 style="font-size:18px;margin:24px 0 8px;">Hallo${recipientName && !isPurchaser ? ' ' + esc(recipientName) : ''},</h2>
    <p style="font-size:15px;line-height:1.5;">${greetingDE}</p>
    ${personalDE}
    <div style="background:#fafafa;border:1.5px solid #8B2020;border-radius:8px;padding:18px;margin:20px 0;text-align:center;">
      <div style="font-size:12px;color:#888;text-transform:uppercase;letter-spacing:1px;">Gutscheinwert</div>
      <div style="font-size:32px;font-weight:bold;color:#8B2020;margin:4px 0;">${esc(amountStr)}</div>
      <div style="font-size:12px;color:#888;margin-top:8px;">Gutscheincode</div>
      <div style="font-size:20px;font-weight:bold;letter-spacing:2px;margin-top:4px;">${esc(code)}</div>
      <div style="font-size:12px;color:#888;margin-top:10px;">Gültig bis <strong>${esc(validDE)}</strong></div>
    </div>
    <p style="font-size:14px;color:#555;">Den Gutschein können Sie bequem ausgedruckt oder digital im Restaurant STORIA in der Karlstraße 47a, 80333 München, vorzeigen. Eine Einlösung ist ausschließlich vor Ort möglich.</p>

    <hr style="border:none;border-top:1px solid #eee;margin:32px 0;">

    <!-- ENGLISH -->
    <h2 style="font-size:18px;margin:8px 0;">Hello${recipientName && !isPurchaser ? ' ' + esc(recipientName) : ''},</h2>
    <p style="font-size:15px;line-height:1.5;">${greetingEN}</p>
    ${personalEN}
    <div style="background:#fafafa;border:1.5px solid #8B2020;border-radius:8px;padding:18px;margin:20px 0;text-align:center;">
      <div style="font-size:12px;color:#888;text-transform:uppercase;letter-spacing:1px;">Voucher value</div>
      <div style="font-size:32px;font-weight:bold;color:#8B2020;margin:4px 0;">${esc(amountStr)}</div>
      <div style="font-size:12px;color:#888;margin-top:8px;">Voucher code</div>
      <div style="font-size:20px;font-weight:bold;letter-spacing:2px;margin-top:4px;">${esc(code)}</div>
      <div style="font-size:12px;color:#888;margin-top:10px;">Valid until <strong>${esc(validEN)}</strong></div>
    </div>
    <p style="font-size:14px;color:#555;">Show the voucher (printed or on your phone) at STORIA, Karlstraße 47a, 80333 Munich. Redemption is only possible in person at the restaurant.</p>

    ${isPurchaser ? `<p style="font-size:13px;color:#555;margin-top:24px;">Widerruf / Withdrawal: <a href="https://www.events-storia.de/widerrufsbelehrung/">Widerrufsbelehrung</a> · <a href="https://www.events-storia.de/vertrag-widerrufen/"><b>Vertrag widerrufen</b></a> · <a href="https://www.events-storia.de/en/withdraw-contract/">Withdraw from contract</a></p>` : ''}
    <div style="margin-top:32px;padding-top:16px;border-top:1px solid #eee;font-size:12px;color:#888;text-align:center;">
      STORIA · Karlstraße 47a · 80333 München · +49 163 6033912 · info@events-storia.de
    </div>
  </div>
</body></html>`;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as unknown as number[]);
  }
  return btoa(binary);
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MAESTRO HANDOFF — additive Enqueue-Helfer
//
// Muss immer awaitet werden. Wirft nur, wenn der Outbox-Insert selbst
// als DB-Fehler scheitert (keine Duplicate, kein Conflict) — dann kommt
// ein 500 zurück und Stripe redelivered automatisch. Bei ausgeschaltetem
// Feature-Flag oder ordentlicher Idempotenz/Konflikt-Erkennung wird kein
// Fehler geworfen; der Provider-Fluss bleibt unverändert.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function stripeAmountCents(n: number | null | undefined): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.trunc(n) : 0;
}

function extractPaymentType(md: Record<string, string> | null): MaestroPaymentType {
  const raw = (md?.payment_type ?? "").toLowerCase();
  if (raw === "deposit" || raw === "prepayment" || raw === "final") return raw;
  if (md?.kind === "prepayment_per_person") return "prepayment";
  return "full";
}

// Bestell-Ereignis: `order_<sourceOrderId>_<sessionId>`.
// Bei gleichzeitiger Bestellung + Zahlung trägt dieser eine Eintrag zusätzlich
// die Transaktion (ein gemeinsames Ereignis, keine Doppelzustellung).
// Wird eine zunächst unbezahlte Session SPÄTER bezahlt, entsteht stattdessen ein
// genuin neuer Eintrag mit eigener Delivery-ID (siehe maestroEnqueuePayment) —
// niemals ein Update des bereits zugestellten Bestell-Ereignisses.
async function maestroEnqueueOrder(
  supabase: ReturnType<typeof createClient>,
  session: Stripe.Checkout.Session,
  stripeEventId: string,
  transaction?: MaestroTransaction,
  deliveryEventIdOverride?: string,
): Promise<void> {
  if (!handoffEnabled()) return;
  try {
    const md = (session.metadata ?? {}) as Record<string, string>;
    const details = session.customer_details;
    const sourceOrderId =
      md.order_number || md.inquiry_id || md.payment_id || session.id;
    const orderNumber = md.order_number || `session-${session.id}`;

    const deliveryEventId = deliveryEventIdOverride || `order_${sourceOrderId}_${session.id}`;

    // Existiert für diese Delivery-ID schon ein Outbox-Eintrag, ist sie bereits eingereiht (Stripe-Redelivery):
    // NICHT neu bauen. Ein abweichender (z. B. angereicherter) Payload hätte einen anderen Hash, und
    // enqueueMaestroHandoff würde den noch nicht gesendeten Eintrag auf 'conflict' setzen.
    const { data: already } = await supabase
      .from("maestro_handoff_outbox").select("id").eq("delivery_event_id", deliveryEventId).maybeSingle();
    if (already) return;

    // Shop-Felder (Positionen, Übergabe, Termin …) und Angaben des Gastes zu dieser Bestellung aus der DB. Lesefehler dürfen die Übergabe NIE verhindern:
    // dann Altpayload ohne neue Felder. Der Zahlstatus kommt aus der Session (nicht aus der DB), damit der
    // Payload für eine Delivery-ID bei Stripe-Redelivery bytegleich bleibt (MAESTRO: 409 bei geändertem Inhalt).
    const shop = await loadShopFields(supabase, md, session.payment_status);
    if (!shop.ok) {
      logStep("MAESTRO shop fields unavailable — sending legacy payload", { error: shop.error, deliveryId: deliveryEventId.slice(0, 32) });
    }

    // Name und Telefon wie bei der Bestellung eingegeben; Stripe nur als Rückfall (dort steht u. U. der Karteninhaber).
    const contact = shop.ok ? shop.contact : undefined;

    const payload = buildOrderPayload({
      deliveryEventId,
      sourceOrderId,
      orderNumber,
      customerName: contact?.name || details?.name || md.customer_name || "",
      customerEmail: details?.email || session.customer_email || "",
      company: md.company_name || null,
      phone: contact?.phone || details?.phone || null,
      message: contact?.message ?? null,
      amountTotalCents: stripeAmountCents(session.amount_total),
      transaction,
      shop: shop.ok ? shop.fields : null,
    });

    const result = await enqueueMaestroHandoff(supabase, payload);
    if (!result.ok && result.status === "conflict") {
      logStep("MAESTRO order handoff CONFLICT", { deliveryId: payload.deliveryEventId.slice(0, 32) });
    }
  } catch (err) {
    // DB-Fehler beim Insert → an Aufrufer weiterreichen, damit Stripe 500 sieht
    // und die Bestellung nicht dauerhaft verloren geht (Recovery via Redelivery).
    logStep("MAESTRO order enqueue FAILED — will bubble", { stripeEventId });
    reportEdgeError({
      source: "edge:handle-stripe-webhook:maestro-order",
      severity: "critical",
      message: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}


async function maestroEnqueuePayment(
  supabase: ReturnType<typeof createClient>,
  session: Stripe.Checkout.Session,
  stripeEventId: string,
): Promise<void> {
  if (!handoffEnabled()) return;
  try {
    const md = (session.metadata ?? {}) as Record<string, string>;
    const sourceOrderId =
      md.order_number || md.inquiry_id || md.payment_id || session.id;
    const orderDeliveryId = `order_${sourceOrderId}_${session.id}`;

    const txn: MaestroTransaction = {
      provider: "stripe",
      providerTransactionId: (session.payment_intent as string) || session.id,
      providerEventId: stripeEventId,
      txnKind: "charge",
      status: "succeeded",
      amountCents: stripeAmountCents(session.amount_total),
      currency: (session.currency || "eur").toLowerCase(),
      paymentType: extractPaymentType(md),
      occurredAt: new Date().toISOString(),
    };

    // Wurde für diese Session bereits ein Bestell-Ereignis (ohne Transaktion)
    // abgelegt, darf dieses NICHT nachträglich verändert/wiederholt werden —
    // MAESTRO lehnt gleiche Delivery-ID mit geändertem Inhalt bewusst ab.
    // Stattdessen: eigenständiges Zahlungs-Ereignis mit eigener Delivery-ID,
    // inkl. Stripe-Event-ID gegen Doppelzustellung bei Stripe-Redeliveries.
    const { data: existing } = await supabase
      .from("maestro_handoff_outbox")
      .select("id")
      .eq("delivery_event_id", orderDeliveryId)
      .maybeSingle();

    if (existing) {
      const payDeliveryId = `pay_${sourceOrderId}_${session.id}_${stripeEventId}`;
      logStep("MAESTRO separate payment handoff", { deliveryId: payDeliveryId.slice(0, 48) });
      await maestroEnqueueOrder(supabase, session, stripeEventId, txn, payDeliveryId);
      return;
    }

    // Bestellung und Zahlung gleichzeitig → EIN gemeinsamer Eintrag (unverändert).
    await maestroEnqueueOrder(supabase, session, stripeEventId, txn);

  } catch (err) {
    logStep("MAESTRO payment enqueue FAILED — will bubble", { stripeEventId });
    reportEdgeError({
      source: "edge:handle-stripe-webhook:maestro-payment",
      severity: "critical",
      message: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}


async function maestroEnqueueRefund(
  supabase: ReturnType<typeof createClient>,
  charge: Stripe.Charge,
  stripeEventId: string,
): Promise<void> {
  if (!handoffEnabled()) return;
  try {
    const md = (charge.metadata ?? {}) as Record<string, string>;
    const bd = charge.billing_details;
    const sourceOrderId = md.order_number || (charge.payment_intent as string) || charge.id;
    const orderNumber = md.order_number || `charge-${charge.id}`;
    // EINZELner Refundbetrag statt kumulativem charge.amount_refunded: Teilrefunds muessen
    // jeweils mit ihrem eigenen Betrag UND ihrer eigenen Refund-ID uebergeben werden. Sonst
    // (a) verschickt der zweite Teilrefund die kumulierte Summe und (b) kollidiert er in MAESTRO
    // auf derselben providerTransactionId=charge.id (transaction_conflict/409). Die ausloesende
    // Rueckerstattung ist die neueste in charge.refunds (Stripe: neueste zuerst). Fallback auf
    // die kumulative/charge-Ebene nur, falls die Refund-Liste nicht mitgeliefert wurde.
    const latestRefund = charge.refunds?.data?.[0];
    const refundId = latestRefund?.id || charge.id;
    const refundAmountCents = stripeAmountCents(latestRefund?.amount ?? charge.amount_refunded);

    const txn: MaestroTransaction = {
      provider: "stripe",
      providerTransactionId: refundId,
      providerEventId: stripeEventId,
      txnKind: "refund",
      status: "succeeded",
      amountCents: refundAmountCents,
      currency: (charge.currency || "eur").toLowerCase(),
      occurredAt: new Date().toISOString(),
    };

    const payload = buildOrderPayload({
      deliveryEventId: `refund_${stripeEventId}`,
      sourceOrderId,
      orderNumber,
      customerName: bd?.name || md.customer_name || "",
      customerEmail: bd?.email || charge.receipt_email || "",
      company: md.company_name || null,
      phone: bd?.phone || null,
      amountTotalCents: stripeAmountCents(charge.amount),
      transaction: txn,
    });

    await enqueueMaestroHandoff(supabase, payload);
  } catch (err) {
    logStep("MAESTRO refund enqueue FAILED — will bubble", { stripeEventId });
    reportEdgeError({
      source: "edge:handle-stripe-webhook:maestro-refund",
      severity: "critical",
      message: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

async function maestroEnqueueDispute(
  supabase: ReturnType<typeof createClient>,
  dispute: Stripe.Dispute,
  stripeEventId: string,
): Promise<void> {
  if (!handoffEnabled()) return;
  try {
    const md = (dispute.metadata ?? {}) as Record<string, string>;
    const sourceOrderId = md.order_number || (dispute.payment_intent as string) || (dispute.charge as string) || dispute.id;
    const orderNumber = md.order_number || `dispute-${dispute.id}`;
    const amountCents = stripeAmountCents(dispute.amount);

    const txn: MaestroTransaction = {
      provider: "stripe",
      providerTransactionId: dispute.id,
      providerEventId: stripeEventId,
      txnKind: "chargeback",
      status: "succeeded",
      amountCents,
      currency: (dispute.currency || "eur").toLowerCase(),
      occurredAt: new Date().toISOString(),
    };

    const payload = buildOrderPayload({
      deliveryEventId: `dispute_${stripeEventId}`,
      sourceOrderId,
      orderNumber,
      customerName: md.customer_name || "",
      customerEmail: md.customer_email || "",
      company: md.company_name || null,
      phone: null,
      amountTotalCents: amountCents,
      transaction: txn,
    });

    await enqueueMaestroHandoff(supabase, payload);
  } catch (err) {
    logStep("MAESTRO dispute enqueue FAILED — will bubble", { stripeEventId });
    reportEdgeError({
      source: "edge:handle-stripe-webhook:maestro-dispute",
      severity: "critical",
      message: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

