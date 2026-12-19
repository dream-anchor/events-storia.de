// Statuswechsel für Geschenkkörbe aus MAESTRO (HMAC-signiert, verify_jwt=false in config.toml). Logik: handler.ts.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { reportEdgeError } from "../_shared/reportError.ts";
import { handleGiftStatusRequest, MAX_BODY } from "./handler.ts";

serve(async (req) => {
  try {
    // Größe vor dem Lesen prüfen (Content-Length), damit kein riesiger Körper gepuffert wird; der Handler prüft danach den echten Text.
    const laenge = Number(req.headers.get("content-length") ?? "0");
    if (Number.isFinite(laenge) && laenge > MAX_BODY) {
      return new Response(JSON.stringify({ error: "payload_too_large" }), { status: 413, headers: { "Content-Type": "application/json" } });
    }
    const rawBody = req.method === "POST" ? await req.text() : "";
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const res = await handleGiftStatusRequest(req.method, rawBody, req.headers.get("x-maestro-signature"), {
      secret: Deno.env.get("MAESTRO_GIFT_STATUS_SECRET"),
      supabase,
      onError: (message, payload) => reportEdgeError({ source: "edge:maestro-gift-status", severity: "error", message, payload }),
    });
    return new Response(JSON.stringify(res.body), { status: res.status, headers: { "Content-Type": "application/json" } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[MAESTRO-GIFT-STATUS]", msg);
    reportEdgeError({ source: "edge:maestro-gift-status", severity: "error", message: msg });
    return new Response(JSON.stringify({ error: "internal_error" }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
