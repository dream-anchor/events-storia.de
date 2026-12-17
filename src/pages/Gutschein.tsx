import { useState, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SEO from "@/components/SEO";
import StructuredData from "@/components/StructuredData";
import Header from "@/components/Header";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { LocalizedLink } from "@/components/LocalizedLink";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import GutscheinMaestroFormular, { type MaestroKaufDaten } from "@/components/gutschein/GutscheinMaestroFormular";
import { trackEvent } from "@/lib/analytics";
import { savePendingPurchase } from "@/lib/purchaseTracking";
import { betragAlsText, betragAusUrlCents } from "@/lib/gutscheinVorschau";
import { Gift, Mail, ShieldCheck, MapPin } from "lucide-react";
import { toast } from "sonner";

const PRESETS = [2500, 5000, 7500, 10000]; // cents
const MIN_CENTS = 1000;
const MAX_CENTS = 50000;

// Motiv und Anlass gibt es nur, wenn MAESTRO den Gutschein ausstellt. Das neue Formular erscheint erst mit dem Build-Schalter,
// für den Testkauf davor über /gutschein?vorschau=maestro. Das letzte Wort hat der Server (Secret GUTSCHEIN_MAESTRO):
// Stellt doch der Shop aus, lehnt er die Motivwahl ab und die Seite wechselt auf das alte Formular.
const FORM_ENABLED = import.meta.env.VITE_GUTSCHEIN_MAESTRO === "an";

// Motiv, Anlass, Vorschau und Formular des MAESTRO-Modus: components/gutschein/ und lib/gutscheinVorschau.ts (Vorgabetexte je Motiv wie in MAESTRO).
// Das alte Formular unten (designAvailable === false) ist unverändert und bedient weiter normale Kunden.

/** Fehlerantwort einer Edge Function lesen (FunctionsHttpError trägt die Response in error.context). */
async function readErrorBody(error: unknown): Promise<{ error?: string; message?: string }> {
  const ctx = (error as { context?: Response } | null)?.context;
  try {
    return ((await ctx?.json()) as { error?: string; message?: string } | undefined) ?? {};
  } catch {
    return {};
  }
}

const Gutschein = () => {
  const { language } = useLanguage();
  const isDE = language === "de";
  const [params] = useSearchParams();
  const [designAvailable, setDesignAvailable] = useState(FORM_ENABLED || params.get("vorschau") === "maestro");
  const base = isDE ? COPY.de : COPY.en;
  const t = designAvailable ? { ...base, ...base.maestro } : base;
  const faqList = t.faq.map((q, i) => ({ q: q.q, a: designAvailable && i === 0 ? base.maestro.arrivalAnswer : q.a }));
  const pageUrl = `https://www.events-storia.de${isDE ? "/gutschein/" : "/en/voucher/"}`;
  const productSchema = {
    "@type": "Product",
    "@id": `${pageUrl}#product`,
    name: t.productName,
    description: t.productDescription,
    image: "https://events-storia.de/og-image.jpg",
    brand: { "@type": "Brand", name: "STORIA" },
    url: pageUrl,
    offers: {
      "@type": "AggregateOffer",
      lowPrice: (MIN_CENTS / 100).toFixed(2),
      highPrice: (MAX_CENTS / 100).toFixed(2),
      priceCurrency: "EUR",
      availability: "https://schema.org/InStock",
      url: pageUrl,
      seller: { "@id": "https://events-storia.de/#organization" },
    },
  };

  // Vorgewählter Betrag aus der Adresse (?betrag=100, etwa von ristorantestoria.de/gutschein-muenchen/); ungültig = ignorieren
  const startBetragCents = betragAusUrlCents(params.get("betrag"));
  const startIstPreset = startBetragCents !== null && PRESETS.includes(startBetragCents);
  const [amountCents, setAmountCents] = useState<number>(startIstPreset ? startBetragCents : 5000);
  const [customAmount, setCustomAmount] = useState<string>(
    startBetragCents !== null && !startIstPreset ? betragAlsText(startBetragCents) : "",
  );
  const [purchaserEmail, setPurchaserEmail] = useState("");
  const [purchaserName, setPurchaserName] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [message, setMessage] = useState("");
  const [agbOk, setAgbOk] = useState(false);
  const [loading, setLoading] = useState(false);

  const nameMax = 120;

  const effectiveAmount = useMemo(() => {
    if (customAmount) {
      const eur = parseFloat(customAmount.replace(",", "."));
      if (!Number.isFinite(eur)) return 0;
      return Math.round(eur * 100);
    }
    return amountCents;
  }, [amountCents, customAmount]);

  const formattedAmount = (effectiveAmount / 100).toLocaleString(isDE ? "de-DE" : "en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    if (effectiveAmount < MIN_CENTS || effectiveAmount > MAX_CENTS) {
      toast.error(t.errAmount);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(purchaserEmail)) {
      toast.error(t.errEmail);
      return;
    }
    if (!agbOk) {
      toast.error(t.errAgb);
      return;
    }
    if (message.length > 300) {
      toast.error(t.errMessage);
      return;
    }

    setLoading(true);
    try {
      trackEvent("begin_checkout", {
        location: "gutschein",
        currency: "EUR",
        value: effectiveAmount / 100,
      });

      const { data, error } = await supabase.functions.invoke("create-voucher-checkout", {
        body: {
          amount_cents: effectiveAmount,
          purchaser_email: purchaserEmail.trim(),
          purchaser_name: purchaserName.trim() || null,
          recipient_name: recipientName.trim() || null,
          message: message.trim() || null,
          language,
          recipient_email: recipientEmail.trim() || null,
        },
      });

      if (error) {
        const reason = await readErrorBody(error);
        if (reason.error === "kaeufer_email_nicht_unterstuetzt" && reason.message) {
          toast.error(reason.message);
          setLoading(false);
          return;
        }
        throw error;
      }
      if (!data?.url) throw new Error("Missing checkout URL");

      // Betrag für die Kaufmessung auf der Danke-Seite ablegen (Stripe liefert ihn nicht in der Rückkehr-URL)
      savePendingPurchase("gutschein", {
        value: effectiveAmount / 100,
        items: [{
          item_id: "gutschein",
          item_name: "Restaurant-Gutschein",
          price: effectiveAmount / 100,
          quantity: 1,
        }],
      });

      window.location.href = data.url;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(t.errGeneric + (msg ? `: ${msg}` : ""));
      setLoading(false);
    }
  };

  // MAESTRO-Modus: das Formular (components/gutschein) sammelt und prüft, hier geht der Kauf zum Server. Gleicher Aufruf und gleiche
  // Fehlerbehandlung wie in handleSubmit, dazu Motiv und Anlass. Der Aufruf des alten Formulars bleibt davon unberührt.
  const submitMaestro = async (d: MaestroKaufDaten) => {
    if (loading) return;
    setLoading(true);
    try {
      trackEvent("begin_checkout", {
        location: "gutschein",
        currency: "EUR",
        value: d.amountCents / 100,
      });

      const { data, error } = await supabase.functions.invoke("create-voucher-checkout", {
        body: {
          amount_cents: d.amountCents,
          purchaser_email: d.purchaserEmail,
          purchaser_name: d.purchaserName,
          recipient_name: d.recipientName,
          message: d.message,
          language,
          design: d.design,
          occasion: d.occasion,
        },
      });

      if (error) {
        const reason = await readErrorBody(error);
        if (reason.error === "kaeufer_email_nicht_unterstuetzt" && reason.message) {
          toast.error(reason.message);
          setLoading(false);
          return;
        }
        if (reason.error === "motivwahl_nicht_verfuegbar") {
          // Der Shop stellt doch selbst aus: zurück zum alten Formular, die Eingaben bleiben stehen.
          setAmountCents(d.amountCents);
          setCustomAmount("");
          setPurchaserEmail(d.purchaserEmail);
          setPurchaserName(d.purchaserName ?? "");
          setRecipientName(d.recipientName ?? "");
          setMessage(d.message ?? "");
          setDesignAvailable(false);
          toast.error(base.maestro.errDesignUnavailable);
          setLoading(false);
          return;
        }
        throw error;
      }
      if (!data?.url) throw new Error("Missing checkout URL");

      savePendingPurchase("gutschein", {
        value: d.amountCents / 100,
        items: [{
          item_id: "gutschein",
          item_name: "Restaurant-Gutschein",
          price: d.amountCents / 100,
          quantity: 1,
        }],
      });

      window.location.href = data.url;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(t.errGeneric + (msg ? `: ${msg}` : ""));
      setLoading(false);
    }
  };

  const setPreset = (cents: number) => {
    setAmountCents(cents);
    setCustomAmount("");
  };

  const trustUndFaq = (
    <>
            {/* Trust */}
            <div className="grid sm:grid-cols-3 gap-6 mt-12 pt-8 border-t border-border">
              <div className="text-center">
                <Mail className="mx-auto h-8 w-8 text-primary mb-2" aria-hidden="true" />
                <h3 className="font-semibold mb-1">{t.trust1Title}</h3>
                <p className="text-sm text-muted-foreground">{t.trust1Text}</p>
              </div>
              <div className="text-center">
                <ShieldCheck className="mx-auto h-8 w-8 text-primary mb-2" aria-hidden="true" />
                <h3 className="font-semibold mb-1">{t.trust2Title}</h3>
                <p className="text-sm text-muted-foreground">{t.trust2Text}</p>
              </div>
              <div className="text-center">
                <MapPin className="mx-auto h-8 w-8 text-primary mb-2" aria-hidden="true" />
                <h3 className="font-semibold mb-1">{t.trust3Title}</h3>
                <p className="text-sm text-muted-foreground">{t.trust3Text}</p>
              </div>
            </div>

            {/* FAQ: immer offen (Antwort-Text muss im HTML stehen, nichts zugeklappt) */}
            <div className="mt-12">
              <h2 className="text-2xl font-serif font-bold mb-6 text-center">{t.faqTitle}</h2>
              <div className="space-y-4">
                {faqList.map((q, i) => (
                  <div key={i} className="rounded-lg border border-border bg-card p-4">
                    <h3 className="font-medium">{q.q}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">{q.a}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Anlässe + Verweise: kurz halten, die ausführliche Seite liegt auf ristorantestoria.de */}
            <div className="mt-12 text-center">
              <h2 className="text-2xl font-serif font-bold mb-4">{t.occasionsTitle}</h2>
              <p className="text-base text-muted-foreground max-w-2xl mx-auto">{t.occasionsText}</p>
              <ul className="mt-6 space-y-2 text-base">
                <li>
                  <a href={t.landingUrl} className="text-primary underline underline-offset-4 hover:no-underline">
                    {t.landingLink}
                  </a>
                </li>
                <li>
                  <LocalizedLink to="catering.giftBaskets" className="text-primary underline underline-offset-4 hover:no-underline">
                    {t.basketsLink}
                  </LocalizedLink>
                </li>
              </ul>
            </div>
    </>
  );

  return (
    <>
      <SEO title={t.metaTitle} absoluteTitle description={t.metaDescription} />
      <StructuredData
        type="localbusiness"
        breadcrumbs={[
          { name: "Home", url: isDE ? "/" : "/en" },
          { name: t.breadcrumb, url: isDE ? "/gutschein" : "/en/voucher" },
        ]}
        faqItems={faqList.map((q) => ({ question: q.q, answer: q.a }))}
        extraSchemas={[productSchema]}
      />
      <Header />
      <Navigation />
      <main className="min-h-screen bg-background">
        {/* Hero */}
        <section className="bg-gradient-to-br from-secondary/40 to-background border-b border-border">
          <div className="container mx-auto px-4 py-12 md:py-20 text-center max-w-3xl">
            <Gift className="mx-auto h-12 w-12 text-primary mb-4" aria-hidden="true" />
            <h1 className="text-3xl md:text-5xl font-serif font-bold mb-4">{t.heroTitle}</h1>
            <p className="text-base md:text-lg text-muted-foreground max-w-xl mx-auto">
              {t.heroSub}
            </p>
          </div>
        </section>

        {designAvailable ? (
          <>
            {/* MAESTRO-Modus: Formular wie im freigegebenen Mockup, Vorschau mitlaufend */}
            <section aria-label={t.heroTitle}>
              <GutscheinMaestroFormular isDE={isDE} t={t} loading={loading} onSubmit={submitMaestro} startBetragCents={startBetragCents} />
            </section>
            <section className="container mx-auto px-4 pb-12 max-w-3xl">
              {trustUndFaq}
            </section>
          </>
        ) : (
        <section className="container mx-auto px-4 py-12 max-w-3xl">
          <form onSubmit={handleSubmit} className="space-y-8">
            {/* Betrag */}
            <div>
              <h2 className="text-xl font-semibold mb-4">{t.stepAmount}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                {PRESETS.map((cents) => (
                  <button
                    key={cents}
                    type="button"
                    onClick={() => setPreset(cents)}
                    className={`rounded-lg border-2 px-4 py-4 text-lg font-semibold transition-all min-h-[64px] ${
                      amountCents === cents && !customAmount
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border hover:border-primary/50"
                    }`}
                  >
                    {(cents / 100).toFixed(0)} €
                  </button>
                ))}
              </div>
              <div>
                <Label htmlFor="customAmount" className="text-sm text-muted-foreground">
                  {t.customAmountLabel}
                </Label>
                <Input
                  id="customAmount"
                  type="number"
                  inputMode="decimal"
                  min={10}
                  max={500}
                  step={1}
                  placeholder="z. B. 60"
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="max-w-[200px]"
                />
              </div>
            </div>

            {/* Empfänger / Nachricht */}
            <div>
              <h2 className="text-xl font-semibold mb-4">{t.stepRecipient}</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="recipientName">{t.recipientName} <span className="text-muted-foreground text-xs">{t.optional}</span></Label>
                  <Input id="recipientName" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} maxLength={nameMax} />
                </div>
                <div>
                  <Label htmlFor="purchaserName">{t.purchaserName} <span className="text-muted-foreground text-xs">{t.optional}</span></Label>
                  <Input id="purchaserName" value={purchaserName} onChange={(e) => setPurchaserName(e.target.value)} maxLength={nameMax} />
                </div>
              </div>
              <div className="mt-4">
                <Label htmlFor="message">{t.messageLabel} <span className="text-muted-foreground text-xs">{t.optional} · {t.messageLimit}</span></Label>
                <Textarea
                  id="message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value.slice(0, 300))}
                  maxLength={300}
                  rows={3}
                  placeholder={t.messagePlaceholder}
                />
                <div className="text-right text-xs text-muted-foreground mt-1">{message.length}/300</div>
              </div>
              <div className="mt-4">
                <Label htmlFor="recipientEmail">{t.recipientEmail} <span className="text-muted-foreground text-xs">{t.optional}</span></Label>
                <Input id="recipientEmail" type="email" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} maxLength={254} />
                <p className="text-xs text-muted-foreground mt-1">{t.recipientEmailHelp}</p>
              </div>
            </div>

            {/* Käufer */}
            <div>
              <h2 className="text-xl font-semibold mb-4">{t.stepPurchaser}</h2>
              <Label htmlFor="purchaserEmail">{t.purchaserEmail} *</Label>
              <Input
                id="purchaserEmail"
                type="email"
                required
                value={purchaserEmail}
                onChange={(e) => setPurchaserEmail(e.target.value)}
                maxLength={254}
              />
              <p className="text-xs text-muted-foreground mt-1">{t.purchaserEmailHelp}</p>
            </div>

            {/* AGB */}
            <div className="flex items-start gap-3">
              <Checkbox id="agb" checked={agbOk} onCheckedChange={(v) => setAgbOk(v === true)} className="mt-1" />
              <Label htmlFor="agb" className="text-sm font-normal leading-relaxed cursor-pointer">
                {t.agbPre}{" "}
                <Link to={isDE ? "/agb/#paragraf-28" : "/en/terms/#paragraf-28"} target="_blank" className="underline">{t.agbTerms}</Link>{" "}
                {t.agbAnd}{" "}
                <Link to={isDE ? "/datenschutz" : "/en/privacy"} target="_blank" className="underline">{t.agbPrivacy}</Link>
                {t.agbPost}
              </Label>
            </div>

            {/* Submit */}
            <div className="bg-secondary/40 rounded-xl p-6 border border-border">
              <div className="flex items-baseline justify-between mb-4">
                <span className="text-muted-foreground">{t.total}</span>
                <span className="text-3xl font-bold">{formattedAmount} €</span>
              </div>
              <Button type="submit" size="lg" className="w-full min-h-[52px] text-base" disabled={loading}>
                {loading ? t.loading : t.cta}
              </Button>
              <p className="text-xs text-muted-foreground text-center mt-3">{t.checkoutHint}</p>
            </div>
          </form>

          {trustUndFaq}
        </section>
        )}
      </main>
      <Footer />
    </>
  );
};

const COPY = {
  de: {
    metaTitle: "STORIA Gutschein online kaufen | Betrag wählen",
    metaDescription: "Den STORIA Gutschein direkt online kaufen: Betrag von 10 bis 500 €, persönliche Nachricht wählen, PDF per E-Mail. Einlösbar im Restaurant in der Karlstraße 47a.",
    breadcrumb: "Gutschein",
    productName: "STORIA Restaurant-Gutschein",
    productDescription: "Gutschein für das Ristorante STORIA, Karlstraße 47a, München. Betrag von 10 bis 500 €, als PDF per E-Mail, einlösbar im Restaurant. Der Restbetrag bleibt auf dem Gutschein, bis er auf 0 € steht.",
    occasionsTitle: "Ein Gutschein für viele Anlässe",
    occasionsText: "Ob zu Weihnachten, zum Geburtstag, zum Jubiläum oder Hochzeitstag, zum Valentinstag oder als Dankeschön für Mitarbeiter und Kunden: Eingelöst wird der Gutschein im Ristorante STORIA in der Karlstraße 47a, wenige Gehminuten vom Hauptbahnhof.",
    landingUrl: "https://www.ristorantestoria.de/gutschein-muenchen/",
    landingLink: "Restaurant-Gutschein für München: alles über das STORIA",
    basketsLink: "Lieber etwas zum Auspacken: Geschenkkörbe",
    heroTitle: "STORIA Gutschein verschenken",
    heroSub: "Italienische Küche mitten in München. Wähle einen Betrag, schreib eine persönliche Nachricht — der Gutschein kommt sofort per E-Mail.",
    stepAmount: "1. Betrag wählen",
    customAmountLabel: "Freibetrag (10 – 500 €)",
    stepRecipient: "2. Empfänger & Nachricht",
    recipientName: "Empfänger-Name",
    purchaserName: "Dein Name",
    optional: "(optional)",
    messageLabel: "Persönliche Nachricht",
    messageLimit: "max. 300 Zeichen",
    messagePlaceholder: "Alles Liebe zum Geburtstag! …",
    recipientEmail: "Empfänger-E-Mail",
    recipientEmailHelp: "Wenn angegeben, schicken wir den Gutschein zusätzlich direkt an den Beschenkten.",
    stepPurchaser: "3. Deine E-Mail",
    purchaserEmail: "E-Mail",
    purchaserEmailHelp: "An diese Adresse senden wir den Gutschein als PDF.",
    agbPre: "Ich akzeptiere die",
    agbTerms: "AGB (Teil E – Gutscheine)",
    agbAnd: "und habe die",
    agbPrivacy: "Datenschutzerklärung",
    agbPost: " zur Kenntnis genommen.",
    total: "Gesamt",
    cta: "Jetzt sicher bezahlen",
    loading: "Weiterleitung zu Stripe …",
    checkoutHint: "Bezahlung erfolgt sicher über Stripe. Du wirst weitergeleitet.",
    errAmount: "Bitte einen Betrag zwischen 10 € und 500 € wählen.",
    errEmail: "Bitte eine gültige E-Mail angeben.",
    errAgb: "Bitte die AGB akzeptieren und die Datenschutzerklärung zur Kenntnis nehmen.",
    errMessage: "Nachricht darf max. 300 Zeichen lang sein.",
    errGeneric: "Es ist ein Fehler aufgetreten",
    trust1Title: "Sofort per E-Mail",
    trust1Text: "Du erhältst den Gutschein als PDF direkt nach der Zahlung.",
    trust2Title: "3 Jahre gültig",
    trust2Text: "Verjährungsfrist: 3 Jahre zum Jahresende (BGB).",
    trust3Title: "Einlösung vor Ort",
    trust3Text: "Karlstraße 47a, 80333 München — einfach vorzeigen.",
    faqTitle: "Häufige Fragen",
    faq: [
      { q: "Wann kommt der Gutschein an?", a: "Sofort nach erfolgreicher Zahlung wird der Gutschein als PDF per E-Mail versendet — in der Regel innerhalb weniger Minuten." },
      { q: "Wie lange ist der Gutschein gültig?", a: "Bis zum 31. Dezember des dritten Jahres nach dem Kauf (gesetzliche Verjährungsfrist nach § 195 BGB)." },
      { q: "Kann ich den Gutschein online einlösen?", a: "Nein. Der Gutschein wird ausschließlich vor Ort im Restaurant STORIA in der Karlstraße 47a, München, eingelöst." },
      { q: "Muss ich den Gutschein auf einmal einlösen?", a: "Nein. Der Restbetrag bleibt auf dem Gutschein, bis er auf 0 € steht. Sie können ihn über mehrere Besuche verteilen, bis zum Ende der Gültigkeit (31. Dezember des dritten Jahres nach dem Kauf)." },
      { q: "Kann ich den Gutschein auch im Restaurant kaufen?", a: "Nein, Gutscheine gibt es nur hier online. Eingelöst wird im Restaurant in der Karlstraße 47a." },
      { q: "Erhalte ich eine Rechnung?", a: "Beim Kauf erhältst du den Gutschein per E-Mail, aber noch keine Rechnung. Den Beleg mit ausgewiesener Umsatzsteuer gibt es bei der Einlösung im Restaurant." },
      { q: "Gilt das Widerrufsrecht?", a: "Ja. Als Verbraucher kannst du den Gutscheinkauf innerhalb von 14 Tagen widerrufen — das Widerrufsrecht erlischt nicht mit der Erstellung des Gutscheins. Details: AGB Teil E (Gutscheine) und Widerrufsbelehrung." },
    ],
    // Abweichende Texte, wenn MAESTRO ausstellt: eine Mail, nur an den Käufer, in der Regel nach wenigen Minuten
    maestro: {
      metaTitle: "STORIA Gutschein online kaufen | Betrag und Motiv wählen",
      metaDescription: "Den STORIA Gutschein direkt online kaufen: Betrag von 10 bis 500 €, Motiv und persönliche Nachricht wählen, PDF per E-Mail. Einlösbar im Restaurant in der Karlstraße 47a.",
      heroSub: "Italienische Küche mitten in München. Wählen Sie Betrag und Motiv, schreiben Sie eine persönliche Nachricht — der Gutschein kommt in wenigen Minuten per E-Mail.",
      trust1Title: "Per E-Mail",
      trust1Text: "Sie erhalten den Gutschein als PDF, in der Regel wenige Minuten nach der Zahlung.",
      arrivalAnswer: "In der Regel wenige Minuten nach erfolgreicher Zahlung. Wir senden das PDF an Ihre E-Mail-Adresse; Sie drucken es aus oder leiten es an die beschenkte Person weiter.",
      errDesignUnavailable: "Die Motivauswahl ist gerade nicht verfügbar. Der Gutschein kommt in unserer Standardgestaltung. Bitte prüfen Sie Ihre Angaben und klicken Sie noch einmal auf Bezahlen.",
      // Die Texte unten stehen auch im alten Formular (dort bleibt das Du): im MAESTRO-Modus überschrieben, damit überall Sie steht
      checkoutHint: "Bezahlung erfolgt sicher über Stripe. Sie werden weitergeleitet.",
      faq: [
        { q: "Wann kommt der Gutschein an?", a: "Sofort nach erfolgreicher Zahlung wird der Gutschein als PDF per E-Mail versendet — in der Regel innerhalb weniger Minuten." },
        { q: "Wie lange ist der Gutschein gültig?", a: "Bis zum 31. Dezember des dritten Jahres nach dem Kauf (gesetzliche Verjährungsfrist nach § 195 BGB)." },
        { q: "Kann ich den Gutschein online einlösen?", a: "Nein. Der Gutschein wird ausschließlich vor Ort im Restaurant STORIA in der Karlstraße 47a, München, eingelöst." },
        { q: "Muss ich den Gutschein auf einmal einlösen?", a: "Nein. Der Restbetrag bleibt auf dem Gutschein, bis er auf 0 € steht. Sie können ihn über mehrere Besuche verteilen, bis zum Ende der Gültigkeit (31. Dezember des dritten Jahres nach dem Kauf)." },
      { q: "Kann ich den Gutschein auch im Restaurant kaufen?", a: "Nein, Gutscheine gibt es nur hier online. Eingelöst wird im Restaurant in der Karlstraße 47a." },
        { q: "Erhalte ich eine Rechnung?", a: "Beim Kauf erhalten Sie den Gutschein per E-Mail, aber noch keine Rechnung. Den Beleg mit ausgewiesener Umsatzsteuer gibt es bei der Einlösung im Restaurant." },
        { q: "Gilt das Widerrufsrecht?", a: "Ja. Als Verbraucher können Sie den Gutscheinkauf innerhalb von 14 Tagen widerrufen — das Widerrufsrecht erlischt nicht mit der Erstellung des Gutscheins. Details: AGB Teil E (Gutscheine) und Widerrufsbelehrung." },
      ],
    },
  },
  en: {
    metaTitle: "Buy the STORIA Gift Voucher Online | Choose Amount",
    metaDescription: "Buy the STORIA gift voucher online: amount from €10 to €500, personal message, PDF by email. Redeemable at the restaurant, Karlstraße 47a.",
    breadcrumb: "Gift voucher",
    productName: "STORIA Restaurant Gift Voucher",
    productDescription: "Gift voucher for Ristorante STORIA, Karlstraße 47a, Munich. Amount from €10 to €500, delivered as a PDF by email, redeemable at the restaurant. The remaining balance stays on the voucher until it reaches €0.",
    occasionsTitle: "One voucher for many occasions",
    occasionsText: "Whether for Christmas, a birthday, an anniversary, Valentine's Day, or as a thank-you to employees and customers: the voucher is redeemed at Ristorante STORIA, Karlstraße 47a, a few minutes on foot from the main station.",
    landingUrl: "https://www.ristorantestoria.de/en/gift-voucher-munich/",
    landingLink: "Restaurant voucher for Munich: everything about STORIA",
    basketsLink: "Prefer something to unwrap: gift baskets",
    heroTitle: "Give a STORIA gift voucher",
    heroSub: "Italian cuisine in the heart of Munich. Pick an amount, add a personal note — the voucher arrives by email instantly.",
    stepAmount: "1. Choose amount",
    customAmountLabel: "Custom amount (€10 – €500)",
    stepRecipient: "2. Recipient & message",
    recipientName: "Recipient name",
    purchaserName: "Your name",
    optional: "(optional)",
    messageLabel: "Personal message",
    messageLimit: "max. 300 characters",
    messagePlaceholder: "Happy birthday! …",
    recipientEmail: "Recipient email",
    recipientEmailHelp: "If provided, we'll also send the voucher directly to the recipient.",
    stepPurchaser: "3. Your email",
    purchaserEmail: "Email",
    purchaserEmailHelp: "We'll send the voucher PDF to this address.",
    agbPre: "I accept the",
    agbTerms: "terms and conditions (Part E – Vouchers)",
    agbAnd: "and have taken note of the",
    agbPrivacy: "privacy policy",
    agbPost: ".",
    total: "Total",
    cta: "Pay securely now",
    loading: "Redirecting to Stripe …",
    checkoutHint: "Payment is processed securely via Stripe. You will be redirected.",
    errAmount: "Please choose an amount between €10 and €500.",
    errEmail: "Please enter a valid email address.",
    errAgb: "Please accept the terms and privacy policy.",
    errMessage: "Message must be max. 300 characters.",
    errGeneric: "An error occurred",
    trust1Title: "Instant email delivery",
    trust1Text: "You'll receive the voucher PDF right after payment.",
    trust2Title: "Valid for 3 years",
    trust2Text: "Statutory limitation period: 3 years to year-end (German Civil Code).",
    trust3Title: "Redeem in person",
    trust3Text: "Karlstraße 47a, 80333 Munich — just show it at the table.",
    faqTitle: "Frequently asked questions",
    faq: [
      { q: "When does the voucher arrive?", a: "Right after successful payment — usually within a few minutes — as a PDF by email." },
      { q: "How long is the voucher valid?", a: "Until 31 December of the third year after purchase (statutory limitation period under § 195 BGB)." },
      { q: "Can I redeem the voucher online?", a: "No. The voucher can only be redeemed in person at STORIA, Karlstraße 47a, Munich." },
      { q: "Do I have to redeem the voucher all at once?", a: "No. The remaining balance stays on the voucher until it reaches €0. You can spread it over several visits until the end of the validity period (31 December of the third year after purchase)." },
      { q: "Can I also buy the voucher at the restaurant?", a: "No, vouchers are only available here online. They are redeemed at the restaurant, Karlstraße 47a." },
      { q: "Do I get an invoice?", a: "You receive the voucher by email when you buy it, but no invoice yet. The receipt showing VAT is issued when the voucher is redeemed at the restaurant." },
      { q: "Does the right of withdrawal apply?", a: "Yes. As a consumer you can withdraw from the voucher purchase within 14 days — the right of withdrawal does not expire when the voucher is created. Details: terms and conditions Part E (vouchers) and cancellation policy." },
    ],
    maestro: {
      metaTitle: "Buy the STORIA Gift Voucher Online | Choose Amount and Design",
      metaDescription: "Buy the STORIA gift voucher online: amount from €10 to €500, choose a design and a personal message, PDF by email. Redeemable at the restaurant, Karlstraße 47a.",
      heroSub: "Italian cuisine in the heart of Munich. Pick an amount and a design, add a personal note — the voucher arrives by email within a few minutes.",
      trust1Title: "By email",
      trust1Text: "You'll receive the voucher as a PDF, usually within a few minutes of payment.",
      arrivalAnswer: "Usually within a few minutes of successful payment. We send the PDF to your email address; you print it or forward it to the recipient.",
      errDesignUnavailable: "Choosing a design isn't available right now. The voucher will come in our standard design. Please check your details and click pay again.",
    },
  },
};

export default Gutschein;