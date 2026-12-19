// Kernlogik von maestro-gift-status, getrennt vom HTTP-Server, damit sie ohne Netz getestet werden kann.
// MAESTRO bedient Geschenkkorb-Bestellungen (bereit / übergeben / storniert) und ruft dafür diese Funktion auf.
// Anfrage: POST { orderNumber: "GK-26-00013", status: "ready" | "handed_over" | "cancelled" }, Header X-Maestro-Signature (t=<unix>,v1=<hex>).
// Signatur: dasselbe Verfahren wie Shop -> MAESTRO (HMAC-SHA256 über `${t}.${body}`), Gegenrichtung, eigenes Geheimnis
// MAESTRO_GIFT_STATUS_SECRET (beide Seiten), Zeitfenster 300 s gegen Wiederholung.
// Der Statuswechsel selbst läuft in der Datenbank (gift_service_set_status -> gift_set_status_core): dieselben Übergänge und
// Nebenwirkungen wie im Admin (gift_admin_set_status), eine Wahrheit.
import { verifyBodySignature } from "../_shared/maestroHandoff.ts";

export const ALLOWED_STATUSES = ["ready", "handed_over", "cancelled"] as const;
export type AllowedStatus = (typeof ALLOWED_STATUSES)[number];

const ORDER_NUMBER_RE = /^GK-\d{2}-\d{5,}$/;
const MAX_BODY_BYTES = 2_000;

export interface RpcClient {
  // deno-lint-ignore no-explicit-any
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: any; error: { message: string } | null }>;
}

export const MAX_BODY = MAX_BODY_BYTES;

export interface HandlerDeps {
  secret: string | undefined;
  supabase: RpcClient;
  nowSeconds?: number;
  onError?: (message: string, payload: Record<string, unknown>) => void;
}

function respond(body: Record<string, unknown>, status: number): { status: number; body: Record<string, unknown> } {
  return { status, body };
}

export async function handleGiftStatusRequest(
  method: string,
  rawBody: string,
  signatureHeader: string | null,
  deps: HandlerDeps,
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (method !== "POST") return respond({ error: "method_not_allowed" }, 405);
  // Fail-closed: ohne Geheimnis keine Statuswechsel von außen.
  if (!deps.secret) return respond({ error: "not_configured" }, 503);
  if (rawBody.length > MAX_BODY_BYTES) return respond({ error: "payload_too_large" }, 413);

  const sig = await verifyBodySignature(rawBody, signatureHeader, deps.secret, deps.nowSeconds);
  if (!sig.ok) {
    deps.onError?.(`maestro-gift-status: Signatur abgelehnt (${sig.reason})`, {});   // Grund nur ins Log, nie an den Aufrufer
    return respond({ error: "unauthorized" }, 401);
  }

  let body: { orderNumber?: unknown; status?: unknown };
  try {
    body = JSON.parse(rawBody);
  } catch {
    return respond({ error: "invalid_json" }, 400);
  }
  const orderNumber = typeof body.orderNumber === "string" ? body.orderNumber.trim() : "";
  const status = typeof body.status === "string" ? body.status : "";
  if (!ORDER_NUMBER_RE.test(orderNumber)) return respond({ error: "invalid_order_number" }, 400);
  if (!(ALLOWED_STATUSES as readonly string[]).includes(status)) return respond({ error: "invalid_status" }, 400);

  const { data, error } = await deps.supabase.rpc("gift_service_set_status", { p_order_number: orderNumber, p_status: status });
  if (error) {
    deps.onError?.(`gift_service_set_status: ${error.message}`, { orderNumber, status });
    return respond({ error: "internal_error" }, 500);
  }
  if (!data || typeof data !== "object") {
    deps.onError?.("gift_service_set_status: leere Antwort", { orderNumber, status });
    return respond({ error: "internal_error" }, 500);
  }
  if (data.ok === true) {
    return respond({
      ok: true,
      orderNumber,
      status: data.status,
      unchanged: data.unchanged === true,
      oversold: data.oversold === true,
      conflict: data.conflict === true,
      paymentMethod: data.paymentMethod ?? null,
      paid: data.paid === true,
    }, 200);
  }
  if (data.error === "order_not_found") return respond({ error: "order_not_found" }, 404);
  if (data.error === "invalid_transition") return respond({ error: "invalid_transition", status: data.status ?? null }, 409);
  deps.onError?.(`gift_service_set_status: unerwartet ${JSON.stringify(data)}`, { orderNumber, status });
  return respond({ error: "internal_error" }, 500);
}
