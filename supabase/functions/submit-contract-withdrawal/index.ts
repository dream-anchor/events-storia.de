// Elektronische Widerrufsfunktion nach § 356a BGB („Vertrag widerrufen“ → „Widerruf bestätigen“).
// Öffentlich (verify_jwt = false): Verbraucher müssen ohne Login widerrufen können.
// Ablauf: Eingabe prüfen (Name, Vertragsidentifikation, E-Mail; confirmed=true aus dem Bestätigungsschritt) →
// Missbrauchsschutz (Honeypot, Ratenlimit je IP/E-Mail, KEIN CAPTCHA) → speichern (Service Role) →
// Eingangsbestätigung an den Verbraucher (Inhalt + Datum/Uhrzeit des Eingangs, § 356a Abs. 4 BGB) → Betrieb benachrichtigen.
// Die interne Zuordnung zu Gutschein/Geschenkkorb geht NUR an den Betrieb, nie an den Client (kein Abfrage-Orakel).
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { readJsonObject } from "../_shared/requestBody.ts";
import { clientIp, hashIp, rateLimited } from "../_shared/giftRateLimit.ts";
import { sendEmailWithFallback } from "../_shared/email-sender.ts";
import { reportEdgeError } from "../_shared/reportError.ts";
import {
  buildStatementText,
  customerConfirmationMail,
  normalizeReference,
  operatorNotificationMail,
  parseWithdrawalInput,
  WithdrawalValidationError,
  type MatchInfo,
} from "../_shared/contractWithdrawal.ts";

const log = (s: string, d?: unknown) => console.log(`[SUBMIT-CONTRACT-WITHDRAWAL] ${s}${d ? " " + JSON.stringify(d) : ""}`);

const FROM = "STORIA <info@events-storia.de>";
/** Grenzen je Instanz (Speicher) und je 24 h (DB). Großzügig, weil echte Widerrufe nie blockiert werden sollen. */
const MEM_MAX_PER_IP = 5;
const MEM_WINDOW_MS = 10 * 60 * 1000;
const DB_MAX_PER_IP_24H = 10;
const DB_MAX_PER_EMAIL_24H = 5;

serve(async (req) => {
  const cors = getCorsHeaders(req);
  const json = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const body = await readJsonObject(req);
  if (!body) return json(400, { error: "invalid_body" });

  // Honeypot: unsichtbares Feld. Bewusst KEINE Scheinbestätigung (ein vom Browser automatisch befülltes Feld darf
  // nicht dazu führen, dass ein echter Verbraucher glaubt, sein Widerruf sei eingegangen): klarer Fehler mit Ausweichweg.
  if (typeof body.website === "string" && body.website.trim() !== "") return json(400, { error: "rejected" });

  let input;
  try {
    input = parseWithdrawalInput(body);
  } catch (e) {
    if (e instanceof WithdrawalValidationError) return json(400, { error: "invalid_input", field: e.field });
    throw e;
  }

  const ip = clientIp(req);
  if (ip !== "unknown" && rateLimited(`withdrawal:${ip}`, MEM_MAX_PER_IP, MEM_WINDOW_MS)) {
    return json(429, { error: "rate_limited" });
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  try {
    const ipHash = await hashIp(ip, Deno.env.get("GIFT_IP_PEPPER") ?? "");
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    if (ipHash) {
      const { count } = await supabase.from("contract_withdrawals").select("id", { count: "exact", head: true })
        .eq("ip_hash", ipHash).gte("received_at", since);
      if ((count ?? 0) >= DB_MAX_PER_IP_24H) return json(429, { error: "rate_limited" });
    }
    const { count: mailCount } = await supabase.from("contract_withdrawals").select("id", { count: "exact", head: true })
      .eq("confirmation_email", input.confirmation_email).gte("received_at", since);
    if ((mailCount ?? 0) >= DB_MAX_PER_EMAIL_24H) return json(429, { error: "rate_limited" });

    // Interne Zuordnung (best effort): Geschenkkorb-Bestellnummer bzw. Gutscheincode
    const ref = normalizeReference(input.contract_reference);
    const match: MatchInfo = {};
    let matched_gift_order_id: string | null = null;
    let matched_voucher_id: string | null = null;
    if (input.contract_type !== "voucher") {
      const { data: g } = await supabase.from("gift_orders").select("id, order_number, status, customer_email, created_at")
        .eq("order_number", ref).maybeSingle();
      if (g) { matched_gift_order_id = g.id; match.giftOrder = g; }
    }
    if (input.contract_type !== "gift_basket") {
      const { data: v } = await supabase.from("vouchers").select("id, code, status, purchaser_email, paid_at")
        .eq("code", ref).maybeSingle();
      if (v) { matched_voucher_id = v.id; match.voucher = v; }
    }

    const statement_text = buildStatementText(input);
    const { data: row, error: insErr } = await supabase.from("contract_withdrawals").insert({
      contract_type: input.contract_type,
      customer_name: input.customer_name,
      contract_reference: input.contract_reference,
      partial_scope: input.partial_scope,
      confirmation_email: input.confirmation_email,
      order_date: input.order_date,
      statement_text,
      language: input.language,
      ip_hash: ipHash,
      matched_gift_order_id,
      matched_voucher_id,
    }).select("id, reference_number, received_at, statement_text").single();
    if (insErr || !row) throw new Error(`insert failed: ${insErr?.message ?? "no row"}`);
    log("stored", { reference: row.reference_number, type: input.contract_type });

    // Eingangsbestätigung an den Verbraucher (§ 356a Abs. 4 BGB)
    let confirmationSent = false;
    const cust = customerConfirmationMail(input, row);
    try {
      const r = await sendEmailWithFallback({
        from: FROM, to: input.confirmation_email, replyTo: "info@events-storia.de", subject: cust.subject, html: cust.html,
      });
      if (!r.success) throw new Error(r.resendError || r.smtpError || "send failed");
      confirmationSent = true;
      await supabase.from("contract_withdrawals").update({ confirmation_sent_at: new Date().toISOString(), confirmation_error: null }).eq("id", row.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[SUBMIT-CONTRACT-WITHDRAWAL] confirmation mail failed", msg);
      await supabase.from("contract_withdrawals").update({ confirmation_error: msg.slice(0, 1000) }).eq("id", row.id);
      await reportEdgeError({
        source: "edge:submit-contract-withdrawal", severity: "critical",
        message: `Eingangsbestätigung Widerruf ${row.reference_number} nicht versendet: ${msg}`,
        payload: { reference: row.reference_number },
      });
    }

    // Benachrichtigung an den Betrieb
    try {
      const { data: settings } = await supabase.from("gift_settings").select("order_notify_email").eq("id", 1).maybeSingle();
      const notify = settings?.order_notify_email || "info@events-storia.de";
      const op = operatorNotificationMail(input, row, match, confirmationSent);
      const r = await sendEmailWithFallback({
        from: FROM, to: notify, replyTo: input.confirmation_email, subject: op.subject, html: op.html,
      });
      if (!r.success) throw new Error(r.resendError || r.smtpError || "send failed");
      await supabase.from("contract_withdrawals").update({ operator_notified_at: new Date().toISOString() }).eq("id", row.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[SUBMIT-CONTRACT-WITHDRAWAL] operator mail failed", msg);
      await reportEdgeError({
        source: "edge:submit-contract-withdrawal", severity: "error",
        message: `Betriebs-Benachrichtigung Widerruf ${row.reference_number} fehlgeschlagen: ${msg}`,
        payload: { reference: row.reference_number },
      });
    }

    return json(200, {
      ok: true,
      reference_number: row.reference_number,
      received_at: row.received_at,
      statement_text: row.statement_text,
      confirmation_sent: confirmationSent,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[SUBMIT-CONTRACT-WITHDRAWAL] failed", msg);
    await reportEdgeError({ source: "edge:submit-contract-withdrawal", severity: "critical", message: `Widerruf nicht gespeichert: ${msg}` });
    return json(500, { error: "internal_error" });
  }
});
