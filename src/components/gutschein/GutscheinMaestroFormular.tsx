/**
 * Kaufformular für Gutscheine, die MAESTRO ausstellt (Seite /gutschein im MAESTRO-Modus): vier Schritte links, rechts die mitlaufende
 * Vorschau. Nachbau des freigegebenen Mockups 03-shop-formular.html (maestro-cloud, docs/mockups/gutschein) — Aufbau, Texte und
 * CSS wörtlich (`gutschein-formular.css`), ohne den Rahmen der Mockup-Seite (Navigation, Überschrift, Beispieldaten-Hinweis,
 * zweite Erklär-Kachelreihe). Zusätzlich, rechtlich nötig: AGB-Zustimmung und Hinweis zur Zahlung in der Zusammenfassung.
 * Auf Wunsch von Antoine (14.12.2026) zeigen die Kacheln in Schritt 1 dieselbe A4-Vorschau wie rechts, nur verkleinert (`GutscheinKachel`).
 *
 * Die Komponente sammelt und prüft nur. Den Aufruf von `create-voucher-checkout` und die Weiterleitung zu Stripe macht die Seite
 * (`onSubmit`), der Datenfluss zum Server bleibt damit unverändert: amount_cents, purchaser_email, purchaser_name, recipient_name,
 * message, language, design, occasion.
 */
import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  anlassFuerServer,
  ANLASS_VORGABEN,
  ausgestelltAmText,
  gueltigBisText,
  BETRAG_SCHNELLWAHL_CENTS,
  betragAlsText,
  druckText,
  formatEuro,
  gedruckterAnlass,
  GRENZEN,
  GUTSCHEIN_MOTIVE,
  parseBetragCents,
  vorschauBetragCents,
  wahlNachMotivwechsel,
  type AnlassWahl,
  type GutscheinMotiv,
} from "@/lib/gutscheinVorschau";
import { GutscheinKachel } from "./GutscheinKachel";
import { GutscheinVorschau, type GutscheinFormat } from "./GutscheinVorschau";
import "./gutschein-formular.css";

/** Was der Server für den Kauf bekommt (siehe `create-voucher-checkout`). */
export interface MaestroKaufDaten {
  amountCents: number;
  purchaserEmail: string;
  purchaserName: string | null;
  recipientName: string | null;
  message: string | null;
  design: GutscheinMotiv;
  /** `null`, solange der Käufer die Vorgabe des Motivs nicht ändert: der Server druckt dann den Standard. */
  occasion: string | null;
}

/** Texte, die Formular und Seite gemeinsam haben (AGB, Fehlermeldungen, Zahlungshinweis). */
export interface GemeinsameTexte {
  agbPre: string;
  agbTerms: string;
  agbAnd: string;
  agbPrivacy: string;
  agbPost: string;
  errAmount: string;
  errEmail: string;
  errAgb: string;
  loading: string;
  checkoutHint: string;
}

interface Props {
  isDE: boolean;
  t: GemeinsameTexte;
  loading: boolean;
  onSubmit: (daten: MaestroKaufDaten) => void;
  /** Vorgewählter Betrag (z. B. aus `?betrag=` in der Adresse), schon geprüft; ohne ihn startet das Formular mit 75 Euro. */
  startBetragCents?: number | null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const Haken = () => (
  <svg className="ic klein" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

/** Pfeiltasten in einer Radiogruppe: wählt den Nachbarn und setzt den Fokus dorthin (Gruppe = alle Radios in der umgebenden radiogroup). */
function pfeiltasten(e: KeyboardEvent<HTMLButtonElement>, index: number, anzahl: number, waehle: (i: number) => void) {
  const schritt = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
  if (!schritt) return;
  e.preventDefault();
  const i = (index + schritt + anzahl) % anzahl;
  waehle(i);
  (e.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLElement>('[role="radio"]')[i])?.focus();
}

const GutscheinMaestroFormular = ({ isDE, t, loading, onSubmit, startBetragCents }: Props) => {
  const x = isDE ? TEXTE.de : TEXTE.en;
  const [motiv, setMotiv] = useState<GutscheinMotiv>("festlich");
  const [fmt, setFmt] = useState<GutscheinFormat>("a4");
  const [betragText, setBetragText] = useState(() => betragAlsText(startBetragCents ?? 7500));
  const [letzterBetrag, setLetzterBetrag] = useState(startBetragCents ?? 7500);
  const [name, setName] = useState("");
  const [von, setVon] = useState("");
  const [wahl, setWahl] = useState<AnlassWahl>("standard");
  const [eigen, setEigen] = useState("");
  const [widmung, setWidmung] = useState("");
  const [email, setEmail] = useState("");
  const [agb, setAgb] = useState(false);
  const betragFeld = useRef<HTMLInputElement>(null);
  const { ausgestelltAm, gueltigBis } = useMemo(() => {
    const jetzt = new Date();
    return { ausgestelltAm: ausgestelltAmText(jetzt), gueltigBis: gueltigBisText(jetzt) };
  }, []);

  const betragOk = parseBetragCents(betragText) !== null;
  const vorschauCents = vorschauBetragCents(betragText, letzterBetrag);
  const anlass = gedruckterAnlass(motiv, wahl, eigen);

  const aendereBetrag = (text: string) => {
    setBetragText(text);
    const cents = parseBetragCents(text);
    if (cents !== null) setLetzterBetrag(cents);
  };
  const waehleMotiv = (m: GutscheinMotiv) => {
    setMotiv(m);
    // wie im Mockup: ein gewählter Anlass bleibt, sonst passt sich die Auswahl dem Motiv an
    setWahl(wahlNachMotivwechsel(m, wahl));
  };

  const absenden = (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const amountCents = parseBetragCents(betragText);
    if (amountCents === null) {
      toast.error(t.errAmount);
      betragFeld.current?.focus();
      return;
    }
    if (!EMAIL.test(email.trim())) {
      toast.error(t.errEmail);
      return;
    }
    if (!agb) {
      toast.error(t.errAgb);
      return;
    }
    onSubmit({
      amountCents,
      purchaserEmail: email.trim(),
      purchaserName: druckText(von) || null,
      recipientName: druckText(name) || null,
      message: druckText(widmung) || null,
      design: motiv,
      occasion: anlassFuerServer(motiv, wahl, eigen),
    });
  };

  return (
    <div className="gsf">
      <div className="shop-seite">
        <div className="shop-layout">
          <form onSubmit={absenden} noValidate>
            <div className="schritt">
              <span className="nr">{x.schritt} 1</span>
              <h3>{x.s1Titel}</h3>
              <div className="kacheln" role="radiogroup" aria-label={x.s1Gruppe}>
                {GUTSCHEIN_MOTIVE.map((m, i) => {
                  const on = m === motiv;
                  return (
                    // Die Überschrift der Variante steht ÜBER dem Kasten; der Kasten enthält nur den verkleinerten A4-Gutschein (plus Rahmen und Haken)
                    <div key={m} className="kachel">
                      <label id={`gsf-motiv-${m}`} htmlFor={`gsf-motiv-wahl-${m}`} className="kachel-titel">{x.motive[m]}</label>
                      <button
                        id={`gsf-motiv-wahl-${m}`}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-labelledby={`gsf-motiv-${m}`}
                        tabIndex={on ? 0 : -1}
                        className={`wahl${on ? " on" : ""}`}
                        onClick={() => waehleMotiv(m)}
                        onKeyDown={(e) => pfeiltasten(e, i, GUTSCHEIN_MOTIVE.length, (n) => waehleMotiv(GUTSCHEIN_MOTIVE[n]))}
                      >
                        <span className="haken"><Haken /></span>
                        <span className="mini" aria-hidden="true">
                          <GutscheinKachel
                            motiv={m}
                            betragCents={vorschauCents}
                            anlass={m === motiv ? anlass : gedruckterAnlass(m, wahlNachMotivwechsel(m, wahl), eigen)}
                            name={name}
                            von={von}
                            widmung={widmung}
                            ausgestelltAm={ausgestelltAm}
                            gueltigBis={gueltigBis}
                          />
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="muted klein-text" style={{ margin: "12px 0 8px" }}>{x.s1Hinweis}</div>
            </div>

            <div className="schritt">
              <span className="nr">{x.schritt} 2</span>
              <h3>{x.s2Titel}<Pflicht /></h3>
              <div className="muted klein-text" style={{ margin: "0 0 8px" }}>{x.schnellwahl}</div>
              <div className="chips" role="radiogroup" aria-label={x.s2Gruppe}>
                {BETRAG_SCHNELLWAHL_CENTS.map((c, i) => {
                  const on = c === vorschauCents;
                  // keine Schnellwahl getroffen (freier Betrag): trotzdem erreicht die Tab-Taste die Gruppe, über die erste Schaltfläche
                  const ersteTaste = i === 0 && !BETRAG_SCHNELLWAHL_CENTS.some((w) => w === vorschauCents);
                  return (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      tabIndex={on || ersteTaste ? 0 : -1}
                      className={`chip${on ? " on" : ""}`}
                      onClick={() => aendereBetrag(String(c / 100))}
                      onKeyDown={(e) => pfeiltasten(e, i, BETRAG_SCHNELLWAHL_CENTS.length, (n) => aendereBetrag(String(BETRAG_SCHNELLWAHL_CENTS[n] / 100)))}
                    >
                      {formatEuro(c).replace(" ", " ")}
                    </button>
                  );
                })}
              </div>
              <div className="eingabe-feld" style={{ maxWidth: 240 }}>
                <label htmlFor="gsf-betrag">{x.betragLabel}</label>
                <input
                  id="gsf-betrag"
                  ref={betragFeld}
                  inputMode="decimal"
                  autoComplete="off"
                  value={betragText}
                  onChange={(e) => aendereBetrag(e.target.value)}
                  aria-invalid={!betragOk}
                  aria-describedby="gsf-bhilfe"
                />
                <span className="hilfe" id="gsf-bhilfe" style={betragOk ? undefined : { color: "#a32a22" }}>
                  {betragOk ? x.betragHilfe : x.betragFehler(formatEuro(vorschauCents).replace(" ", " "))}
                </span>
              </div>
            </div>

            <div className="schritt">
              <span className="nr">{x.schritt} 3</span>
              <h3>{x.s3Titel}</h3>
              <div className="zwei-spalten">
                <div className="eingabe-feld">
                  <label htmlFor="gsf-name">{x.nameLabel}</label>
                  <input id="gsf-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={GRENZEN.name} autoComplete="off" placeholder={x.namePlatzhalter} />
                  <span className="hilfe">{x.nameHilfe}</span>
                </div>
                <div className="eingabe-feld">
                  <label htmlFor="gsf-von">{x.vonLabel}</label>
                  <input id="gsf-von" value={von} onChange={(e) => setVon(e.target.value)} maxLength={GRENZEN.von} autoComplete="off" />
                </div>
              </div>
              <div className="eingabe-feld">
                <label htmlFor="gsf-anlass">{x.anlassLabel}</label>
                <select id="gsf-anlass" value={wahl} onChange={(e) => setWahl(e.target.value as AnlassWahl)}>
                  {ANLASS_VORGABEN.map((v) => (
                    <option key={v.id} value={v.id}>{x.anlass[v.id]}</option>
                  ))}
                  <option value="standard">{x.anlass.standard}</option>
                  <option value="eigen">{x.anlass.eigen}</option>
                </select>
              </div>
              {wahl === "eigen" && (
                <div className="eingabe-feld">
                  <label htmlFor="gsf-eigen">{x.eigenLabel}</label>
                  <input id="gsf-eigen" value={eigen} onChange={(e) => setEigen(e.target.value)} maxLength={GRENZEN.anlass} placeholder={x.eigenPlatzhalter} />
                </div>
              )}
              <div className="eingabe-feld">
                <label htmlFor="gsf-widmung">{x.widmungLabel}</label>
                <textarea id="gsf-widmung" value={widmung} onChange={(e) => setWidmung(e.target.value)} maxLength={GRENZEN.widmung} />
                <div className="zaehler">{x.zaehler(widmung.length, GRENZEN.widmung)}</div>
              </div>
            </div>

            <div className="schritt">
              <span className="nr">{x.schritt} 4</span>
              <h3>{x.s4Titel}</h3>
              <div className="eingabe-feld">
                <label htmlFor="gsf-email">{x.emailLabel}<Pflicht /></label>
                <input id="gsf-email" type="email" required aria-required="true" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
                <span className="hilfe">{x.emailHilfe}</span>
              </div>
            </div>

            <p className="pflicht-hinweis">{x.pflichtHinweis}</p>

            <div className="zusammenfassung">
              <div className="agb">
                <input id="gsf-agb" type="checkbox" aria-required="true" checked={agb} onChange={(e) => setAgb(e.target.checked)} />
                <label htmlFor="gsf-agb">
                  {t.agbPre}{" "}
                  <Link to={isDE ? "/agb/#paragraf-28" : "/en/terms/#paragraf-28"} target="_blank">{t.agbTerms}</Link>{" "}
                  {t.agbAnd}{" "}
                  <Link to={isDE ? "/datenschutz" : "/en/privacy"} target="_blank">{t.agbPrivacy}</Link>
                  {t.agbPost}
                  <Pflicht />
                </label>
              </div>
              <div>
                <div className="muted klein-text">{x.summe}</div>
                <div className="sum">{formatEuro(vorschauCents)}</div>
              </div>
              <button type="submit" className="btn gross" disabled={loading}>{loading ? t.loading : x.cta}</button>
              <div className="zahlhinweis">{t.checkoutHint}</div>
            </div>
          </form>

          <div className="vorschau-spalte">
            <div className="klick" style={{ margin: 0 }}>
              <button type="button" className={fmt === "a4" ? "on" : ""} aria-pressed={fmt === "a4"} onClick={() => setFmt("a4")}>{x.vorschauA4}</button>
              <button type="button" className={fmt === "screen" ? "on" : ""} aria-pressed={fmt === "screen"} onClick={() => setFmt("screen")}>{x.vorschauScreen}</button>
            </div>
            <div className="vorschau-rahmen">
              <div className={fmt === "a4" ? "vorschau-a4" : "vorschau-screen"}>
                <GutscheinVorschau
                  motiv={motiv}
                  format={fmt}
                  betragCents={vorschauCents}
                  anlass={anlass}
                  name={name}
                  von={von}
                  widmung={widmung}
                  ausgestelltAm={ausgestelltAm}
                  gueltigBis={gueltigBis}
                  muster
                />
              </div>
            </div>
            <div className="muted klein-text">{x.vorschauHinweis}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Beschriftungen wie im Mockup 03 (Deutsch). Gedruckt wird auf dem Gutschein immer Deutsch, auch auf der englischen Seite. */
const TEXTE = {
  de: {
    schritt: "Schritt",
    s1Titel: "Gestaltung wählen",
    s1Gruppe: "Gestaltung",
    s1Hinweis: "Felder ohne * können leer bleiben.",
    motive: { festlich: "Festlich", schlicht: "Schlicht-elegant", geburtstag: "Geburtstag und Anlass" } as Record<GutscheinMotiv, string>,
    s2Titel: "Betrag",
    pflichtHinweis: "* Pflichtfeld",
    s2Gruppe: "Betrag",
    schnellwahl: "Schnellwahl",
    betragLabel: "Oder freier Betrag in Euro",
    betragHilfe: "Zwischen 10 und 500 Euro.",
    betragFehler: (angezeigt: string) => `Bitte einen Betrag zwischen 10 und 500 Euro eingeben (angezeigt wird ${angezeigt}).`,
    s3Titel: "Für wen und von wem",
    nameLabel: "Name der beschenkten Person",
    namePlatzhalter: "leer lassen: dann wird kein Name gedruckt",
    nameHilfe: "Sie können das Feld leer lassen, dann steht keine Zeile „Für …“ auf dem Gutschein.",
    vonLabel: "Von (Ihr Name)",
    anlassLabel: "Anlass",
    anlass: {
      geburtstag: "Geburtstag",
      weihnachten: "Weihnachten",
      hochzeit: "Hochzeit",
      danke: "Danke",
      jubilaeum: "Jubiläum",
      standard: "Ohne Anlass",
      eigen: "Eigener Anlass …",
    } as Record<AnlassWahl, string>,
    eigenLabel: "Eigener Anlass",
    eigenPlatzhalter: "z. B. Zum bestandenen Examen",
    widmungLabel: "Persönliche Widmung",
    zaehler: (n: number, max: number) => `${n} von ${max} Zeichen.`,
    s4Titel: "Wohin geht der Gutschein?",
    emailLabel: "Ihre E-Mail-Adresse",
    emailHilfe:
      "Nach der Zahlung bekommen Sie den Gutschein per E-Mail, als PDF zum Ausdrucken. Sie geben ihn selbst an die beschenkte Person weiter. Der Betrieb verschickt nichts an Dritte.",
    summe: "Gutschein im Wert von",
    cta: "Weiter zur Zahlung",
    vorschauA4: "Ausdruck (A4)",
    vorschauScreen: "E-Mail und Bildschirm",
    vorschauHinweis: "So sieht der Gutschein aus, wenn er gedruckt oder in der E-Mail angezeigt wird. Der Text wird beim Tippen sofort übernommen.",
  },
  en: {
    schritt: "Step",
    s1Titel: "Choose a design",
    s1Gruppe: "Design",
    s1Hinweis: "Fields without * may be left empty.",
    motive: { festlich: "Festive", schlicht: "Simple and elegant", geburtstag: "Birthday and occasions" } as Record<GutscheinMotiv, string>,
    s2Titel: "Amount",
    pflichtHinweis: "* Required",
    s2Gruppe: "Amount",
    schnellwahl: "Quick choice",
    betragLabel: "Or a custom amount in euros",
    betragHilfe: "Between 10 and 500 euros.",
    betragFehler: (angezeigt: string) => `Please enter an amount between 10 and 500 euros (shown: ${angezeigt}).`,
    s3Titel: "For whom and from whom",
    nameLabel: "Name of the recipient",
    namePlatzhalter: "leave empty: then no name is printed",
    nameHilfe: "You can leave this field empty, then the voucher has no line “Für …”.",
    vonLabel: "From (your name)",
    anlassLabel: "Occasion",
    anlass: {
      geburtstag: "Birthday",
      weihnachten: "Christmas",
      hochzeit: "Wedding",
      danke: "Thank you",
      jubilaeum: "Anniversary",
      standard: "No occasion",
      eigen: "Custom occasion …",
    } as Record<AnlassWahl, string>,
    eigenLabel: "Custom occasion",
    eigenPlatzhalter: "e.g. Zum bestandenen Examen",
    widmungLabel: "Personal dedication",
    zaehler: (n: number, max: number) => `${n} of ${max} characters.`,
    s4Titel: "Where does the voucher go?",
    emailLabel: "Your email address",
    emailHilfe:
      "After payment you receive the voucher by email, as a PDF to print. You pass it on to the recipient yourself. We don't send anything to third parties.",
    summe: "Voucher value",
    cta: "Continue to payment",
    vorschauA4: "Print (A4)",
    vorschauScreen: "Email and screen",
    vorschauHinweis: "This is how the voucher looks when printed or shown in the email. Your text appears instantly as you type. The voucher itself is in German.",
  },
};
/** Stern für Pflichtfelder (Antoine 14.12.2026: Pflichtfelder mit *, die übrigen ohne Zusatz). Vorleser lesen „Pflichtfeld“ über aria-required. */
function Pflicht() {
  return <span className="pflicht" aria-hidden="true"> *</span>;
}

export default GutscheinMaestroFormular;
