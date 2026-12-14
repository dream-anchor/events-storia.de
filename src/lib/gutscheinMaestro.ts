/**
 * Gutscheine, die über MAESTRO ausgestellt werden, tragen im Shop einen Platzhalter-Code mit diesem
 * Präfix (supabase/functions/create-voucher-checkout/index.ts: `MAESTRO-<12 Zeichen>`). Den echten
 * Code vergibt und verwaltet MAESTRO; der Shop kennt ihn nie. Einlösen und Status gehören dorthin.
 *
 * Ausführen (Test): npx tsx --test src/lib/gutscheinMaestro.test.ts
 */
export const MAESTRO_GUTSCHEIN_PRAEFIX = "MAESTRO-";

export const istMaestroGutscheinCode = (code: string | null | undefined): boolean =>
  typeof code === "string" && code.trim().toUpperCase().startsWith(MAESTRO_GUTSCHEIN_PRAEFIX);
