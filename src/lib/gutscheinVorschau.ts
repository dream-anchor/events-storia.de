/**
 * Reine Logik der Gutschein-Kaufseite im MAESTRO-Modus (Formular + Live-Vorschau). Kein React, keine Netzaufrufe.
 *
 * Die Texte und Grenzen entsprechen dem Renderer in MAESTRO (apps/api/src/lib/gutschein-druck-modell.ts):
 * der Vorgabetext steht auf dem Gutschein, wenn der Kaeufer keinen eigenen Anlass angibt. Beitraege werden
 * nie hier gerechnet, sondern vom Server (Stripe) festgelegt; die Vorschau zeigt nur an.
 *
 * Ausfuehren (Test): npx tsx --test src/lib/gutscheinVorschau.test.ts
 */

export const GUTSCHEIN_MOTIVE = ["festlich", "schlicht", "geburtstag"] as const;
export type GutscheinMotiv = (typeof GUTSCHEIN_MOTIVE)[number];

/** Vorgabetext je Motiv (wie MAESTRO `STANDARD_ANLASS`): Festlich ohne Anlass druckt "Mit den besten Wünschen". */
export const STANDARD_ANLASS: Record<GutscheinMotiv, string> = {
  festlich: "Mit den besten Wünschen",
  schlicht: "Mit Dank und Freude",
  geburtstag: "Alles Gute zum Geburtstag",
};

/**
 * Feldgrenzen des Formulars. Der Server nimmt mehr an (Name 80, Widmung 300, Anlass 40, siehe
 * supabase/functions/_shared/gutscheinMaestro.ts); die Widmung ist hier auf 180 begrenzt, damit sie auf dem
 * Gutschein gut lesbar bleibt (Mockup 03).
 */
export const GRENZEN = { name: 80, von: 80, widmung: 180, anlass: 40 } as const;

export const BETRAG_MIN_CENTS = 1000;
export const BETRAG_MAX_CENTS = 50000;
export const BETRAG_SCHNELLWAHL_CENTS = [2500, 5000, 7500, 10000, 15000] as const;

/**
 * Auswahl im Feld "Anlass" (Mockup 03): Vorgaben mit gedrucktem Text, dazu "Ohne Anlass" (= der Vorgabetext des Motivs, `standard`)
 * und "Eigener Anlass ...". Die Beschriftungen stehen in der Komponente.
 */
export const ANLASS_VORGABEN = [
  { id: "geburtstag", text: "Alles Gute zum Geburtstag" },
  { id: "weihnachten", text: "Frohe Weihnachten" },
  { id: "hochzeit", text: "Herzlichen Glückwunsch zur Hochzeit" },
  { id: "danke", text: "Danke" },
  { id: "jubilaeum", text: "Zum Jubiläum" },
] as const;
export type AnlassVorgabeId = (typeof ANLASS_VORGABEN)[number]["id"];
export type AnlassWahl = "standard" | "eigen" | AnlassVorgabeId;

/**
 * Betrag aus dem Freitextfeld in Cent, oder null, wenn er nicht bezahlt werden darf (leer, kein Betrag, ausserhalb 10 bis 500 Euro,
 * mehr als zwei Nachkommastellen). Komma und Punkt als Dezimaltrenner, ein angehaengtes "€" ist erlaubt.
 */
export function parseBetragCents(text: string): number | null {
  const m = /^\s*(\d{1,3})(?:[.,](\d{1,2}))?\s*(?:€|eur|euro)?\s*$/i.exec(text);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0);
  return cents >= BETRAG_MIN_CENTS && cents <= BETRAG_MAX_CENTS ? cents : null;
}

/**
 * Vorgewählter Betrag aus der Adresse (`/gutschein/?betrag=100`, z. B. von der Betragswahl auf ristorantestoria.de/gutschein-muenchen/).
 * Gilt nur, was auch im Freitextfeld bezahlt werden dürfte (10 bis 500 Euro); alles andere, auch ein fehlender Parameter, ergibt null
 * und das Formular startet wie gewohnt.
 */
export function betragAusUrlCents(wert: string | null | undefined): number | null {
  if (!wert) return null;
  return parseBetragCents(wert);
}

/** Betrag in Cent als Text für das Freitextfeld: "100" bzw. "12,50". */
export function betragAlsText(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace(".", ",");
}

/**
 * Betrag fuer die Anzeige im Gutschein: ein gueltiger Betrag wie eingegeben, ein zu kleiner oder zu grosser wird auf die Grenze gezogen,
 * bei unlesbarer Eingabe bleibt der zuletzt gueltige stehen. Nur Anzeige, bezahlt wird nur ein Betrag, den `parseBetragCents` annimmt.
 */
export function vorschauBetragCents(text: string, zuletztGueltig: number): number {
  const exakt = parseBetragCents(text);
  if (exakt !== null) return exakt;
  const zahl = parseFloat(text.replace(",", "."));
  if (!Number.isFinite(zahl)) return zuletztGueltig;
  return Math.min(Math.max(Math.round(zahl * 100), BETRAG_MIN_CENTS), BETRAG_MAX_CENTS);
}

const EURO = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
/** `7500` -> "75,00 €" (mit geschuetztem Leerzeichen, damit der Betrag nie umbricht). */
export const formatEuro = (cents: number): string => EURO.format(cents / 100);

/** Der Text, der auf dem Gutschein unter "Geschenkgutschein" steht (nie leer). */
export function gedruckterAnlass(motiv: GutscheinMotiv, wahl: AnlassWahl, eigen: string): string {
  if (wahl === "eigen") return eigen.trim() || STANDARD_ANLASS[motiv];
  if (wahl === "standard") return STANDARD_ANLASS[motiv];
  return ANLASS_VORGABEN.find((v) => v.id === wahl)?.text ?? STANDARD_ANLASS[motiv];
}

/**
 * Auswahl im Feld "Anlass" nach dem Klick auf ein Motiv (Mockup 03): ein eigener Anlass bleibt, sonst passt sich die Auswahl dem Motiv an
 * (Geburtstag druckt "Alles Gute zum Geburtstag", die anderen ihren Vorgabetext). Auch die Kacheln zeigen so, was der Klick ergäbe.
 */
export function wahlNachMotivwechsel(motiv: GutscheinMotiv, wahl: AnlassWahl): AnlassWahl {
  if (wahl === "eigen") return "eigen";
  return motiv === "geburtstag" ? "geburtstag" : "standard";
}

/**
 * Was als `occasion` an den Server geht: `null`, wenn der Kaeufer die Vorgabe des Motivs nicht aendert (der Server druckt dann den
 * Standard), sonst der gewaehlte oder eigene Text.
 */
export function anlassFuerServer(motiv: GutscheinMotiv, wahl: AnlassWahl, eigen: string): string | null {
  const text = gedruckterAnlass(motiv, wahl, eigen);
  return text === STANDARD_ANLASS[motiv] ? null : text.slice(0, GRENZEN.anlass);
}

/** Leerraum ringsum weg; leer = es wird nichts gedruckt. */
export const druckText = (roh: string): string => roh.trim();

const BERLIN = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" });

/** Ausstellungstag fuer die Zeile "Ausgestellt am ..." (heute, Berliner Kalendertag): `14.12.2026`. */
export function ausgestelltAmText(jetzt: Date): string {
  const teile = Object.fromEntries(BERLIN.formatToParts(jetzt).map((t) => [t.type, t.value]));
  return `${teile.day}.${teile.month}.${teile.year}`;
}

/**
 * "Gültig bis" wie auf dem gedruckten Gutschein: 31.12. des dritten Jahres nach der Ausstellung (Verjährungsfrist, §§ 195, 199 BGB).
 * Rechnet wie der Shop beim Anlegen des Gutscheins (`computeValidUntil` in supabase/functions/create-voucher-checkout: UTC-Jahr + 3);
 * MAESTRO druckt dieses Datum als `31.12.2029`. Ausgestellt am 13.12.2026 ergibt `31.12.2029`.
 */
export function gueltigBisText(jetzt: Date): string {
  return `31.12.${jetzt.getUTCFullYear() + 3}`;
}
