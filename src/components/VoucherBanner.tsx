import { ArrowRight, Gift } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { trackEvent } from "@/lib/analytics";
import { LocalizedLink } from "@/components/LocalizedLink";

/** Startseiten-Kachel für den Gutschein, direkt unter dem Geschenkkorb-Banner.
 *  Ziel ist die Kaufseite /gutschein/ (Marke + Kauf); die ausführliche Seite liegt auf ristorantestoria.de. */
const VoucherBanner = () => {
  const { language } = useLanguage();
  const de = language === "de";

  return (
    <section className="bg-background pb-6 md:pb-10" aria-labelledby="voucher-banner-heading">
      <div className="container mx-auto px-4">
        <LocalizedLink
          to="voucher"
          onClick={() => trackEvent("voucher_click", { location: "startseite-kachel" })}
          className="group flex flex-col items-start gap-5 border border-border bg-secondary/40 px-5 py-7 transition-colors hover:bg-secondary/60 sm:flex-row sm:items-center sm:justify-between sm:px-8 md:px-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          <div className="flex items-start gap-4">
            <Gift className="mt-1 h-8 w-8 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <h2 id="voucher-banner-heading" className="font-serif text-2xl font-medium md:text-3xl">
                {de ? "STORIA Gutschein verschenken" : "Give a STORIA gift voucher"}
              </h2>
              <p className="mt-2 max-w-[56ch] text-base text-muted-foreground">
                {de
                  ? "Betrag von 10 bis 500 €, als PDF per E-Mail. Einlösbar im Ristorante STORIA in der Karlstraße 47a."
                  : "Amount from €10 to €500, as a PDF by email. Redeemable at Ristorante STORIA, Karlstraße 47a."}
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-primary px-6 py-3 text-[0.95rem] font-semibold text-primary-foreground transition-colors group-hover:bg-primary/90">
            {de ? "Gutschein kaufen" : "Buy a voucher"}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </LocalizedLink>
      </div>
    </section>
  );
};

export default VoucherBanner;
