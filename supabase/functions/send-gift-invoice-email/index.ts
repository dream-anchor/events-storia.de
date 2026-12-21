// Geschenkkorb: Rechnung (LexOffice-PDF) per Mail an den Kunden – Aufruf von Hand.
// Nur mit Service-Role-Schlüssel oder als angemeldeter Admin (Rolle wird im Code geprüft, verify_jwt = false).
// Eingabe: { order_id | order_number, dry_run?, test_recipient? }. dry_run sendet und schreibt nichts.
// test_recipient: Mail geht NUR an diese Adresse (nicht an den Kunden, kein BCC), Betreff "[TEST] …", es wird nichts in die
// Datenbank geschrieben; die Sperre "bereits verschickt" gilt dabei nicht, alle übrigen Sperren schon.
// Sperren (HTTP 409, deutsche Meldung): vor Ort bezahlt, Testbestellung, keine fertige Rechnung, bereits verschickt.
// Der Stichtag der Automatik gilt hier bewusst NICHT (Einzel-Nachversand nach Freigabe des Inhabers).
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { z } from "https://esm.sh/zod@3.23.8";
import { getCorsHeaders } from "../_shared/cors.ts";
import { sendGiftInvoiceMail } from "../_shared/giftInvoiceMail.ts";

const Body = z.object({
  order_id: z.string().uuid().optional(),
  order_number: z.string().trim().regex(/^GK-\d{2}-\d{3,8}$/, "Ungültige Bestellnummer").optional(),
  dry_run: z.boolean().optional().default(false),
  test_recipient: z.string().trim().max(254).email("Ungültige Test-Adresse").optional(),
}).refine((b) => !!b.order_id !== !!b.order_number, { message: "Genau eines von order_id oder order_number angeben." });

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Nur POST erlaubt." }, 405);

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey, { auth: { persistSession: false } });

  // Zugriff: Service-Role oder Admin
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json({ error: "Nicht angemeldet." }, 401);
  if (!safeEqual(token, serviceKey)) {
    const { data, error } = await supabase.auth.getUser(token);
    const user = error ? null : data?.user;
    if (!user) return json({ error: "Nicht angemeldet." }, 401);
    const { data: roles, error: roleErr } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").limit(1);
    if (roleErr) return json({ error: "Rolle konnte nicht geprüft werden." }, 500);
    if (!roles || roles.length === 0) return json({ error: "Nur für Administratoren." }, 403);
  }

  let raw: unknown;
  try { raw = await req.json(); } catch { return json({ error: "Ungültige Anfrage (kein JSON)." }, 400); }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: "Ungültige Eingabe.", details: parsed.error.flatten() }, 400);
  const { order_id, order_number, dry_run, test_recipient } = parsed.data;

  const r = await sendGiftInvoiceMail(supabase, order_id ? { id: order_id } : { order_number }, { dryRun: dry_run, auto: false, testRecipient: test_recipient });
  console.log(`[SEND-GIFT-INVOICE-EMAIL] ${r.status}`, JSON.stringify({ order: "order_number" in r ? r.order_number : null, dry_run, test: !!test_recipient }));
  switch (r.status) {
    case "sent": return json({ success: true, sent: true, ...r });
    case "dry_run": return json({ success: true, sent: false, dry_run: true, ...r });
    case "blocked": return json({ success: false, error: r.message, code: r.code, order_number: r.order_number }, 409);
    case "not_found": return json({ success: false, error: r.message }, 404);
    default: return json({ success: false, error: r.message, order_number: r.order_number }, 502);
  }
});
