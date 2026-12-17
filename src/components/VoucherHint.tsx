import { Gift } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { trackEvent } from "@/lib/analytics";
import { LocalizedLink } from "@/components/LocalizedLink";

interface VoucherHintProps {
  /** "catering": Block für die Catering-Landingpages; "basket": kurzer Verweis auf der Geschenkkorb-Seite */
  variant?: "catering" | "basket";
}

/** Verweis auf die Gutschein-Kaufseite. Ändert nichts an Title/H1/Description der Seite, in der er steht. */
const VoucherHint = ({ variant = "catering" }: VoucherHintProps) => {
  const { language } = useLanguage();
  const de = language === "de";

  if (variant === "basket") {
    return (
      <p className="mt-10 text-center text-base text-muted-foreground">
        <LocalizedLink to="voucher" onClick={() => trackEvent("voucher_click", { location: "geschenkkoerbe" })} className="inline-flex items-center gap-2 text-primary underline underline-offset-4 hover:no-underline">
          <Gift className="h-4 w-4" aria-hidden="true" />
          {de ? "Lieber einen Gutschein?" : "Prefer a voucher?"}
        </LocalizedLink>
      </p>
    );
  }

  return (
    <section className="container mx-auto px-4 pb-12">
      <div className="mx-auto max-w-4xl rounded-lg border border-border bg-secondary/40 p-6 md:p-8">
        <h2 className="mb-3 font-serif text-2xl font-medium">
          {de ? "Gutschein als Geschenk für Ihr Team und Ihre Gäste" : "A voucher as a gift for your team and your guests"}
        </h2>
        <p className="text-muted-foreground">
          {de
            ? "Mit dem STORIA Gutschein schenken Sie einen Besuch im Ristorante STORIA in der Karlstraße 47a. Betrag und Motiv wählen Sie online, der Gutschein kommt als PDF per E-Mail."
            : "With the STORIA gift voucher you give a visit to Ristorante STORIA at Karlstraße 47a. You choose the amount and design online, and the voucher arrives as a PDF by email."}
        </p>
        <p className="mt-4">
          <LocalizedLink to="voucher" onClick={() => trackEvent("voucher_click", { location: "catering-hinweis" })} className="font-medium text-primary underline underline-offset-4 hover:no-underline">
            {de ? "Zum STORIA Gutschein" : "To the STORIA gift voucher"}
          </LocalizedLink>
        </p>
      </div>
    </section>
  );
};

export default VoucherHint;
