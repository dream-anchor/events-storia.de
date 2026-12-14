/**
 * Gutschein-Vorschau (Kaufseite, MAESTRO-Modus): der Gutschein in drei Gestaltungen und zwei Formaten als HTML,
 * Port von `GS.voucher()` aus dem freigegebenen Mockup (maestro-cloud, docs/mockups/gutschein/gutschein.js).
 * Das CSS steht wörtlich in `gutschein-vorschau.css` (alle Klassen mit Präfix gs-, wirkt nur hier).
 *
 * Gegenüber dem Mockup, alle freigegeben (Antoine 14.12.2026, wie im echten PDF): oben das Storia-Logo statt des
 * Schriftzugs, kein Claim darunter; unter dem Rechtstext die Zeile "Mehrzweck-Gutschein · Ausgestellt am … · Aussteller: …";
 * unter dem Code die Zeile "Gültig bis …"; ein leeres "Von" druckt nichts (kein Platzhalter), der Rest rückt zusammen.
 * Die Standardtexte je Motiv kommen als `anlass` von außen (`STANDARD_ANLASS` in lib/gutscheinVorschau.ts).
 *
 * QR-Code und Code sind ein festes MUSTER (`gutscheinMusterQr.ts`), nie ein echter Code.
 */
import { memo, useRef, type CSSProperties, type ReactNode } from "react";
import storiaLogo from "@/assets/storia-logo.webp";
import { formatEuro, type GutscheinMotiv } from "@/lib/gutscheinVorschau";
import { MUSTER_CODE, MUSTER_QR } from "./gutscheinMusterQr";
import { useGutscheinPassung } from "./useGutscheinPassung";
import "./gutschein-vorschau.css";

export type GutscheinFormat = "a4" | "screen";

/** Akzentfarbe der Gestaltungen Schlicht und Geburtstag: Storia-Rot wie im echten PDF (Mockup: #c2410c, geändert auf Wunsch von Antoine 14.12.2026). */
const AKZENT = "#931f23";

/** Rechtstext: freigegebener Wortlaut, wie auf dem PDF (MAESTRO `RECHTSTEXT`, Antoine 10.12.2026). */
const RECHTSTEXT =
  "Dieser Gutschein ist gemäß der gesetzlichen Verjährungsfrist drei Jahre gültig. Die Frist beginnt mit dem Schluss des Jahres, in dem der Gutschein ausgestellt wurde (§§ 195, 199 BGB). Eine Barauszahlung des Gutscheinwertes oder eines Restguthabens ist ausgeschlossen.";
const EINLOESE_ORT = "Einlösbar im Restaurant.";
const EINLOESE_HINWEIS = "Einlösbar im Restaurant. Beim Besuch einfach den Code vorzeigen.";
/** Aussteller wie im Muster-PDF aus MAESTRO (Betriebsdaten des Mandanten). */
const AUSSTELLER = "Speranza GmbH, Karlstr. 47A, 80333 München";

const star = (x: number, y: number, r: number, fill: string, op: number, key: string) => (
  <path
    key={key}
    d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z`}
    fill={fill}
    opacity={op}
  />
);
const rau = (x: number, y: number, s: number, fill: string, key: string) => (
  <path key={key} d={`M${x} ${y - s}L${x + s} ${y}L${x} ${y + s}L${x - s} ${y}z`} fill={fill} />
);
const konfetti = (x: number, y: number, w: number, h: number, rot: number, c: string, key: string) => (
  <rect key={key} x={x} y={y} width={w} height={h} rx={0.6} fill={c} transform={`rotate(${rot} ${x + w / 2} ${y + h / 2})`} />
);

/** Hintergrund und Zierrahmen je Gestaltung (Mockup `deko()`). */
function Deko({ motiv, format }: { motiv: GutscheinMotiv; format: GutscheinFormat }) {
  const a4 = format === "a4";
  const W = a4 ? 210 : 300;
  const H = a4 ? 297 : 240;
  const g: ReactNode[] = [];
  if (motiv === "festlich") {
    const gold = "#d9b872";
    g.push(<rect key="r1" x={7} y={7} width={W - 14} height={H - 14} rx={1.5} fill="none" stroke={gold} strokeWidth={0.7} />);
    g.push(<rect key="r2" x={10} y={10} width={W - 20} height={H - 20} rx={1} fill="none" stroke={gold} strokeWidth={0.25} />);
    ([[7, 7], [W - 7, 7], [7, H - 7], [W - 7, H - 7]] as const).forEach((p, i) => {
      g.push(rau(p[0], p[1], 3.2, "#3b1c0c", `ea${i}`), rau(p[0], p[1], 2.2, gold, `eb${i}`));
    });
    const pts = a4
      ? [[32, 40, 3], [176, 62, 2], [24, 118, 1.6], [186, 150, 2.4], [30, 226, 2], [172, 252, 3], [150, 30, 1.4], [60, 262, 1.6]]
      : [[40, 36, 3], [262, 48, 2], [20, 144, 1.6], [280, 156, 2.2], [150, 22, 1.4], [60, 211, 1.8], [250, 206, 2.6]];
    pts.forEach((p, i) => g.push(star(p[0], p[1], p[2], gold, 0.55, `s${i}`)));
  } else if (motiv === "schlicht") {
    g.push(<rect key="r1" x={9} y={9} width={W - 18} height={H - 18} fill="none" stroke="#c9bb99" strokeWidth={0.35} />);
    g.push(<rect key="r2" x={11.5} y={11.5} width={W - 23} height={H - 23} fill="none" stroke="#c9bb99" strokeWidth={0.15} />);
    [9, H - 9].forEach((y, i) =>
      g.push(
        <g key={`ra${i}`} transform={`translate(${W / 2} ${y})`}>
          {rau(0, 0, 3, "#fffdf8", "a")}
          <path d="M0 -3L3 0L0 3L-3 0z" fill="none" stroke={AKZENT} strokeWidth={0.5} />
        </g>,
      ),
    );
  } else if (a4) {
    g.push(
      <circle key="c1" cx={195} cy={14} r={56} fill={AKZENT} />,
      <circle key="c2" cx={12} cy={286} r={62} fill="#c8d6bc" />,
      <circle key="c3" cx={14} cy={40} r={20} fill="#f1bf68" />,
      <circle key="c4" cx={196} cy={268} r={24} fill="#f1bf68" />,
      <circle key="c5" cx={170} cy={70} r={6} fill="#f6e0b8" />,
    );
    (
      [
        [40, 12, 6, 2.4, 30, AKZENT], [70, 6, 5, 2, -20, "#7a8f64"], [104, 14, 6, 2.4, 50, "#f1bf68"], [138, 5, 5, 2, 12, "#4a2511"],
        [24, 74, 5, 2, -40, "#7a8f64"], [186, 104, 6, 2.4, 20, AKZENT], [178, 196, 5, 2, 60, "#4a2511"], [22, 214, 6, 2.4, -25, AKZENT],
        [70, 288, 6, 2.4, 25, "#f1bf68"], [110, 284, 5, 2, -30, "#7a8f64"],
      ] as const
    ).forEach((k, i) => g.push(konfetti(k[0], k[1], k[2], k[3], k[4], k[5], `k${i}`)));
    g.push(
      <circle key="d1" cx={48} cy={270} r={1.6} fill={AKZENT} />,
      <circle key="d2" cx={150} cy={288} r={1.4} fill="#7a8f64" />,
      <circle key="d3" cx={196} cy={140} r={1.6} fill="#f1bf68" />,
      <circle key="d4" cx={14} cy={150} r={1.6} fill="#4a2511" />,
    );
  } else {
    g.push(
      <circle key="c1" cx={288} cy={12} r={48} fill={AKZENT} />,
      <circle key="c2" cx={6} cy={238} r={52} fill="#c8d6bc" />,
      <circle key="c3" cx={12} cy={29} r={18} fill="#f1bf68" />,
      <circle key="c4" cx={290} cy={228} r={22} fill="#f1bf68" />,
    );
    (
      [
        [40, 10, 6, 2.4, 30, AKZENT], [80, 6, 5, 2, -20, "#7a8f64"], [130, 11, 6, 2.4, 50, "#f1bf68"], [200, 7, 5, 2, 12, "#4a2511"],
        [30, 144, 5, 2, -40, "#7a8f64"], [280, 130, 6, 2.4, 20, AKZENT], [120, 230, 5, 2, 60, "#4a2511"], [220, 228, 6, 2.4, -25, AKZENT],
      ] as const
    ).forEach((k, i) => g.push(konfetti(k[0], k[1], k[2], k[3], k[4], k[5], `k${i}`)));
  }
  return (
    <svg className="gs-deko" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {g}
    </svg>
  );
}

/** Muster-QR (Mockup `qrSvg()`), weiße Fläche mit Ruhezone. */
function MusterQr({ farbe }: { farbe: string }) {
  const s = MUSTER_QR.groesse;
  return (
    <svg className="qr" viewBox={`0 0 ${s} ${s}`} shapeRendering="crispEdges" role="img" aria-label="Muster-QR-Code, kein gültiger Code">
      <rect width={s} height={s} fill="#fff" />
      <path d={MUSTER_QR.pfad} fill={farbe} />
    </svg>
  );
}

export interface GutscheinVorschauProps {
  motiv: GutscheinMotiv;
  format: GutscheinFormat;
  betragCents: number;
  /** Gedruckter Anlass (nie leer, siehe `gedruckterAnlass`). */
  anlass: string;
  /** Leer = es wird nichts gedruckt. */
  name?: string;
  widmung?: string;
  von?: string;
  /** `14.12.2026`, für die Zeile "Ausgestellt am". */
  ausgestelltAm: string;
  /** `31.12.2029`, für die Zeile "Gültig bis" unter dem Code (siehe `gueltigBisText`). */
  gueltigBis: string;
  /** Roter "Muster"-Stempel über dem QR-Code. */
  muster?: boolean;
  /** Lange Texte automatisch verkleinern wie im PDF (siehe `useGutscheinPassung`). Standard: ja. */
  anpassen?: boolean;
}

function GutscheinVorschauRoh({ motiv, format, betragCents, anlass, name = "", widmung = "", von = "", ausgestelltAm, gueltigBis, muster = false, anpassen = true }: GutscheinVorschauProps) {
  const hatW = widmung.trim() !== "";
  const hatN = name.trim() !== "";
  const hatV = von.trim() !== "";
  // Ohne Name und Widmung rückt alles zusammen und wird größer (Mockup, PDF: `ohneBeides`)
  const lang = (hatN ? "" : " gs-ohnename") + (hatW ? "" : " gs-ohnetext");
  const qrFarbe = motiv === "festlich" ? "#2c160a" : "#17110b";
  const logo = <img src={storiaLogo} alt="Storia" decoding="async" />;
  const zeilen = widmung.split("\n");

  // Lange Texte verkleinern sich wie im PDF; der Betrag hat dort 17 u Wunschgröße, wenn weder Name noch Widmung dastehen (außer Geburtstag)
  const wurzel = useRef<HTMLDivElement>(null);
  const betragWunschU = !hatN && !hatW && motiv !== "geburtstag" ? 17 : 14;
  useGutscheinPassung(wurzel, anpassen, { format, hatWidmung: hatW, betragWunschU }, [motiv, betragCents, anlass, name, widmung, von]);

  return (
    <div ref={wurzel} className={`gs gs-${motiv} gs-${format}${lang}`} style={{ "--akzent": AKZENT } as CSSProperties}>
      <div className="gs-skala">
        <Deko motiv={motiv} format={format} />
        <div className="gs-in">
          <div className="gs-logo">{motiv === "festlich" ? <span className="gs-logo-platte">{logo}</span> : logo}</div>
          <div className="gs-kopf">
            <div className="gs-titel">Geschenkgutschein</div>
            <div className="gs-anlass">{anlass}</div>
          </div>
          {hatN && (
            <div className="gs-fuer">
              <span className="gs-lab">für</span>
              <span className="gs-name">{name}</span>
            </div>
          )}
          {hatW && (
            <p className="gs-widmung">
              „
              {zeilen.map((z, i) => (
                <span key={i}>
                  {i > 0 && <br />}
                  {z}
                </span>
              ))}
              “
            </p>
          )}
          <div className="gs-betrag">
            <span className="gs-lab">im Wert von</span>
            <b>{formatEuro(betragCents)}</b>
          </div>
          {hatV && (
            <div className="gs-von">
              <span className="gs-lab">von</span>
              <span className="gs-vt">{von}</span>
            </div>
          )}
          <div className="gs-fuss">
            <div className="gs-qr">
              <MusterQr farbe={qrFarbe} />
              {muster && <span className="gs-muster">Muster</span>}
            </div>
            <div className="gs-codebox">
              <span className="gs-lab">Gutschein-Code</span>
              <b className="gs-code">{MUSTER_CODE}</b>
              <span className="gs-bis">{`Gültig bis ${gueltigBis}`}</span>
              <span className="gs-einl">{EINLOESE_HINWEIS}</span>
            </div>
          </div>
          <div className="gs-gueltig">
            <b>{EINLOESE_ORT}</b>
            <span className="gs-recht">{RECHTSTEXT}</span>
            <span className="gs-aussteller">{`Mehrzweck-Gutschein · Ausgestellt am ${ausgestelltAm} · Aussteller: ${AUSSTELLER}`}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Rein aus den Eigenschaften gezeichnet: die Mini-Vorschauen der Kacheln rechnen nicht bei jedem Tastendruck neu. */
export const GutscheinVorschau = memo(GutscheinVorschauRoh);
