/**
 * Zugriff für interne Functions (verify_jwt = false, Prüfung im Code): Service-Role-Schlüssel ODER angemeldeter
 * Benutzer mit einer der erlaubten Rollen (user_roles). Gleiches Muster wie send-gift-invoice-email.
 */
// deno-lint-ignore no-explicit-any
type Supa = any;

export type AccessVia = "service" | "admin" | "staff";
export type AccessResult = { ok: true; via: AccessVia } | { ok: false; status: 401 | 403 | 500; error: string };

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** `supabase` muss ein Service-Role-Client sein (liest user_roles, prüft das Benutzer-Token). */
export async function checkServiceOrRole(
  req: Request, supabase: Supa, serviceKey: string, roles: ("admin" | "staff")[] = ["admin"],
): Promise<AccessResult> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return { ok: false, status: 401, error: "Nicht angemeldet." };
  if (safeEqual(token, serviceKey)) return { ok: true, via: "service" };
  const { data, error } = await supabase.auth.getUser(token);
  const user = error ? null : data?.user;
  if (!user) return { ok: false, status: 401, error: "Nicht angemeldet." };
  const { data: rows, error: roleErr } = await supabase.from("user_roles").select("role").eq("user_id", user.id).in("role", roles);
  if (roleErr) return { ok: false, status: 500, error: "Rolle konnte nicht geprüft werden." };
  const found = (rows ?? []).map((r: { role: string }) => r.role);
  if (found.includes("admin")) return { ok: true, via: "admin" };
  if (found.includes("staff")) return { ok: true, via: "staff" };
  return { ok: false, status: 403, error: "Keine Berechtigung." };
}
