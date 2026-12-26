import Header from "@/components/Header";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import InternalLinks from "@/components/InternalLinks";
import CateringCTA from "@/components/CateringCTA";
import SEO from "@/components/SEO";
import StructuredData from "@/components/StructuredData";
import { LocalizedLink } from "@/components/LocalizedLink";
import { useLanguage } from "@/contexts/LanguageContext";
import { Badge } from "@/components/ui/badge";
import { Euro, FileText, Truck, Calculator, Building2, ShoppingBag } from "lucide-react";

const CateringPreiseMuenchen = () => {
  const { t, language } = useLanguage();

  const breadcrumbs = [
    { name: "Home", url: language === "de" ? "/" : "/en" },
    {
      name: language === "de" ? "Catering Preise München" : "Catering Prices Munich",
      url: language === "de" ? "/catering-preise-muenchen" : "/en/catering-prices-munich",
    },
  ];

  const faqItems = t.seo.cateringPreise.faq;

  const priceCategories = language === "de" ? [
    { category: "Fingerfood", price: "ab 4,90 € je Portion", ideal: "Empfänge, Networking", to: "seo.fingerfoodCatering" as const },
    { category: "Pizza", price: "ab 9,90 € je Pizza", ideal: "Geburtstage, lockere Feiern", to: "seo.pizzaCatering" as const },
    { category: "Buffet-Platten (6–8 Personen)", price: "ab 35 € je Platte", ideal: "Familienfeiern, Gartenpartys", to: "catering.platters" as const },
    { category: "Ofengerichte (6–8 Personen)", price: "ab 72 €", ideal: "Warme Buffets, Büro-Events", to: "catering.casseroles" as const },
    { category: "Desserts", price: "ab 5,50 € je Portion", ideal: "Zum Abschluss jeder Feier", to: "catering.desserts" as const },
    { category: "Buffet Classico Italiano (10 Positionen)", price: "65 € pro Person", ideal: "Firmenfeiern, Familienfeste", to: "catering.casseroles" as const },
    { category: "STORIA – Italian Catering Buffet (13 Positionen)", price: "85 € pro Person", ideal: "Firmenfeiern, Hochzeiten", to: "catering.casseroles" as const },
    { category: "Premium STORIA – Italian Catering Buffet (20 Positionen)", price: "110 € pro Person", ideal: "Hochzeiten, Jubiläen, Galas", to: "catering.casseroles" as const },
  ] : [
    { category: "Finger Food", price: "from €4.90 per portion", ideal: "Receptions, networking", to: "seo.fingerfoodCatering" as const },
    { category: "Pizza", price: "from €9.90 per pizza", ideal: "Birthdays, casual parties", to: "seo.pizzaCatering" as const },
    { category: "Buffet Platters (6–8 people)", price: "from €35 per platter", ideal: "Family celebrations, garden parties", to: "catering.platters" as const },
    { category: "Oven Dishes (6–8 people)", price: "from €72", ideal: "Hot buffets, office events", to: "catering.casseroles" as const },
    { category: "Desserts", price: "from €5.50 per portion", ideal: "A sweet finish to any party", to: "catering.desserts" as const },
    { category: "Buffet Classico Italiano (10 items)", price: "€65 per person", ideal: "Corporate events, family celebrations", to: "catering.casseroles" as const },
    { category: "STORIA – Italian Catering Buffet (13 items)", price: "€85 per person", ideal: "Corporate events, weddings", to: "catering.casseroles" as const },
    { category: "Premium STORIA – Italian Catering Buffet (20 items)", price: "€110 per person", ideal: "Weddings, anniversaries, galas", to: "catering.casseroles" as const },
  ];

  return (
    <>
      <SEO
        title={t.seo.cateringPreise.title}
        description={t.seo.cateringPreise.description}
        keywords={
          language === "de"
            ? "Catering Preise München, Was kostet Catering pro Person, Catering Kosten München, günstiges Catering München, Catering Preisliste, Buffet Preise München"
            : "catering prices Munich, how much does catering cost per person, catering costs Munich, affordable catering Munich"
        }
      />
      <StructuredData
        type="service"
        breadcrumbs={breadcrumbs}
        faqItems={faqItems}
        serviceData={{
          name: language === "de" ? "Catering Preise München" : "Catering Prices Munich",
          description:
            language === "de"
              ? "Transparente Catering-Preise in München: Fingerfood ab 4,90 € je Portion, Pizza ab 9,90 €, Buffets von 65 bis 110 € pro Person."
              : "Transparent catering prices in Munich: finger food from €4.90 per portion, pizza from €9.90, buffets from €65 to €110 per person.",
          serviceType: "Catering Service",
          areaServed: "München",
        }}
      />
      <Header />
      <Navigation />
      <div className="min-h-screen bg-background flex flex-col">
        <main className="flex-1">

          {/* Hero */}
          <section className="relative py-20 md:py-28 bg-gradient-to-b from-primary/5 to-background">
            <div className="container mx-auto px-4 text-center">
              <div className="flex flex-wrap justify-center gap-2 mb-6">
                <Badge variant="secondary" className="text-sm">Transparente Preise</Badge>
                <Badge variant="secondary" className="text-sm">Individuelle Angebote</Badge>
                <Badge variant="secondary" className="text-sm">Selbstabholung möglich</Badge>
              </div>
              <h1 className="text-4xl md:text-5xl font-serif font-medium mb-6">
                {language === "de" ? "Catering Preise München — Was kostet Catering pro Person?" : "Catering Prices Munich — How Much Does Catering Cost Per Person?"}
              </h1>
              <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
                {language === "de"
                  ? "Faire und transparente Preise für italienisches Catering — von einzelnen Fingerfood-Portionen bis zum Premium-Buffet."
                  : "Fair and transparent prices for Italian catering — from single finger food portions to the premium buffet."}
              </p>
            </div>
          </section>

          {/* Main Content */}
          <section className="container mx-auto px-4 py-16 md:py-24">
            <div className="max-w-4xl mx-auto">
              <div className="prose prose-lg max-w-none text-muted-foreground space-y-6">
                {language === "de" ? (
                  <>
                    <p>
                      Sie planen ein Event und möchten wissen, <strong>was Catering in München kostet</strong>?
                      Bei STORIA erhalten Sie hochwertige italienische Küche zu fairen Preisen —
                      transparent kalkuliert und individuell auf Ihre Wünsche abgestimmt.
                    </p>
                    <p>
                      Unsere Preise richten sich nach der Art des Caterings, der Personenzahl
                      und dem gewünschten Service-Level. Hier finden Sie eine Übersicht
                      unserer Preise.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      Planning an event and want to know <strong>how much catering costs in Munich</strong>?
                      At STORIA, you get high-quality Italian cuisine at fair prices —
                      transparently calculated and tailored to your needs.
                    </p>
                    <p>
                      Our prices depend on the type of catering, number of guests
                      and desired service level. Here you'll find an overview
                      of our prices.
                    </p>
                  </>
                )}
              </div>

              {/* Price Table */}
              <div className="mt-12">
                <h2 className="text-2xl md:text-3xl font-serif font-medium text-center mb-8">
                  {language === "de" ? "Preisübersicht — Ab-Preise" : "Price Overview — Starting Prices"}
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b-2 border-primary/20">
                        <th className="text-left py-4 px-4 font-medium">{language === "de" ? "Kategorie" : "Category"}</th>
                        <th className="text-left py-4 px-4 font-medium">{language === "de" ? "Preis" : "Price"}</th>
                        <th className="text-left py-4 px-4 font-medium hidden sm:table-cell">{language === "de" ? "Ideal für" : "Ideal for"}</th>
                        <th className="text-right py-4 px-4 font-medium"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {priceCategories.map((row, i) => (
                        <tr key={i} className="border-b border-border hover:bg-muted/30 transition-colors">
                          <td className="py-4 px-4 font-medium">{row.category}</td>
                          <td className="py-4 px-4 text-primary font-semibold">{row.price}</td>
                          <td className="py-4 px-4 text-sm text-muted-foreground hidden sm:table-cell">{row.ideal}</td>
                          <td className="py-4 px-4 text-right">
                            <LocalizedLink to={row.to} className="text-sm text-primary hover:underline">
                              {language === "de" ? "Details →" : "Details →"}
                            </LocalizedLink>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-sm text-muted-foreground mt-4 text-center">
                  {language === "de"
                    ? "Alle Preise sind Endpreise inkl. MwSt. Lieferkosten je nach Entfernung."
                    : "All prices are final prices incl. VAT. Delivery costs depending on distance."}
                </p>
              </div>

              {/* Content continues */}
              <div className="prose prose-lg max-w-none text-muted-foreground space-y-6 mt-12">
                {language === "de" ? (
                  <>
                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Was beeinflusst den Preis?
                    </h2>
                    <ul className="list-disc pl-6 space-y-2">
                      <li><strong>Personenzahl</strong> — Sie bestimmt die Menge und damit den Gesamtpreis</li>
                      <li><strong>Menüwahl</strong> — Von einfachem Fingerfood bis zum mehrgängigen Festmenü</li>
                      <li><strong>Lieferentfernung</strong> — Die Lieferkosten richten sich nach der Entfernung und werden im Warenkorb vorab angezeigt</li>
                      <li><strong>Service</strong> — Servicepersonal sowie Auf- und Abbau sind buchbar und werden nach Stunden berechnet</li>
                      <li><strong>Geschirr & Ausstattung</strong> — Catering kommt mit Mehrweggeschirr, das wir wieder abholen (Reinigung im Preis enthalten); Pizza kommt in Einwegverpackung; Warmhaltegeräte (Chafing Dishes) sind für 25 € je Stück im Warenkorb zubuchbar</li>
                    </ul>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Beispiel: Catering für 20 Personen
                    </h2>
                    <div className="not-prose grid grid-cols-1 md:grid-cols-3 gap-4 my-6">
                      {[
                        { variant: "Einfach", menu: "Buffet Classico Italiano", price: "1.300 €", detail: "65 € × 20 Pers." },
                        { variant: "Mittel", menu: "STORIA – Italian Catering Buffet", price: "1.700 €", detail: "85 € × 20 Pers." },
                        { variant: "Premium", menu: "Premium STORIA – Italian Catering Buffet", price: "2.200 €", detail: "110 € × 20 Pers." },
                      ].map((ex, i) => (
                        <div key={i} className="rounded-2xl border bg-card p-6 text-center">
                          <p className="text-sm font-medium text-primary mb-1">{ex.variant}</p>
                          <p className="text-lg font-semibold mb-2">{ex.price}</p>
                          <p className="text-sm text-muted-foreground">{ex.menu}</p>
                          <p className="text-xs text-muted-foreground mt-1">({ex.detail})</p>
                        </div>
                      ))}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Die Beträge sind Gesamtpreise für 20 Personen (Buffetpreis pro Person × 20), inkl. MwSt. und ohne Lieferung. Lieferkosten sowie Aufbau und Service kommen hinzu.{" "}
                      <LocalizedLink to="contact" className="underline hover:text-foreground transition-colors">
                        Kontaktieren Sie uns
                      </LocalizedLink>{" "}
                      für ein verbindliches Angebot.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Netto-Preise für Geschäftskunden
                    </h2>
                    <p>
                      Für Firmen und Geschäftskunden erstellen wir selbstverständlich{" "}
                      <strong>Netto-Rechnungen</strong> mit ausgewiesener USt. Geben Sie bei Ihrer
                      Anfrage einfach Ihre Firmenadresse und USt-IdNr. an — wir kümmern
                      uns um den Rest. Mehr Infos zum{" "}
                      <LocalizedLink to="seo.bueroCatering" className="underline hover:text-foreground transition-colors">
                        Büro-Catering
                      </LocalizedLink>.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Selbstabholung spart Lieferkosten
                    </h2>
                    <p>
                      Sie möchten Lieferkosten sparen? Holen Sie Ihre Bestellung einfach in
                      unserem Restaurant in der <strong>Karlstraße 47a, München Maxvorstadt</strong> ab.
                      Alles wird frisch zubereitet und sorgfältig verpackt — mit
                      Aufwärm-Anleitung wo nötig.
                    </p>
                  </>
                ) : (
                  <>
                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      What Influences the Price?
                    </h2>
                    <ul className="list-disc pl-6 space-y-2">
                      <li><strong>Number of guests</strong> — It determines the quantity and therefore the total price</li>
                      <li><strong>Menu choice</strong> — From simple finger food to multi-course set menus</li>
                      <li><strong>Delivery distance</strong> — Delivery costs depend on the distance and are shown in the cart before you order</li>
                      <li><strong>Service</strong> — Service staff as well as setup and cleanup can be booked and are charged by the hour</li>
                      <li><strong>Tableware & equipment</strong> — Catering comes with reusable tableware that we collect again (cleaning included in the price); pizza comes in disposable packaging; warming devices (chafing dishes) can be added in the cart for €25 per unit</li>
                    </ul>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Example: Catering for 20 People
                    </h2>
                    <div className="not-prose grid grid-cols-1 md:grid-cols-3 gap-4 my-6">
                      {[
                        { variant: "Simple", menu: "Buffet Classico Italiano", price: "€1,300", detail: "€65 × 20 ppl." },
                        { variant: "Medium", menu: "STORIA – Italian Catering Buffet", price: "€1,700", detail: "€85 × 20 ppl." },
                        { variant: "Premium", menu: "Premium STORIA – Italian Catering Buffet", price: "€2,200", detail: "€110 × 20 ppl." },
                      ].map((ex, i) => (
                        <div key={i} className="rounded-2xl border bg-card p-6 text-center">
                          <p className="text-sm font-medium text-primary mb-1">{ex.variant}</p>
                          <p className="text-lg font-semibold mb-2">{ex.price}</p>
                          <p className="text-sm text-muted-foreground">{ex.menu}</p>
                          <p className="text-xs text-muted-foreground mt-1">({ex.detail})</p>
                        </div>
                      ))}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      The amounts are total prices for 20 guests (buffet price per person × 20), incl. VAT and excluding delivery. Delivery costs as well as setup and service are charged in addition.{" "}
                      <LocalizedLink to="contact" className="underline hover:text-foreground transition-colors">
                        Contact us
                      </LocalizedLink>{" "}
                      for a binding quote.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Net Prices for Business Customers
                    </h2>
                    <p>
                      For companies and business customers, we provide{" "}
                      <strong>net invoices</strong> with VAT shown separately. Simply provide your
                      company address and VAT ID with your inquiry — we take care of the rest.
                      More about{" "}
                      <LocalizedLink to="seo.bueroCatering" className="underline hover:text-foreground transition-colors">
                        office catering
                      </LocalizedLink>.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Self-Pickup Saves Delivery Costs
                    </h2>
                    <p>
                      Want to save on delivery costs? Pick up your order from our restaurant
                      at <strong>Karlstraße 47a, Munich Maxvorstadt</strong>.
                      Everything freshly prepared and carefully packed — including
                      reheating instructions where needed.
                    </p>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* USP Grid */}
          <section className="py-16 md:py-20 bg-muted/30">
            <div className="container mx-auto px-4">
              <h2 className="text-2xl md:text-3xl font-serif font-medium text-center mb-12">
                {language === "de" ? "Warum STORIA Catering?" : "Why STORIA Catering?"}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-5xl mx-auto">
                {[
                  { icon: Euro, title: language === "de" ? "Faire Preise" : "Fair prices", desc: language === "de" ? "Transparente Kalkulation ohne versteckte Kosten." : "Transparent pricing with no hidden costs." },
                  { icon: FileText, title: language === "de" ? "Individuelle Angebote" : "Custom quotes", desc: language === "de" ? "Jedes Event ist anders — wir erstellen Ihr maßgeschneidertes Angebot." : "Every event is different — we create your tailored quote." },
                  { icon: Truck, title: language === "de" ? "Lieferung & Service" : "Delivery & service", desc: language === "de" ? "Lieferung in München und Umgebung; Aufbau, Abbau und Servicepersonal sind buchbar." : "Delivery in Munich and the surrounding area; setup, cleanup and service staff can be booked." },
                  { icon: Calculator, title: language === "de" ? "Netto für Firmen" : "Net for businesses", desc: language === "de" ? "Netto-Rechnungen mit ausgewiesener USt für Geschäftskunden." : "Net invoices with separate VAT for business customers." },
                  { icon: Building2, title: language === "de" ? "Im Restaurant feiern" : "Celebrate at the restaurant", desc: language === "de" ? "Alternativ: Event im Ristorante STORIA für 100 Gäste sitzend oder 200 stehend." : "Alternative: event at Ristorante STORIA for 100 seated or 200 standing guests." },
                  { icon: ShoppingBag, title: language === "de" ? "Selbstabholung möglich" : "Self-pickup available", desc: language === "de" ? "Abholen in der Karlstraße 47a — ohne Lieferkosten." : "Pick up at Karlstraße 47a — no delivery costs." },
                ].map((usp, i) => (
                  <div key={i} className="text-center p-6">
                    <usp.icon className="h-8 w-8 mx-auto mb-4 text-primary" />
                    <h3 className="font-medium text-lg mb-2">{usp.title}</h3>
                    <p className="text-sm text-muted-foreground">{usp.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Anlass-Section: All catering pages */}
          <section className="py-16 md:py-20">
            <div className="container mx-auto px-4">
              <h2 className="text-2xl md:text-3xl font-serif font-medium text-center mb-12">
                {language === "de" ? "Alle Catering-Kategorien" : "All Catering Categories"}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-5xl mx-auto">
                {[
                  { title: language === "de" ? "Fingerfood" : "Finger Food", desc: language === "de" ? "Fingerfood ab 4,90 € je Portion" : "Finger food from €4.90 per portion", to: "seo.fingerfoodCatering" as const },
                  { title: language === "de" ? "Pizza Catering" : "Pizza Catering", desc: language === "de" ? "Pizza ab 9,90 €" : "Pizza from €9.90", to: "seo.pizzaCatering" as const },
                  { title: language === "de" ? "Firmenfeier" : "Corporate Event", desc: language === "de" ? "Business Events & Feiern" : "Business events & celebrations", to: "seo.firmenfeier" as const },
                  { title: language === "de" ? "Büro-Catering" : "Office Catering", desc: language === "de" ? "Platten für 6–8 Personen ab 35 €" : "Platters for 6–8 people from €35", to: "seo.bueroCatering" as const },
                ].map((item, i) => (
                  <LocalizedLink key={i} to={item.to} className="group block p-6 rounded-2xl border bg-card hover:shadow-lg transition-all">
                    <h3 className="font-medium text-lg mb-2 group-hover:text-primary transition-colors">{item.title}</h3>
                    <p className="text-sm text-muted-foreground">{item.desc}</p>
                  </LocalizedLink>
                ))}
              </div>
            </div>
          </section>

          {/* FAQ Section */}
          <section className="py-12 md:py-16">
            <div className="container mx-auto px-4 max-w-4xl">
              <h2 className="text-2xl md:text-3xl font-serif font-medium mb-8 text-center">
                {t.seo.cateringPreise.faqTitle}
              </h2>
              <div className="space-y-6">
                {faqItems.map((faq, i) => (
                  <div key={i} className="border-b border-border pb-6">
                    <h3 className="text-lg font-medium mb-2">{faq.question}</h3>
                    <p className="text-muted-foreground leading-relaxed">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Ristorante Link */}
          <section className="bg-muted/50 border rounded-xl p-8 mb-8 text-center">
            <h2 className="text-xl font-semibold mb-3">
              {language === "de" ? "Lieber direkt im Restaurant feiern?" : "Prefer celebrating at the restaurant?"}
            </h2>
            <p className="text-muted-foreground mb-4">
              {language === "de"
                ? "Das Ristorante STORIA in München Maxvorstadt bietet Events direkt im Restaurant — stimmungsvolles Ambiente, italienische Küche und persönlicher Service für 100 Gäste sitzend oder 200 stehend."
                : "Ristorante STORIA in Munich Maxvorstadt offers events at the restaurant — atmospheric ambience, Italian cuisine and personal service for 100 seated or 200 standing guests."}
            </p>
            <a
              href="https://www.ristorantestoria.de/italienisches-restaurant-muenchen/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-primary hover:underline font-medium"
            >
              {language === "de" ? "→ Essen direkt im STORIA" : "→ Dine directly at STORIA"}
            </a>
          </section>

          <CateringCTA />
        </main>
        <InternalLinks />
        <Footer />
      </div>
    </>
  );
};

export default CateringPreiseMuenchen;
