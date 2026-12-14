/**
 * Vorschau in den Kacheln von "Schritt 1 · Gestaltung wählen": dieselbe A4-Vorschau wie rechts (Ausdruck, Hochformat), nur verkleinert.
 * Kein eigenes Mini-Layout und nicht das Querformat: die Komponente `GutscheinVorschau` wird in der Breite der großen A4-Vorschau
 * (420 px) gezeichnet und mit CSS `transform: scale` auf die Kachelbreite verkleinert (Antoine 14.12.2026). Dadurch brechen die Texte
 * in der Kachel genau wie in der großen Vorschau um, und die automatische Verkleinerung langer Texte gibt dasselbe Ergebnis.
 */
import { useDeferredValue, useLayoutEffect, useRef } from "react";
import { GutscheinVorschau, type GutscheinVorschauProps } from "./GutscheinVorschau";

/** Breite, in der die Kachel gezeichnet wird: die der großen A4-Vorschau (`.vorschau-a4`, höchstens 420 px). */
export const KACHEL_BEZUGSBREITE = 420;

export function GutscheinKachel(props: Omit<GutscheinVorschauProps, "format" | "muster">) {
  // Die Kacheln dürfen dem Tippen um einen Takt hinterherlaufen: sonst misst jeder Tastendruck vier Vorschauen statt einer.
  const betragCents = useDeferredValue(props.betragCents);
  const anlass = useDeferredValue(props.anlass);
  const name = useDeferredValue(props.name);
  const von = useDeferredValue(props.von);
  const widmung = useDeferredValue(props.widmung);
  const rahmen = useRef<HTMLSpanElement>(null);
  const innen = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const r = rahmen.current;
    const i = innen.current;
    if (!r || !i) return;
    const setze = () => {
      i.style.transform = `scale(${r.clientWidth / KACHEL_BEZUGSBREITE})`;
    };
    setze();
    if (typeof ResizeObserver === "undefined") return;
    const beobachter = new ResizeObserver(setze);
    beobachter.observe(r);
    return () => beobachter.disconnect();
  }, []);

  return (
    <span ref={rahmen} className="mini-rahmen">
      <span ref={innen} className="mini-innen" style={{ width: KACHEL_BEZUGSBREITE }}>
        <GutscheinVorschau {...props} betragCents={betragCents} anlass={anlass} name={name} von={von} widmung={widmung} format="a4" muster />
      </span>
    </span>
  );
}
