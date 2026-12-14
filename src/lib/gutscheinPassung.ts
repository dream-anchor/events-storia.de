/**
 * Automatische Verkleinerung langer Texte auf dem Gutschein, wie im PDF.
 *
 * Gleiche Stufenleiter wie der PDF-Renderer in MAESTRO (apps/api/src/lib/gutschein-pdf.ts, Funktionen `einpassen` und
 * `baueBloecke`, Hauptschleife in `renderGutscheinPdf`): Stand origin/main 14.12.2026. Dort rechnet der Renderer in Millimetern mit
 * den Schriftmetriken; hier misst die Seite im Browser, wie oft ein Text umbricht und ob alles auf die Karte passt. Die Regeln
 * sind dieselben, nur die Messung ist eine andere. Diese Datei kennt weder React noch das DOM (Messung kommt von außen), damit
 * die Stufen ohne Browser prüfbar sind.
 *
 * Maße sind Faktoren auf die Wunschgröße des jeweiligen Elements (1 = Größe des freigegebenen Mockups, 0,5 = halb so groß).
 * Die Wunschgrößen des PDFs in u (1 u = 1 % der A4-Breite): Anlass 7,2 (Geburtstag) / 1,8 (Festlich) / 2,8 (Schlicht), Name 6,2,
 * von 2,8, Betrag 14 (17 ohne Name und Widmung), Widmung 2,4, Logo 11 hoch.
 *
 * Ausführen (Test): npx tsx --test src/lib/gutscheinPassung.test.ts
 */

/** Ein Schritt "kleiner": Schrift mal 0,92 (PDF: `mm * 0.92`). */
export const SCHRITT = 0.92;

/** Verdichtungsstufen (PDF `kompakt`): 0 = Mockup-Maße, 1 = Name, von und Anlass einzeilig + kleineres Logo, 2 = zusätzlich kleinerer Betrag. */
export const KOMPAKT_STUFEN = [0, 1, 2] as const;
export type Kompakt = (typeof KOMPAKT_STUFEN)[number];

/** Schriftgrößen der Widmung in u, von groß nach klein (PDF `WIDMUNG_STUFEN`); relativ zur ersten Stufe. */
export const WIDMUNG_STUFEN_U = [2.4, 2.2, 2.0, 1.8, 1.6] as const;
export const WIDMUNG_FAKTOREN: readonly number[] = WIDMUNG_STUFEN_U.map((u) => u / WIDMUNG_STUFEN_U[0]);

/** Höhe des Logos je Verdichtungsstufe in u (PDF: 11 / 9 / 7,5), relativ zu 11. */
export const LOGO_FAKTOREN: readonly number[] = [11, 9, 7.5].map((u) => u / 11);

/** Der Betrag wird ab Stufe 2 auf höchstens 10 u begrenzt (PDF `Math.min(betragMm, 10 * U)`). */
export const BETRAG_DECKEL_U = 10;
/** Untergrenze Betrag 6 u (PDF), Anlass und von 0,5 der Wunschgröße, Name 3,0 bzw. 2,2 u bei Wunsch 6,2 u. */
export const MIN_ANLASS = 0.5;
export const MIN_VON = 0.5;
export const MIN_NAME_STUFE_0 = 3.0 / 6.2;
export const MIN_NAME_AB_STUFE_1 = 2.2 / 6.2;

/** Die Faktoren, mit denen der Gutschein gezeichnet wird. Alles 1 = Größen des Mockups. */
export interface Passung {
  anlass: number;
  name: number;
  von: number;
  betrag: number;
  logo: number;
  widmung: number;
}
export const GRUNDMASS: Passung = { anlass: 1, name: 1, von: 1, betrag: 1, logo: 1, widmung: 1 };

/** Die drei Texte, deren Zeilenzahl gemessen wird. */
export type ZeilenElement = "anlass" | "name" | "von";

/**
 * Verkleinert in Schritten von 0,92, bis der Text höchstens `maxZeilen` Zeilen braucht oder `minFaktor` erreicht ist; bleibt es dann
 * zu lang, gilt `minFaktor` und der Text umbricht weiter (wie PDF `einpassen`: "Groesse beibehalten und umbrechen").
 * `zeilenBei(faktor)` liefert die Zeilenzahl, die der Text bei diesem Faktor hat (im Browser eine Messung, daher teuer).
 *
 * Ergebnis wie schrittweises Verkleinern (0,92^n, erster Schritt n, der passt), gesucht aber mit Halbierung statt Schritt für Schritt:
 * die Zeilenzahl wird mit kleinerer Schrift nie größer, also genügen ein paar Messungen statt bis zu zehn.
 */
export function einpassen(minFaktor: number, maxZeilen: number, zeilenBei: (faktor: number) => number): number {
  if (zeilenBei(1) <= maxZeilen) return 1;
  const faktorBei = (n: number) => Math.max(minFaktor, Math.pow(SCHRITT, n));
  let letzter = 1; // erster Schritt, bei dem die Untergrenze erreicht ist: dort gilt der Faktor, auch wenn er nicht passt
  while (faktorBei(letzter) > minFaktor + 1e-9) letzter += 1;
  let nein = 0; // bekannt: passt nicht
  let ja = letzter; // gilt als passend
  while (ja - nein > 1) {
    const mitte = Math.floor((nein + ja) / 2);
    if (zeilenBei(faktorBei(mitte)) <= maxZeilen) ja = mitte;
    else nein = mitte;
  }
  return faktorBei(ja);
}

export interface PassungsAufgabe {
  hatWidmung: boolean;
  /** Wunschgröße des Betrags in u: 17 ohne Name und Widmung (außer Geburtstag), sonst 14. Bestimmt den Deckel ab Stufe 2. */
  betragWunschU: number;
  /** Zeilenzahl eines Elements bei einem Größenfaktor (misst im Browser). */
  zeilen: (element: ZeilenElement, faktor: number) => number;
  /** Ob der Gutschein mit diesen Faktoren auf die Karte passt (misst im Browser). */
  passt: (passung: Passung) => boolean;
}

/**
 * Sucht die erste Stufe, auf der alles passt: je Verdichtungsstufe zuerst Anlass, Name und von einpassen, dann die Widmung
 * von groß nach klein. Passt keine Stufe, bleibt die letzte (kleinste) stehen, wie im PDF ("letzte Stufe, auch wenn es überläuft").
 */
export function passeAn(a: PassungsAufgabe): Passung {
  let letzte: Passung = GRUNDMASS;
  for (const kompakt of KOMPAKT_STUFEN) {
    const einzeilig = kompakt >= 1;
    const basis: Passung = {
      anlass: einpassen(MIN_ANLASS, einzeilig ? 1 : 2, (f) => a.zeilen("anlass", f)),
      name: einpassen(einzeilig ? MIN_NAME_AB_STUFE_1 : MIN_NAME_STUFE_0, einzeilig ? 1 : 2, (f) => a.zeilen("name", f)),
      von: einpassen(MIN_VON, einzeilig ? 1 : 2, (f) => a.zeilen("von", f)),
      betrag: kompakt >= 2 ? Math.min(1, BETRAG_DECKEL_U / a.betragWunschU) : 1,
      logo: LOGO_FAKTOREN[kompakt],
      widmung: 1,
    };
    for (const widmung of a.hatWidmung ? WIDMUNG_FAKTOREN : [1]) {
      letzte = { ...basis, widmung };
      if (a.passt(letzte)) return letzte;
    }
  }
  return letzte;
}
