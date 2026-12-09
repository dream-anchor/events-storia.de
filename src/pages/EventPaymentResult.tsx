import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Mail, XCircle } from "lucide-react";

/**
 * Rücksprungseiten für Event-Zahlungslinks (Anzahlung/Vorauszahlung aus MAESTRO).
 * Die Edge Function create-event-payment-session schickt Stripe hierher zurück:
 *   success_url → /payment/success?session_id=…
 *   cancel_url  → /payment/cancelled?payment_id=…
 * Bis 09.12.2026 gab es diese Routen nicht, Gäste landeten nach dem Bezahlen auf der 404-Seite.
 * Die Seite zeigt nur einen Hinweis; der Zahlungsstatus wird ausschließlich über den Stripe-Webhook gesetzt.
 * Zweisprachig, weil der Rücksprung keine Sprache mitbringt.
 */
const EventPaymentResult = ({ status }: { status: "success" | "cancelled" }) => {
  const ok = status === "success";

  return (
    <>
      <Helmet>
        <title>{ok ? "Zahlung erhalten — STORIA" : "Zahlung abgebrochen — STORIA"}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <main className="min-h-screen bg-background">
        <section className="container mx-auto px-4 py-16 md:py-24 max-w-2xl text-center">
          {ok ? (
            <CheckCircle2 className="mx-auto h-16 w-16 text-primary mb-6" aria-hidden="true" />
          ) : (
            <XCircle className="mx-auto h-16 w-16 text-muted-foreground mb-6" aria-hidden="true" />
          )}
          <h1 className="text-3xl md:text-4xl font-serif font-bold mb-2">
            {ok ? "Vielen Dank für Ihre Zahlung!" : "Die Zahlung wurde abgebrochen"}
          </h1>
          <p className="text-base text-muted-foreground mb-6" lang="en">
            {ok ? "Thank you for your payment!" : "The payment was cancelled"}
          </p>
          <p className="text-lg text-muted-foreground mb-2">
            {ok
              ? "Ihre Zahlung wurde erfolgreich übermittelt. Bei Rückfragen melden wir uns direkt bei Ihnen."
              : "Es wurde nichts abgebucht. Sie können den Zahlungslink aus unserer E-Mail jederzeit erneut öffnen."}
          </p>
          <p className="text-sm text-muted-foreground mb-8" lang="en">
            {ok
              ? "Your payment has been submitted successfully. We will contact you directly if anything is unclear."
              : "Nothing has been charged. You can open the payment link from our e-mail again at any time."}
          </p>

          <div className="bg-secondary/40 rounded-xl p-6 border border-border mb-8 text-left">
            <div className="flex items-start gap-3">
              <Mail className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" aria-hidden="true" />
              <div>
                <h2 className="font-semibold mb-2">Fragen? · Questions?</h2>
                <p className="text-sm text-muted-foreground">
                  <a href="mailto:info@events-storia.de" className="underline text-primary">info@events-storia.de</a>
                  {" · "}
                  <a href="tel:+498951519696" className="underline text-primary">+49 89 51519696</a>
                </p>
              </div>
            </div>
          </div>

          <Button asChild variant="outline">
            <Link to="/">Zur Startseite · Home</Link>
          </Button>
        </section>
      </main>
    </>
  );
};

export default EventPaymentResult;
