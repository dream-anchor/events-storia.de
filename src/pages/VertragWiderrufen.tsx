import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import SEO from "@/components/SEO";
import { LocalizedLink } from "@/components/LocalizedLink";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";

/**
 * Elektronische Widerrufsfunktion nach § 356a BGB.
 * Schritt 1 („Vertrag widerrufen“): Name, Vertragsidentifikation, E-Mail für die Eingangsbestätigung (§ 356a Abs. 2).
 * Schritt 2: Zusammenfassung + Schaltfläche „Widerruf bestätigen“ (§ 356a Abs. 3).
 * Schritt 3: Eingang mit Datum/Uhrzeit; die Eingangsbestätigung kommt per E-Mail (§ 356a Abs. 4).
 * Kein Login, kein CAPTCHA; Missbrauchsschutz serverseitig (Honeypot, Ratenlimit).
 */

type ContractType = "voucher" | "gift_basket" | "other";
type Step = "form" | "review" | "done";

interface DoneInfo {
  reference_number: string;
  received_at: string;
  statement_text: string;
  confirmation_sent: boolean;
}

const COPY = {
  de: {
    seoTitle: "Vertrag widerrufen",
    seoDescription: "Widerrufen Sie hier online Ihren Vertrag über einen Gutschein oder Geschenkkorb der Speranza GmbH (STORIA München).",
    title: "Vertrag widerrufen",
    intro:
      "Hier können Sie einen online mit uns geschlossenen Vertrag über einen Gutschein oder einen Geschenkkorb widerrufen. Sie brauchen dafür kein Kundenkonto und müssen keinen Grund angeben. Nach dem Absenden erhalten Sie eine Eingangsbestätigung per E-Mail.",
    noRight:
      "Hinweis: Bei Catering-, Pizza- und Veranstaltungsbestellungen zu einem festen Termin besteht kein Widerrufsrecht (§ 312g Abs. 2 Nr. 9 BGB); für Absagen gelten dort unsere AGB.",
    typeLabel: "Welchen Vertrag möchten Sie widerrufen?",
    types: { voucher: "Gutschein", gift_basket: "Geschenkkorb", other: "Sonstiger Vertrag" } as Record<ContractType, string>,
    name: "Ihr Name",
    reference: "Bestellnummer oder Gutscheincode",
    referenceHint: "Zum Beispiel GK-26-00012 (Geschenkkorb) oder den Code auf Ihrem Gutschein. Haben Sie beides nicht zur Hand, beschreiben Sie den Vertrag kurz (z. B. Bestelldatum und Betrag).",
    email: "E-Mail-Adresse für die Eingangsbestätigung",
    optional: "freiwillig",
    orderDate: "Bestelldatum",
    partial: "Nur einen Teil des Vertrags widerrufen?",
    partialHint: "Leer lassen, wenn Sie den ganzen Vertrag widerrufen. Sonst angeben, welchen Teil (z. B. einen von zwei Geschenkkörben).",
    next: "Weiter zur Bestätigung",
    reviewTitle: "Bitte prüfen und bestätigen",
    reviewIntro: "Mit Klick auf „Widerruf bestätigen“ senden Sie uns die folgende Widerrufserklärung:",
    back: "Angaben ändern",
    confirm: "Widerruf bestätigen",
    sending: "Wird gesendet …",
    doneTitle: "Ihr Widerruf ist bei uns eingegangen",
    receivedAt: "Eingegangen am",
    reference2: "Eingangsnummer",
    mailSent: (email: string) => `Wir haben Ihnen eine Eingangsbestätigung an ${email} gesendet.`,
    mailFailed:
      "Die Eingangsbestätigung per E-Mail konnte gerade nicht versendet werden. Ihr Widerruf ist trotzdem gespeichert; wir senden die Bestätigung nach. Bitte notieren Sie sich die Eingangsnummer.",
    statement: "Ihre Erklärung",
    required: "Bitte füllen Sie alle Pflichtfelder aus.",
    invalidEmail: "Bitte geben Sie eine gültige E-Mail-Adresse an.",
    errRate: "Es wurden zu viele Widerrufe in kurzer Zeit gesendet. Bitte versuchen Sie es später erneut oder widerrufen Sie per E-Mail an info@events-storia.de.",
    errGeneric: "Ihr Widerruf konnte gerade nicht übermittelt werden. Bitte versuchen Sie es erneut oder widerrufen Sie per E-Mail an info@events-storia.de oder per Post (Speranza GmbH, Karlstraße 47a, 80333 München).",
    policyLink: "Widerrufsbelehrung",
    policyPre: "Einzelheiten zu Ihrem Widerrufsrecht finden Sie in unserer",
    stmtWhole: "Hiermit widerrufe ich den von mir abgeschlossenen Vertrag.",
    stmtPart: "Hiermit widerrufe ich den folgenden Teil des von mir abgeschlossenen Vertrags:",
  },
  en: {
    seoTitle: "Withdraw from contract",
    seoDescription: "Withdraw online from your contract for a voucher or gift basket with Speranza GmbH (STORIA Munich).",
    title: "Withdraw from contract",
    intro:
      "Here you can withdraw from a contract for a voucher or a gift basket concluded with us online. You do not need a customer account and do not have to give a reason. After submitting, you will receive an acknowledgement of receipt by email.",
    noRight:
      "Note: there is no right of withdrawal for catering, pizza and event orders on a fixed date (Section 312g (2) no. 9 German Civil Code); cancellations are governed by our terms.",
    typeLabel: "Which contract do you want to withdraw from?",
    types: { voucher: "Voucher", gift_basket: "Gift basket", other: "Other contract" } as Record<ContractType, string>,
    name: "Your name",
    reference: "Order number or voucher code",
    referenceHint: "For example GK-26-00012 (gift basket) or the code on your voucher. If you have neither to hand, briefly describe the contract (e.g. order date and amount).",
    email: "Email address for the acknowledgement of receipt",
    optional: "optional",
    orderDate: "Order date",
    partial: "Withdraw from only part of the contract?",
    partialHint: "Leave empty to withdraw from the whole contract. Otherwise state which part (e.g. one of two gift baskets).",
    next: "Continue to confirmation",
    reviewTitle: "Please check and confirm",
    reviewIntro: "By clicking “Confirm withdrawal” you send us the following notice of withdrawal:",
    back: "Edit details",
    confirm: "Confirm withdrawal",
    sending: "Sending …",
    doneTitle: "We have received your withdrawal",
    receivedAt: "Received on",
    reference2: "Reference number",
    mailSent: (email: string) => `We have sent an acknowledgement of receipt to ${email}.`,
    mailFailed:
      "The acknowledgement of receipt could not be emailed just now. Your withdrawal has been stored nonetheless; we will send the acknowledgement later. Please note down the reference number.",
    statement: "Your notice",
    required: "Please fill in all required fields.",
    invalidEmail: "Please enter a valid email address.",
    errRate: "Too many withdrawals were sent in a short time. Please try again later or withdraw by email to info@events-storia.de.",
    errGeneric: "Your withdrawal could not be transmitted just now. Please try again or withdraw by email to info@events-storia.de or by post (Speranza GmbH, Karlstraße 47a, 80333 Munich, Germany).",
    policyLink: "withdrawal information",
    policyPre: "Details on your right of withdrawal can be found in our",
    stmtWhole: "I hereby withdraw from the contract concluded by me.",
    stmtPart: "I hereby withdraw from the following part of the contract concluded by me:",
  },
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function formatReceived(iso: string, lang: "de" | "en"): string {
  const s = new Date(iso).toLocaleString(lang === "de" ? "de-DE" : "en-GB", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return lang === "de" ? `${s} Uhr` : `${s} (Munich time)`;
}

const VertragWiderrufen = () => {
  const { language } = useLanguage();
  const lang = language === "en" ? "en" : "de";
  const t = COPY[lang];

  const [step, setStep] = useState<Step>("form");
  const [contractType, setContractType] = useState<ContractType>("voucher");
  const [name, setName] = useState("");
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [partial, setPartial] = useState("");
  const [website, setWebsite] = useState(""); // Honeypot
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<DoneInfo | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const focusTop = () => requestAnimationFrame(() => headingRef.current?.focus());

  const toReview = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2 || reference.trim().length < 2 || !email.trim()) {
      setError(t.required);
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setError(t.invalidEmail);
      return;
    }
    setStep("review");
    focusTop();
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("submit-contract-withdrawal", {
        body: {
          confirmed: true,
          contract_type: contractType,
          customer_name: name,
          contract_reference: reference,
          confirmation_email: email,
          order_date: orderDate || null,
          partial_scope: partial || null,
          language: lang,
          website,
        },
      });
      if (fnError) {
        let code = "";
        const ctx = (fnError as { context?: Response }).context;
        if (ctx && typeof ctx.json === "function") {
          try {
            const payload = (await ctx.json()) as { error?: string };
            code = payload.error ?? "";
          } catch {
            /* kein JSON */
          }
        }
        setError(code === "rate_limited" ? t.errRate : t.errGeneric);
        return;
      }
      setDone(data as DoneInfo);
      setStep("done");
      focusTop();
    } catch {
      setError(t.errGeneric);
    } finally {
      setBusy(false);
    }
  };

  const previewLines = [
    partial.trim() ? t.stmtPart : t.stmtWhole,
    ...(partial.trim() ? [partial.trim()] : []),
    `${t.types[contractType]}: ${reference.trim()}`,
    ...(orderDate ? [`${t.orderDate}: ${orderDate.split("-").reverse().join(lang === "de" ? "." : "/")}`] : []),
    `${t.name}: ${name.trim()}`,
    `${t.email}: ${email.trim()}`,
  ];

  return (
    <>
      <SEO
        title={t.seoTitle}
        description={t.seoDescription}
        canonical={lang === "en" ? "/en/withdraw-contract" : "/vertrag-widerrufen"}
        noIndex={true}
      />
      <div className="min-h-screen bg-background">
        <Header />
        <main className="pt-32 pb-20 px-4">
          <div className="max-w-2xl mx-auto">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="text-4xl md:text-5xl font-serif font-semibold text-foreground mb-6 text-center outline-none"
            >
              {step === "done" ? t.doneTitle : step === "review" ? t.reviewTitle : t.title}
            </h1>

            {error && (
              <div role="alert" className="mb-6 flex gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-foreground">
                <AlertCircle className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
                <p>{error}</p>
              </div>
            )}

            {step === "form" && (
              <form onSubmit={toReview} noValidate className="space-y-6">
                <p className="text-foreground/90">{t.intro}</p>
                <p className="text-sm text-muted-foreground">{t.noRight}</p>

                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium mb-2">{t.typeLabel} *</legend>
                  <RadioGroup value={contractType} onValueChange={(v) => setContractType(v as ContractType)} className="flex flex-wrap gap-4">
                    {(Object.keys(t.types) as ContractType[]).map((k) => (
                      <div key={k} className="flex items-center gap-2">
                        <RadioGroupItem value={k} id={`ct-${k}`} />
                        <Label htmlFor={`ct-${k}`} className="font-normal cursor-pointer">{t.types[k]}</Label>
                      </div>
                    ))}
                  </RadioGroup>
                </fieldset>

                <div className="space-y-2">
                  <Label htmlFor="wr-name">{t.name} *</Label>
                  <Input id="wr-name" autoComplete="name" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="wr-ref">{t.reference} *</Label>
                  <Input id="wr-ref" required maxLength={200} aria-describedby="wr-ref-hint" value={reference} onChange={(e) => setReference(e.target.value)} />
                  <p id="wr-ref-hint" className="text-xs text-muted-foreground">{t.referenceHint}</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="wr-email">{t.email} *</Label>
                  <Input id="wr-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="wr-date">{t.orderDate} ({t.optional})</Label>
                  <Input id="wr-date" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} className="max-w-xs" />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="wr-partial">{t.partial} ({t.optional})</Label>
                  <Textarea id="wr-partial" maxLength={1000} rows={3} aria-describedby="wr-partial-hint" value={partial} onChange={(e) => setPartial(e.target.value)} />
                  <p id="wr-partial-hint" className="text-xs text-muted-foreground">{t.partialHint}</p>
                </div>

                {/* Honeypot: für Menschen unsichtbar, nicht fokussierbar, nicht automatisch befüllt */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label htmlFor="wr-website">Website</label>
                  <input id="wr-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </div>

                <Button type="submit" size="lg" className="rounded-full">{t.next}</Button>

                <p className="text-sm text-muted-foreground">
                  {t.policyPre}{" "}
                  <LocalizedLink to="legal.withdrawal" className="text-primary hover:underline">{t.policyLink}</LocalizedLink>.
                </p>
              </form>
            )}

            {step === "review" && (
              <div className="space-y-6">
                <p>{t.reviewIntro}</p>
                <div className="rounded-lg border border-border bg-secondary/30 p-5 whitespace-pre-line text-sm">
                  {previewLines.join("\n")}
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button type="button" size="lg" className="rounded-full" disabled={busy} onClick={submit}>
                    {busy ? t.sending : t.confirm}
                  </Button>
                  <Button type="button" variant="outline" size="lg" className="rounded-lg" disabled={busy} onClick={() => { setStep("form"); focusTop(); }}>
                    {t.back}
                  </Button>
                </div>
              </div>
            )}

            {step === "done" && done && (
              <div className="space-y-6" role="status">
                <CheckCircle2 className="mx-auto h-14 w-14 text-primary" aria-hidden="true" />
                <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
                  <dt className="font-medium">{t.receivedAt}</dt>
                  <dd>{formatReceived(done.received_at, lang)}</dd>
                  <dt className="font-medium">{t.reference2}</dt>
                  <dd>{done.reference_number}</dd>
                </dl>
                <p>{done.confirmation_sent ? t.mailSent(email.trim().toLowerCase()) : t.mailFailed}</p>
                <div>
                  <p className="text-sm font-medium mb-2">{t.statement}</p>
                  <div className="rounded-lg border border-border bg-secondary/30 p-5 whitespace-pre-line text-sm">{done.statement_text}</div>
                </div>
              </div>
            )}
          </div>
        </main>
        <Footer />
      </div>
    </>
  );
};

export default VertragWiderrufen;
