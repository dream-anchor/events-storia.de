/**
 * Misst im Browser, wie der Gutschein bei langen Texten verkleinert werden muss, und setzt das Ergebnis als CSS-Variablen
 * (--k-anlass, --k-name, --k-von, --k-betrag, --k-logo, --k-widmung: Faktor auf die Wunschgröße, 1 = Größe des Mockups) auf die
 * Wurzel `.gs`. Die Regeln (Stufen, Untergrenzen, Zeilenzahlen) stehen in `lib/gutscheinPassung.ts` und sind die des PDF-Renderers
 * in MAESTRO; hier steht nur die Messung: Zeilen zählen und prüfen, ob alles auf die Karte passt.
 *
 * Gemessen wird mit Layoutwerten (getBoundingClientRect geteilt durch den Maßstab einer eventuellen CSS-Skalierung der Kachel),
 * damit die Kacheln, die per transform: scale verkleinert werden, genau dasselbe Ergebnis haben wie die große Vorschau.
 */
import { useEffect, useLayoutEffect, useSyncExternalStore, type RefObject } from "react";
import { GRUNDMASS, passeAn, type Passung, type ZeilenElement } from "@/lib/gutscheinPassung";

type Format = "a4" | "screen";

const FAKTOREN = ["anlass", "name", "von", "betrag", "logo", "widmung"] as const;

const setzeFaktoren = (wurzel: HTMLElement, p: Passung) => {
  for (const k of FAKTOREN) wurzel.style.setProperty(`--k-${k}`, String(p[k]));
};

/** Wie viele Zeilen der Text eines Elements belegt (jede Zeile hat Textfragmente mit nahezu gleicher Oberkante). */
function zaehleZeilen(el: Element): number {
  const bereich = document.createRange();
  bereich.selectNodeContents(el);
  const rechtecke = Array.from(bereich.getClientRects())
    .filter((r) => r.width > 0 && r.height > 0)
    .sort((a, b) => a.top - b.top);
  let zeilen = 0;
  let oberkante = -Infinity;
  for (const r of rechtecke) {
    // eine neue Zeile beginnt, wenn die Oberkante deutlich unter der der aktuellen liegt (Schrift-Ersatzglyphen verschieben um weniger)
    if (r.top - oberkante > r.height * 0.6) {
      zeilen += 1;
      oberkante = r.top;
    }
  }
  return zeilen;
}

const ELEMENT_KLASSE: Record<ZeilenElement, string> = { anlass: ".gs-anlass", name: ".gs-name", von: ".gs-vt" };

export interface PassungsOptionen {
  format: Format;
  hatWidmung: boolean;
  /** Wunschgröße des Betrags in u (17 ohne Name und Widmung, außer Geburtstag; sonst 14). */
  betragWunschU: number;
}

/** Misst und setzt die Faktoren. Gibt die gewählte Passung zurück, oder null, wenn gerade nichts zu messen ist (nicht sichtbar). */
export function passeGutscheinAn(wurzel: HTMLElement, o: PassungsOptionen): Passung | null {
  const skala = wurzel.querySelector<HTMLElement>(".gs-skala");
  const innen = wurzel.querySelector<HTMLElement>(".gs-in");
  const layoutBreite = parseFloat(getComputedStyle(wurzel).width);
  if (!skala || !innen || !(layoutBreite > 0)) return null;

  setzeFaktoren(wurzel, GRUNDMASS);
  // Maßstab einer CSS-Skalierung von außen (Kachel): 1 in der großen Vorschau
  const massstab = wurzel.getBoundingClientRect().width / layoutBreite;
  const toleranz = 0.5 * massstab;

  const zeilen = (element: ZeilenElement, faktor: number): number => {
    const el = wurzel.querySelector(ELEMENT_KLASSE[element]);
    if (!el) return 1;
    wurzel.style.setProperty(`--k-${element}`, String(faktor));
    const n = zaehleZeilen(el);
    wurzel.style.setProperty(`--k-${element}`, "1");
    return n;
  };

  // Das Format ist fest (A4 bzw. 5:4) und wächst nie. Es passt, wenn (1) die letzte Zeile (Gültigkeitshinweis) noch innerhalb des Rahmens
  // endet und (2) sich keine zwei Blöcke überlagern. Zu 1: wird der Inhalt zu hoch, schiebt er die letzte Zeile unter den Rahmen (Flex bzw.
  // Grid läuft nach unten über). Zu 2: im 5:4-Raster reicht der Block mit QR-Code und Code über vier Zeilen; ist er höher als diese Zeilen,
  // läuft er in die letzte Zeile, ohne dass das Raster wächst. Das sieht Punkt 1 nicht.
  const kinder = Array.from(innen.children);
  const passt = (p: Passung): boolean => {
    setzeFaktoren(wurzel, p);
    const letztes = innen.lastElementChild;
    if (!letztes) return true;
    const stil = getComputedStyle(innen);
    const untenFrei = innen.getBoundingClientRect().bottom - parseFloat(stil.paddingBottom) * massstab;
    const letztesUnten = letztes.getBoundingClientRect().bottom + parseFloat(getComputedStyle(letztes).marginBottom) * massstab;
    if (letztesUnten > untenFrei + toleranz) return false;
    const r = kinder.map((k) => k.getBoundingClientRect());
    for (let a = 0; a < r.length; a += 1) {
      for (let b = a + 1; b < r.length; b += 1) {
        const breite = Math.min(r[a].right, r[b].right) - Math.max(r[a].left, r[b].left);
        const hoehe = Math.min(r[a].bottom, r[b].bottom) - Math.max(r[a].top, r[b].top);
        if (breite > toleranz && hoehe > toleranz) return false;
      }
    }
    return true;
  };

  const ergebnis = passeAn({ hatWidmung: o.hatWidmung, betragWunschU: o.betragWunschU, zeilen, passt });
  setzeFaktoren(wurzel, ergebnis);
  return ergebnis;
}

/* ---- Schriften: nach dem Laden der Webfonts ändern sich die Textbreiten, dann muss neu gemessen werden ---- */
const SCHRIFTEN = [
  'normal 400 16px "GS Newsreader"',
  'italic 400 16px "GS Newsreader"',
  'normal 500 16px "GS Manrope"',
  'normal 700 16px "GS Manrope"',
];
let schriftStand = 0;
const hoerer = new Set<() => void>();
let schriftenAngestossen = false;

function schriftenAnstossen() {
  if (schriftenAngestossen || typeof document === "undefined" || !document.fonts) return;
  schriftenAngestossen = true;
  const gewechselt = () => {
    schriftStand += 1;
    hoerer.forEach((h) => h());
  };
  document.fonts.addEventListener("loadingdone", gewechselt);
  // schon geladene Schriften melden nichts mehr: einmal nach dem Laden ausdrücklich neu messen
  for (const s of SCHRIFTEN) void document.fonts.load(s).then(gewechselt, () => undefined);
}

const abonniere = (h: () => void) => {
  schriftenAnstossen();
  hoerer.add(h);
  return () => void hoerer.delete(h);
};
const schriftStandJetzt = () => schriftStand;

/**
 * Hängt die Anpassung an eine Gutschein-Wurzel: misst nach jeder Änderung von Inhalt, Motiv oder Format (vor dem Zeichnen, kein
 * Flackern), nach dem Laden der Schriften und bei geänderter Breite.
 */
export function useGutscheinPassung(wurzel: RefObject<HTMLDivElement>, aktiv: boolean, o: PassungsOptionen, inhalt: readonly unknown[]) {
  const schriften = useSyncExternalStore(abonniere, schriftStandJetzt, () => 0);
  const { format, hatWidmung, betragWunschU } = o;

  useLayoutEffect(() => {
    const el = wurzel.current;
    if (!aktiv || !el) return;
    passeGutscheinAn(el, { format, hatWidmung, betragWunschU });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktiv, format, hatWidmung, betragWunschU, schriften, wurzel, ...inhalt]);

  useEffect(() => {
    const el = wurzel.current;
    if (!aktiv || !el || typeof ResizeObserver === "undefined") return;
    let letzteBreite = parseFloat(getComputedStyle(el).width);
    const beobachter = new ResizeObserver(() => {
      const breite = parseFloat(getComputedStyle(el).width);
      if (Math.abs(breite - letzteBreite) < 0.5) return;
      letzteBreite = breite;
      passeGutscheinAn(el, { format, hatWidmung, betragWunschU });
    });
    beobachter.observe(el);
    return () => beobachter.disconnect();
  }, [aktiv, format, hatWidmung, betragWunschU, wurzel]);
}
