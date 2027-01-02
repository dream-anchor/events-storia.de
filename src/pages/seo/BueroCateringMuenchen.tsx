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
import { Clock, Truck, Users, Receipt, Building2, Repeat } from "lucide-react";

/**
 * Kleingruppen-Orientierung (Büro). Quellen der Zahlen (Stand 02.01.2027):
 * - Platten ab 35 €, Ofengerichte ab 72 € (je 6–8 Personen), Desserts ab 5,50 €, viele Fingerfood-Portionen ab 4 Personen:
 *   Live-Shopdaten (scripts/fetch-menu-data.ts → src/data/static-menus.json), Fakten-Angleichung #78 (077131c2), docs/seo-strategy.md
 * - Buffets 65 / 85 / 110 € pro Person, Gesamtpreise für 20 Personen 1.300 / 1.700 / 2.200 €: src/pages/seo/CateringPreiseMuenchen.tsx, FAQ in src/translations/de.ts
 * - Individuelles Angebot ab 50 Gästen: FAQ Fingerfood-Catering (src/translations/de.ts)
 * - Mindestbestellwert je einfache Strecke 50 / 150 / 200 €, Vorlauf 24 h, Wochenend-Frist: src/pages/FAQ.tsx, src/lib/orderSchedule.ts
 */
interface GroupRow {
  size: string;
  what: string;
  price: string;
}

const GROUP_ROWS: Record<"de" | "en", GroupRow[]> = {
  de: [
    {
      size: "4 bis 8 Personen",
      what: "Fingerfood-Portionen und Desserts (viele ab 4 Personen bestellbar), eine Platte oder ein Ofengericht für 6–8 Personen",
      price: "Platte ab 35 €, Ofengericht ab 72 €, Dessert ab 5,50 € je Portion",
    },
    {
      size: "ca. 10 Personen",
      what: "Zwei Platten oder eine Platte plus ein Ofengericht, je für 6–8 Personen gedacht",
      price: "Platten ab 35 € je Platte, Ofengerichte ab 72 €",
    },
    {
      size: "ca. 20 Personen",
      what: "Eines unserer drei Buffets, Angebot auf Anfrage; alternativ à la carte im Shop",
      price: "Buffet 65, 85 oder 110 € pro Person, also 1.300, 1.700 oder 2.200 € für 20 Personen (inkl. MwSt., ohne Lieferung)",
    },
    {
      size: "ab 50 Personen",
      what: "Individuelles Angebot nach Anfrage",
      price: "Buffets 65 bis 110 € pro Person, Gesamtpreis im Angebot",
    },
  ],
  en: [
    {
      size: "4 to 8 people",
      what: "Finger food portions and desserts (many can be ordered from 4 people), one platter or one oven dish for 6–8 people",
      price: "Platter from €35, oven dish from €72, dessert from €5.50 per portion",
    },
    {
      size: "about 10 people",
      what: "Two platters, or one platter plus one oven dish, each intended for 6–8 people",
      price: "Platters from €35 each, oven dishes from €72",
    },
    {
      size: "about 20 people",
      what: "One of our three buffets, quote on request; alternatively à la carte in the shop",
      price: "Buffet €65, €85 or €110 per person, i.e. €1,300, €1,700 or €2,200 for 20 people (incl. VAT, excl. delivery)",
    },
    {
      size: "50 people and more",
      what: "Individual quote on request",
      price: "Buffets €65 to €110 per person, total price in the quote",
    },
  ],
};

const BueroCateringMuenchen = () => {
  const { t, language } = useLanguage();

  const breadcrumbs = [
    { name: "Home", url: language === "de" ? "/" : "/en" },
    {
      name: language === "de" ? "Büro Catering München" : "Office Catering Munich",
      url: language === "de" ? "/buero-catering-muenchen" : "/en/office-catering-munich",
    },
  ];

  const faqItems = t.seo.bueroCatering.faq;

  return (
    <>
      <SEO
        title={t.seo.bueroCatering.title}
        description={t.seo.bueroCatering.description}
        keywords={
          language === "de"
            ? "Büro Catering München, Office Catering München, Business Lunch München, Meeting Catering, Team Lunch München, messe catering, seminar catering"
            : "office catering Munich, business lunch Munich, meeting catering Munich, team lunch Munich, trade fair catering"
        }
      />
      <StructuredData
        type="service"
        breadcrumbs={breadcrumbs}
        faqItems={faqItems}
        serviceData={{
          name: language === "de" ? "Büro Catering München" : "Office Catering Munich",
          description:
            language === "de"
              ? "Italienisches Büro-Catering für Business Lunch, Team-Lunch und Meeting-Catering in München."
              : "Italian office catering for business lunch, team lunch and meeting catering in Munich.",
          serviceType: "Office Catering Service",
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
                <Badge variant="secondary" className="text-sm">Business Lunch</Badge>
                <Badge variant="secondary" className="text-sm">Lieferung ins Büro</Badge>
                <Badge variant="secondary" className="text-sm">Für kleine Teams</Badge>
              </div>
              <h1 className="text-4xl md:text-5xl font-serif font-medium mb-6">
                {language === "de" ? "Büro Catering in München" : "Office Catering in Munich"}
              </h1>
              <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
                {language === "de"
                  ? "Italienischer Business Lunch, Team-Lunch und Meeting-Catering – frisch geliefert ins Büro."
                  : "Italian business lunch, team lunch and meeting catering – freshly delivered to your office."}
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
                      Ein gutes Mittagessen stärkt das Team und macht den Arbeitstag produktiver. Mit
                      unserem <strong>Büro Catering in München</strong> bringen wir frische italienische
                      Küche direkt an Ihren Schreibtisch – unkompliziert, pünktlich und immer
                      servierbereit. Ob täglicher Business Lunch, wöchentlicher Team-Lunch oder Catering
                      für wichtige Meetings – STORIA ist Ihr zuverlässiger Partner.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Unsere Büro-Catering-Formate
                    </h2>
                    <ul className="list-disc pl-6 space-y-2">
                      <li><strong>Team-Lunch</strong> –{" "}
                        <LocalizedLink to="catering.platters" className="underline hover:text-foreground transition-colors">Sharing-Platten</LocalizedLink>{" "}
                        mit Antipasti, Bruschette und Salaten</li>
                      <li><strong>Meeting-Catering</strong> –{" "}
                        <LocalizedLink to="catering.fingerfood" className="underline hover:text-foreground transition-colors">Fingerfood und Häppchen</LocalizedLink>{" "}
                        für Besprechungen, Workshops und Konferenzen</li>
                      <li><strong><LocalizedLink to="seo.pizzaCatering" className="underline hover:text-foreground transition-colors">Pizza-Lunch</LocalizedLink></strong>{" "}
                        – Neapolitanische Steinofen-Pizza als beliebter Team-Klassiker</li>
                      <li><strong>Warme Mahlzeiten</strong> –{" "}
                        <LocalizedLink to="catering.casseroles" className="underline hover:text-foreground transition-colors">Pasta, Aufläufe und warme Gerichte</LocalizedLink>{" "}
                        für ein sättigendes Mittagessen</li>
                    </ul>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Auch für Messen & Seminare
                    </h2>
                    <p>
                      Neben dem klassischen Büro-Catering liefern wir auch direkt zu <strong>Messen und Seminaren</strong>:
                      Zur <strong>Messe München/Riem</strong>, zum ICM, zum MOC oder zu Seminarräumen in ganz München.
                      Kontaktieren Sie uns für spezielle <strong>Messe-Catering-Pakete</strong> und Seminar-Verpflegung.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Beliebt bei Münchner Unternehmen
                    </h2>
                    <p>
                      Zahlreiche Unternehmen in der Münchner Innenstadt, Maxvorstadt, Schwabing und
                      darüber hinaus vertrauen auf unser Büro-Catering. Ob Start-up, Agentur oder
                      Konzern – wir passen unser Angebot an Ihre Bedürfnisse an.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Auch für besondere Büro-Anlässe
                    </h2>
                    <p>
                      Neben dem regulären Business Lunch bieten wir auch Catering für besondere
                      Büro-Events: Onboarding-Lunch für neue Mitarbeiter,{" "}
                      <LocalizedLink to="seo.firmenfeier" className="underline hover:text-foreground transition-colors">Firmenjubiläen</LocalizedLink>
                      , Projektabschlüsse oder{" "}
                      <LocalizedLink to="seo.weihnachtsfeier" className="underline hover:text-foreground transition-colors">die Weihnachtsfeier im Büro</LocalizedLink>
                      . Mit{" "}
                      <LocalizedLink to="catering.desserts" className="underline hover:text-foreground transition-colors">hausgemachtem Tiramisù</LocalizedLink>{" "}
                      als Nachtisch wird jedes Büro-Essen zum Highlight.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Jetzt Büro-Catering bestellen
                    </h2>
                    <p>
                      Bestellen Sie bequem online oder{" "}
                      <LocalizedLink to="contact" className="underline hover:text-foreground transition-colors">kontaktieren Sie uns</LocalizedLink>{" "}
                      telefonisch. Wir beraten Sie gerne und erstellen Ihnen ein individuelles Angebot
                      für regelmäßiges oder einmaliges Büro-Catering. Netto-Rechnungen für Geschäftskunden
                      sind selbstverständlich möglich.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      A good lunch strengthens the team and makes the working day more productive. With
                      our <strong>office catering in Munich</strong>, we bring fresh Italian cuisine
                      directly to your desk – uncomplicated, on time and always ready to serve.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Our Office Catering Formats
                    </h2>
                    <ul className="list-disc pl-6 space-y-2">
                      <li><strong>Team Lunch</strong> –{" "}
                        <LocalizedLink to="catering.platters" className="underline hover:text-foreground transition-colors">Sharing platters</LocalizedLink>{" "}
                        with antipasti, bruschetta and salads</li>
                      <li><strong>Meeting Catering</strong> –{" "}
                        <LocalizedLink to="catering.fingerfood" className="underline hover:text-foreground transition-colors">Finger food and canapés</LocalizedLink>{" "}
                        for meetings, workshops and conferences</li>
                      <li><strong><LocalizedLink to="seo.pizzaCatering" className="underline hover:text-foreground transition-colors">Pizza Lunch</LocalizedLink></strong>{" "}
                        – Neapolitan stone-oven pizza as the popular team classic</li>
                      <li><strong>Hot Meals</strong> –{" "}
                        <LocalizedLink to="catering.casseroles" className="underline hover:text-foreground transition-colors">Pasta, casseroles and hot dishes</LocalizedLink>{" "}
                        for a filling lunch</li>
                    </ul>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Also for Trade Fairs & Seminars
                    </h2>
                    <p>
                      Besides classic office catering, we also deliver directly to <strong>trade fairs and seminars</strong>:
                      to <strong>Messe München/Riem</strong>, ICM, MOC or seminar rooms throughout Munich.
                      Contact us for special <strong>trade fair catering packages</strong>.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Popular with Munich Businesses
                    </h2>
                    <p>
                      Numerous companies in Munich's city centre, Maxvorstadt, Schwabing and beyond
                      trust our office catering. Whether start-up, agency or corporation – we adapt
                      our offering to your needs.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Also for Special Office Occasions
                    </h2>
                    <p>
                      Besides regular business lunch, we also offer catering for special office events:
                      onboarding lunch,{" "}
                      <LocalizedLink to="seo.firmenfeier" className="underline hover:text-foreground transition-colors">company anniversaries</LocalizedLink>
                      , project completions or{" "}
                      <LocalizedLink to="seo.weihnachtsfeier" className="underline hover:text-foreground transition-colors">the Christmas party at the office</LocalizedLink>
                      . With{" "}
                      <LocalizedLink to="catering.desserts" className="underline hover:text-foreground transition-colors">homemade tiramisù</LocalizedLink>{" "}
                      for dessert, every office meal becomes a highlight.
                    </p>

                    <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mt-10 mb-4">
                      Order Office Catering Now
                    </h2>
                    <p>
                      Order conveniently online or{" "}
                      <LocalizedLink to="contact" className="underline hover:text-foreground transition-colors">contact us</LocalizedLink>{" "}
                      by phone. Net invoices for business customers are available as standard.
                    </p>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Kleingruppen: 10 / 20 / 50 Personen */}
          <section className="container mx-auto px-4 pb-16 md:pb-24">
            <div className="max-w-4xl mx-auto">
              <h2 className="text-2xl md:text-3xl font-serif font-medium text-foreground mb-4">
                {language === "de"
                  ? "Büro-Catering für 10, 20 oder 50 Personen: Mengen und Kosten"
                  : "Office catering for 10, 20 or 50 people: quantities and costs"}
              </h2>
              <p className="text-muted-foreground mb-6">
                {language === "de"
                  ? "Was das Büro-Catering kostet, hängt von Gruppengröße und Auswahl ab. Die Übersicht zeigt, welche Produkte im Shop zu welcher Gruppe passen, mit den Preisen aus dem Shop."
                  : "What office catering costs depends on group size and selection. The overview shows which shop products suit which group, with the prices from the shop."}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b-2 border-primary/20">
                      <th scope="col" className="py-4 px-4 font-medium">{language === "de" ? "Gruppengröße" : "Group size"}</th>
                      <th scope="col" className="py-4 px-4 font-medium">{language === "de" ? "Was sich bestellen lässt" : "What you can order"}</th>
                      <th scope="col" className="py-4 px-4 font-medium">{language === "de" ? "Preise" : "Prices"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {GROUP_ROWS[language === "de" ? "de" : "en"].map((row) => (
                      <tr key={row.size} className="border-b border-border align-top">
                        <th scope="row" className="py-4 px-4 font-medium whitespace-nowrap">{row.size}</th>
                        <td className="py-4 px-4 text-muted-foreground">{row.what}</td>
                        <td className="py-4 px-4 text-muted-foreground">{row.price}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="list-disc pl-6 space-y-2 text-muted-foreground mt-8">
                {language === "de" ? (
                  <>
                    <li><strong>Mindestbestellwert bei Lieferung:</strong> je einfache Strecke bis 1 km 50 €, bis 8 km 150 €, darüber 200 €. Liegt der Warenwert darunter, berechnen wir die Differenz als Mindermengenzuschlag. Bei Selbstabholung gibt es keinen Mindestbestellwert.</li>
                    <li><strong>Vorlauf:</strong> mindestens 24 Stunden; Lieferungen am Wochenende bis Donnerstag, 23:59 Uhr, bestellen.</li>
                    <li><strong>Rechnung:</strong> alle Preise inkl. MwSt., für Firmenkunden stellen wir Netto-Rechnungen aus. Lieferkosten sehen Sie im Warenkorb vor der Bestellung.</li>
                  </>
                ) : (
                  <>
                    <li><strong>Minimum order value for delivery:</strong> per one-way trip €50 up to 1 km, €150 up to 8 km, €200 beyond. If the value of your goods is below it, we charge the difference as a small-order surcharge. There is no minimum order value for self-pickup.</li>
                    <li><strong>Lead time:</strong> at least 24 hours; weekend deliveries must be ordered by Thursday, 11:59 pm.</li>
                    <li><strong>Invoice:</strong> all prices include VAT; we issue net invoices for business customers. You see delivery costs in the cart before you order.</li>
                  </>
                )}
              </ul>
              <p className="text-muted-foreground mt-6">
                {language === "de" ? (
                  <>
                    Zur Auswahl:{" "}
                    <LocalizedLink to="catering.fingerfood" className="underline hover:text-foreground transition-colors">Fingerfood-Buffet</LocalizedLink>,{" "}
                    <LocalizedLink to="catering.platters" className="underline hover:text-foreground transition-colors">Platten zum Teilen</LocalizedLink>{" "}
                    und alle Preise in der{" "}
                    <LocalizedLink to="seo.cateringPreise" className="underline hover:text-foreground transition-colors">Preisübersicht für Catering in München</LocalizedLink>.
                  </>
                ) : (
                  <>
                    To choose from:{" "}
                    <LocalizedLink to="catering.fingerfood" className="underline hover:text-foreground transition-colors">finger food buffet</LocalizedLink>,{" "}
                    <LocalizedLink to="catering.platters" className="underline hover:text-foreground transition-colors">sharing platters</LocalizedLink>{" "}
                    and all prices in the{" "}
                    <LocalizedLink to="seo.cateringPreise" className="underline hover:text-foreground transition-colors">catering price overview for Munich</LocalizedLink>.
                  </>
                )}
              </p>
            </div>
          </section>

          {/* USP Grid */}
          <section className="py-16 md:py-20 bg-muted/30">
            <div className="container mx-auto px-4">
              <h2 className="text-2xl md:text-3xl font-serif font-medium text-center mb-12">
                {language === "de" ? "Warum Büro-Catering von STORIA?" : "Why Office Catering from STORIA?"}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-5xl mx-auto">
                {[
                  { icon: Clock, title: language === "de" ? "Pünktlich geliefert" : "Delivered on time", desc: language === "de" ? "Lieferung zur gewünschten Uhrzeit — verlässlich wie ein Uhrwerk." : "Delivery at your preferred time — reliable as clockwork." },
                  { icon: Users, title: language === "de" ? "Für kleine Teams" : "For small teams", desc: language === "de" ? "Viele Portionen ab 4 Personen — ideal für Meetings und Workshops." : "Many portions from 4 people — ideal for meetings and workshops." },
                  { icon: Repeat, title: language === "de" ? "Stammkunden-Konditionen" : "Regular customer rates", desc: language === "de" ? "Sonderkonditionen für regelmäßige Bestellungen." : "Special rates for regular orders." },
                  { icon: Truck, title: language === "de" ? "Auch zur Messe" : "Also to trade fairs", desc: language === "de" ? "Lieferung zur Messe München/Riem, ICM und MOC." : "Delivery to Messe München/Riem, ICM and MOC." },
                  { icon: Receipt, title: language === "de" ? "Netto-Rechnungen" : "Net invoices", desc: language === "de" ? "Netto-Rechnungen für Geschäftskunden auf Wunsch." : "Net invoices for business customers on request." },
                  { icon: Building2, title: language === "de" ? "Umweltfreundlich" : "Eco-friendly", desc: language === "de" ? "Nachhaltige Verpackungen und umweltbewusste Lieferung." : "Sustainable packaging and eco-conscious delivery." },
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

          {/* Perfekt für... */}
          <section className="py-16 md:py-20">
            <div className="container mx-auto px-4">
              <h2 className="text-2xl md:text-3xl font-serif font-medium text-center mb-12">
                {language === "de" ? "Perfekt für Ihren Büro-Anlass" : "Perfect for Your Office Occasion"}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-5xl mx-auto">
                {[
                  { title: language === "de" ? "Team-Lunch" : "Team Lunch", desc: language === "de" ? "Wöchentliches Mittagessen für das Team" : "Weekly lunch for the team", to: "seo.italienischesCatering" as const },
                  { title: language === "de" ? "Meeting-Catering" : "Meeting Catering", desc: language === "de" ? "Fingerfood und Häppchen für Meetings" : "Finger food for meetings", to: "catering.fingerfood" as const },
                  { title: language === "de" ? "Pizza-Lunch" : "Pizza Lunch", desc: language === "de" ? "Der beliebte Team-Klassiker" : "The popular team classic", to: "seo.pizzaCatering" as const },
                  { title: language === "de" ? "Firmenfeier" : "Corporate Event", desc: language === "de" ? "Jubiläum, Sommerfest & mehr" : "Anniversary, summer party & more", to: "seo.firmenfeier" as const },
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
                {t.seo.bueroCatering.faqTitle}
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
              {language === "de" ? "Lieber Mittagessen direkt im Restaurant?" : "Prefer lunch directly at the restaurant?"}
            </h2>
            <p className="text-muted-foreground mb-4">
              {language === "de"
                ? "Das Ristorante STORIA in München Maxvorstadt serviert täglich ein Mittagsmenü – frisch gekocht, mit wechselnden Pasta- und Pizzaspecials."
                : "Ristorante STORIA in Munich Maxvorstadt serves a daily lunch menu – freshly cooked, with changing pasta and pizza specials."}
            </p>
            <a
              href="https://www.ristorantestoria.de/lunch-muenchen-maxvorstadt/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-primary hover:underline font-medium"
            >
              {language === "de" ? "→ Mittagsmenü im STORIA entdecken" : "→ Discover the lunch menu at STORIA"}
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

export default BueroCateringMuenchen;
