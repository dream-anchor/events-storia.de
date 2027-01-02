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
import OfficeImage from "@/components/buero/OfficeImage";
import ProductCard from "@/components/buero/ProductCard";
import {
  Clock,
  Truck,
  Users,
  Receipt,
  Building2,
  Repeat,
  Check,
  PartyPopper,
  ShoppingBag,
  Presentation,
  ArrowRight,
} from "lucide-react";
import {
  BUFFET_GUESTS_EXAMPLE,
  FORMAT_IMAGES,
  IMAGES,
  OFFICE_BUFFETS,
  formatEuro,
  getOfficeEventPackages,
  getOfficeGroups,
  getPriceFloor,
  type ImageSet,
  type Lang,
} from "@/lib/bueroCatering";
import { kiAltSuffix } from "@/lib/kiAlt";

/**
 * Büro-Catering-Landingpage. Quellen der Zahlen (Stand 02.01.2027), alles statisch im HTML (Prerender):
 * - Produktkarten sowie „Platten ab / Ofengerichte ab / Desserts ab“: src/data/static-menus.json (Build-Abzug der Shop-Karte),
 *   Auswahl und Bilder in src/lib/bueroCatering.ts
 * - Buffets 65 / 85 / 110 € pro Person; Gesamtpreis für 20 Personen = Preis × 20 (Beispiel, inkl. MwSt., ohne Lieferung):
 *   src/pages/seo/CateringPreiseMuenchen.tsx, docs/seo-strategy.md (Fakten-Angleichung 20.12.2026)
 * - Event-Pakete im STORIA (Network-Aperitivo, Business Dinner): src/data/static-packages.json (Tabelle `packages`)
 * - Mindestbestellwert je einfache Strecke 50 / 150 / 200 €, Vorlauf 24 h, Wochenend-Frist: src/pages/FAQ.tsx, src/lib/orderSchedule.ts
 */

const labelClass = "font-mono text-xs uppercase tracking-[0.18em] text-primary";
const sectionH2Class = "font-serif text-3xl font-medium md:text-4xl";
const linkClass = "underline underline-offset-2 transition-colors hover:text-foreground";

interface GroupCopy {
  title: string;
  text: string;
}

const GROUP_COPY: Record<Lang, Record<string, GroupCopy>> = {
  de: {
    "gruppe-4-8": {
      title: "4 bis 8 Personen",
      text: "Fingerfood-Portionen und Desserts (viele ab 4 Personen bestellbar), alternativ eine Platte oder ein Ofengericht für 6–8 Personen.",
    },
    "gruppe-10": {
      title: "ca. 10 Personen",
      text: "Zwei Platten oder eine Platte plus ein Ofengericht, je für 6–8 Personen gedacht.",
    },
    "gruppe-20": {
      title: "ca. 20 Personen",
      text: "Eines unserer drei Buffets (Angebot auf Anfrage, siehe unten) oder à la carte im Shop: mehrere Platten und Ofengerichte, je für 6–8 Personen gedacht.",
    },
    "gruppe-50": {
      title: "ab 50 Personen",
      text: "Individuelles Angebot nach Anfrage.",
    },
  },
  en: {
    "gruppe-4-8": {
      title: "4 to 8 people",
      text: "Finger food portions and desserts (many can be ordered from 4 people), or one platter or one oven dish for 6–8 people.",
    },
    "gruppe-10": {
      title: "About 10 people",
      text: "Two platters, or one platter plus one oven dish, each intended for 6–8 people.",
    },
    "gruppe-20": {
      title: "About 20 people",
      text: "One of our three buffets (quote on request, see below) or à la carte in the shop: several platters and oven dishes, each intended for 6–8 people.",
    },
    "gruppe-50": {
      title: "50 people and more",
      text: "Individual quote on request.",
    },
  },
};

interface ImageCardProps {
  image: ImageSet;
  alt: string;
  sizes: string;
  className: string;
  badge?: string;
}

/** Bildfläche mit optionalem Preis-Badge (Buffets, Event-Pakete). */
const ImageCard = ({ image, alt, sizes, className, badge }: ImageCardProps) => (
  <div className={`relative overflow-hidden ${className}`}>
    <OfficeImage image={image} alt={alt} sizes={sizes} className="h-full w-full object-cover" />
    {badge && (
      <span className="absolute left-3 top-3 z-10 rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground shadow-md">
        {badge}
      </span>
    )}
  </div>
);

const BueroCateringMuenchen = () => {
  const { t, language } = useLanguage();
  const lang: Lang = language === "de" ? "de" : "en";
  const de = lang === "de";

  const breadcrumbs = [
    { name: "Home", url: de ? "/" : "/en" },
    {
      name: de ? "Büro Catering München" : "Office Catering Munich",
      url: de ? "/buero-catering-muenchen" : "/en/office-catering-munich",
    },
  ];

  const faqItems = t.seo.bueroCatering.faq;
  const groups = getOfficeGroups(lang);
  const floor = getPriceFloor();
  const eventPackages = getOfficeEventPackages(lang);

  const buffetFirst = OFFICE_BUFFETS[0].pricePerPerson;
  const buffetLast = OFFICE_BUFFETS[OFFICE_BUFFETS.length - 1].pricePerPerson;
  const buffetFrom = de ? String(buffetFirst) : formatEuro(buffetFirst, lang);
  const buffetTo = formatEuro(buffetLast, lang);

  const priceChips: { label: string; price: number }[] = [];
  if (floor.platter !== null) priceChips.push({ label: de ? "Platten (6–8 Personen) ab" : "Platters (6–8 people) from", price: floor.platter });
  if (floor.oven !== null) priceChips.push({ label: de ? "Ofengerichte (6–8 Personen) ab" : "Oven dishes (6–8 people) from", price: floor.oven });
  if (floor.dessert !== null) priceChips.push({ label: de ? "Desserts je Portion ab" : "Desserts per portion from", price: floor.dessert });

  const usps = [
    { icon: Clock, title: de ? "Pünktlich geliefert" : "Delivered on time", desc: de ? "Lieferung zur gewünschten Uhrzeit — verlässlich wie ein Uhrwerk." : "Delivery at your preferred time — reliable as clockwork." },
    { icon: Users, title: de ? "Für kleine Teams" : "For small teams", desc: de ? "Viele Portionen ab 4 Personen — ideal für Meetings und Workshops." : "Many portions from 4 people — ideal for meetings and workshops." },
    { icon: Repeat, title: de ? "Stammkunden-Konditionen" : "Regular customer rates", desc: de ? "Sonderkonditionen für regelmäßige Bestellungen." : "Special rates for regular orders." },
    { icon: Truck, title: de ? "Auch zur Messe" : "Also to trade fairs", desc: de ? "Lieferung zur Messe München/Riem, ICM und MOC." : "Delivery to Messe München/Riem, ICM and MOC." },
    { icon: Receipt, title: de ? "Netto-Rechnungen" : "Net invoices", desc: de ? "Netto-Rechnungen für Geschäftskunden auf Wunsch." : "Net invoices for business customers on request." },
    { icon: Building2, title: de ? "Umweltfreundlich" : "Eco-friendly", desc: de ? "Nachhaltige Verpackungen und umweltbewusste Lieferung." : "Sustainable packaging and eco-conscious delivery." },
  ];

  const occasions = [
    { title: de ? "Team-Lunch" : "Team Lunch", desc: de ? "Wöchentliches Mittagessen für das Team" : "Weekly lunch for the team", to: "seo.italienischesCatering" as const },
    { title: de ? "Meeting-Catering" : "Meeting Catering", desc: de ? "Fingerfood und Häppchen für Meetings" : "Finger food for meetings", to: "catering.fingerfood" as const },
    { title: de ? "Pizza-Lunch" : "Pizza Lunch", desc: de ? "Der beliebte Team-Klassiker" : "The popular team classic", to: "seo.pizzaCatering" as const },
    { title: de ? "Firmenfeier" : "Corporate Event", desc: de ? "Jubiläum, Sommerfest & mehr" : "Anniversary, summer party & more", to: "seo.firmenfeier" as const },
  ];

  return (
    <>
      <SEO
        title={t.seo.bueroCatering.title}
        description={t.seo.bueroCatering.description}
        keywords={
          de
            ? "Büro Catering München, Office Catering München, Business Lunch München, Meeting Catering, Team Lunch München, messe catering, seminar catering"
            : "office catering Munich, business lunch Munich, meeting catering Munich, team lunch Munich, trade fair catering"
        }
      />
      <StructuredData
        type="service"
        breadcrumbs={breadcrumbs}
        faqItems={faqItems}
        serviceData={{
          name: de ? "Büro Catering München" : "Office Catering Munich",
          description: de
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

          {/* Hero mit Bild */}
          <section className="relative overflow-hidden bg-gradient-to-b from-primary/5 to-background py-16 md:py-24">
            <div className="container mx-auto px-4">
              <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2 lg:gap-14">
                <div>
                  <div className="mb-6 flex flex-wrap gap-2">
                    <Badge variant="secondary" className="text-sm">Business Lunch</Badge>
                    <Badge variant="secondary" className="text-sm">{de ? "Lieferung ins Büro" : "Delivery to your office"}</Badge>
                    <Badge variant="secondary" className="text-sm">{de ? "Für kleine Teams" : "For small teams"}</Badge>
                  </div>
                  <h1 className="mb-6 font-serif text-4xl font-medium md:text-5xl">
                    {de ? "Büro Catering in München" : "Office Catering in Munich"}
                  </h1>
                  <p className="mb-8 max-w-xl text-xl text-muted-foreground">
                    {de
                      ? "Italienischer Business Lunch, Team-Lunch und Meeting-Catering – frisch geliefert ins Büro."
                      : "Italian business lunch, team lunch and meeting catering – freshly delivered to your office."}
                  </p>
                  <div className="mb-8 flex flex-col gap-3 sm:flex-row">
                    <LocalizedLink
                      to="catering.platters"
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-8 text-base font-medium text-primary-foreground shadow-md transition-colors hover:bg-primary/90 motion-reduce:transition-none"
                    >
                      {de ? "Jetzt im Shop bestellen" : "Order in the shop"}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </LocalizedLink>
                    <LocalizedLink
                      to="contact"
                      className="inline-flex min-h-12 items-center justify-center rounded-lg border border-primary/30 bg-card/70 px-8 text-base font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground motion-reduce:transition-none"
                    >
                      {de ? "Angebot anfragen" : "Request a quote"}
                    </LocalizedLink>
                  </div>
                  {priceChips.length > 0 && (
                    <ul className="flex flex-wrap gap-2" aria-label={de ? "Preisüberblick" : "Price overview"}>
                      {priceChips.map((chip) => (
                        <li key={chip.label} className="rounded-2xl border border-border/60 bg-card/80 px-4 py-2">
                          <span className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{chip.label}</span>
                          <span className="font-serif text-lg font-medium text-primary">{formatEuro(chip.price, lang)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <figure>
                  <OfficeImage
                    image={IMAGES.hero}
                    alt={
                      de
                        ? "STORIA Catering Lieferservice München – Lieferwagen und Vespa am Marienplatz"
                        : "STORIA Catering Delivery Service Munich – Delivery truck and Vespa at Marienplatz"
                    }
                    sizes="(min-width: 1024px) 560px, 100vw"
                    priority
                    ki={false}
                    className="w-full rounded-2xl shadow-xl"
                  />
                </figure>
              </div>
            </div>
          </section>

          {/* Vertrauen */}
          <section className="border-y border-border/60 bg-card/60">
            <div className="container mx-auto grid grid-cols-1 gap-4 px-4 py-6 sm:grid-cols-3">
              {[
                { icon: Clock, text: de ? "Vorlauf ab 24 Stunden" : "Lead time from 24 hours" },
                { icon: Users, text: de ? "Viele Portionen ab 4 Personen" : "Many portions from 4 people" },
                { icon: Receipt, text: de ? "Netto-Rechnungen für Firmenkunden" : "Net invoices for business customers" },
              ].map((item) => (
                <div key={item.text} className="flex items-center justify-center gap-3 text-sm font-medium">
                  <item.icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                  {item.text}
                </div>
              ))}
            </div>
          </section>

          {/* Einleitung und Formate */}
          <section className="container mx-auto px-4 py-24 md:py-32">
            <div className="mx-auto mb-16 max-w-3xl text-center text-lg text-muted-foreground">
              {de ? (
                <p>
                  Ein gutes Mittagessen stärkt das Team und macht den Arbeitstag produktiver. Mit
                  unserem <strong>Büro Catering in München</strong> bringen wir frische italienische
                  Küche direkt an Ihren Schreibtisch – unkompliziert, pünktlich und immer
                  servierbereit. Ob täglicher Business Lunch, wöchentlicher Team-Lunch oder Catering
                  für wichtige Meetings – STORIA ist Ihr zuverlässiger Partner.
                </p>
              ) : (
                <p>
                  A good lunch strengthens the team and makes the working day more productive. With
                  our <strong>office catering in Munich</strong>, we bring fresh Italian cuisine
                  directly to your desk – uncomplicated, on time and always ready to serve.
                </p>
              )}
            </div>

            <div className="mx-auto max-w-6xl">
              <p className={`${labelClass} mb-3 text-center`}>{de ? "Formate" : "Formats"}</p>
              <h2 className={`${sectionH2Class} mb-10 text-center`}>
                {de ? "Unsere Büro-Catering-Formate" : "Our Office Catering Formats"}
              </h2>
              <div className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-4">
                {[
                  {
                    key: "team",
                    image: FORMAT_IMAGES.teamLunch,
                    alt: de ? "Frischer Salat mit Roter Bete und Avocado auf einer Platte" : "Fresh salad with beetroot and avocado on a platter",
                    title: de ? "Team-Lunch" : "Team Lunch",
                    body: de ? (
                      <>
                        <LocalizedLink to="catering.platters" className={linkClass}>Sharing-Platten</LocalizedLink>{" "}
                        mit Antipasti, Bruschette und Salaten
                      </>
                    ) : (
                      <>
                        <LocalizedLink to="catering.platters" className={linkClass}>Sharing platters</LocalizedLink>{" "}
                        with antipasti, bruschetta and salads
                      </>
                    ),
                  },
                  {
                    key: "meeting",
                    image: FORMAT_IMAGES.meeting,
                    alt: de ? "Gegrilltes Gemüse als Fingerfood im Glas" : "Grilled vegetables as finger food in glasses",
                    title: de ? "Meeting-Catering" : "Meeting Catering",
                    body: de ? (
                      <>
                        <LocalizedLink to="catering.fingerfood" className={linkClass}>Fingerfood und Häppchen</LocalizedLink>{" "}
                        für Besprechungen, Workshops und Konferenzen
                      </>
                    ) : (
                      <>
                        <LocalizedLink to="catering.fingerfood" className={linkClass}>Finger food and canapés</LocalizedLink>{" "}
                        for meetings, workshops and conferences
                      </>
                    ),
                  },
                  {
                    key: "pizza",
                    image: FORMAT_IMAGES.pizza,
                    alt: de ? "Neapolitanische Pizza Margherita im Steinofen" : "Neapolitan pizza Margherita in the stone oven",
                    title: (
                      <LocalizedLink to="seo.pizzaCatering" className={linkClass}>
                        {de ? "Pizza-Lunch" : "Pizza Lunch"}
                      </LocalizedLink>
                    ),
                    body: de
                      ? "Neapolitanische Steinofen-Pizza als beliebter Team-Klassiker"
                      : "Neapolitan stone-oven pizza as the popular team classic",
                  },
                  {
                    key: "warm",
                    image: FORMAT_IMAGES.warm,
                    alt: de ? "Warmes Kalbsgericht in der Auflaufform" : "Warm veal dish in a baking dish",
                    title: de ? "Warme Mahlzeiten" : "Hot Meals",
                    body: de ? (
                      <>
                        <LocalizedLink to="catering.casseroles" className={linkClass}>Pasta, Aufläufe und warme Gerichte</LocalizedLink>{" "}
                        für ein sättigendes Mittagessen
                      </>
                    ) : (
                      <>
                        <LocalizedLink to="catering.casseroles" className={linkClass}>Pasta, casseroles and hot dishes</LocalizedLink>{" "}
                        for a filling lunch
                      </>
                    ),
                  },
                ].map((tile) => (
                  <article key={tile.key} className="flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card/90 shadow-sm">
                    <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                      <OfficeImage
                        image={tile.image}
                        alt={`${tile.alt} ${kiAltSuffix(lang)}`}
                        sizes="(min-width: 1024px) 22vw, 46vw"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="p-4 text-muted-foreground">
                      <h3 className="mb-1 font-serif text-lg font-medium text-foreground md:text-xl">{tile.title}</h3>
                      <p className="text-sm md:text-base">{tile.body}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Kleingruppen: 10 / 20 / 50 Personen */}
          <section id="gruppengroessen" className="scroll-mt-24 bg-primary/5 py-24 md:py-32">
            <div className="container mx-auto px-4">
              <div className="mx-auto mb-12 max-w-3xl text-center">
                <p className={`${labelClass} mb-3`}>{de ? "Mengen und Kosten" : "Quantities and costs"}</p>
                <h2 className={`${sectionH2Class} mb-4`}>
                  {de
                    ? "Büro-Catering für 10, 20 oder 50 Personen: Mengen und Kosten"
                    : "Office catering for 10, 20 or 50 people: quantities and costs"}
                </h2>
                <p className="text-lg text-muted-foreground">
                  {de
                    ? "Was das Büro-Catering kostet, hängt von Gruppengröße und Auswahl ab. Die Beispiele zeigen echte Produkte aus dem Shop mit ihren aktuellen Preisen."
                    : "What office catering costs depends on group size and selection. The examples show real products from the shop with their current prices."}
                </p>
              </div>

              <nav aria-label={de ? "Gruppengrößen" : "Group sizes"} className="mb-16 flex flex-wrap justify-center gap-2">
                {groups.map((group) => (
                  <a
                    key={group.id}
                    href={`#${group.id}`}
                    className="inline-flex min-h-11 items-center rounded-full border border-primary/30 bg-card/80 px-5 text-sm font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground motion-reduce:transition-none"
                  >
                    {GROUP_COPY[lang][group.id].title}
                  </a>
                ))}
              </nav>

              <div className="mx-auto max-w-6xl space-y-20">
                {groups.map((group) => {
                  const copy = GROUP_COPY[lang][group.id];
                  return (
                    <div key={group.id} id={group.id} className="scroll-mt-24">
                      <div className="mb-6 max-w-3xl">
                        <p className={`${labelClass} mb-2`}>{de ? "Gruppengröße" : "Group size"}</p>
                        <h3 className="mb-2 font-serif text-2xl font-medium md:text-3xl">{copy.title}</h3>
                        <p className="text-muted-foreground">{copy.text}</p>
                        {group.combo && (
                          <p className="mt-3 inline-block rounded-2xl border border-primary/20 bg-primary/5 px-4 py-2 text-sm">
                            <span className="font-medium">{de ? "Beispiel: " : "Example: "}</span>
                            {group.combo.names.join(" + ")}
                            {de ? ", zusammen " : ", together "}
                            <strong className="text-primary">{formatEuro(group.combo.total, lang)}</strong>
                          </p>
                        )}
                      </div>

                      {group.id === "gruppe-50" ? (
                        <div className="grid overflow-hidden rounded-2xl border border-border/60 bg-card/90 shadow-sm md:grid-cols-2">
                          <div className="relative min-h-56 bg-muted">
                            <OfficeImage
                              image={IMAGES.weinservice}
                              alt={`${de ? "Service schenkt Wein an einem Restauranttisch ein" : "Waiter pouring wine at a restaurant table"} ${kiAltSuffix(lang)}`}
                              sizes="(min-width: 768px) 560px, 100vw"
                              className="absolute inset-0 h-full w-full object-cover"
                            />
                          </div>
                          <div className="flex flex-col justify-center gap-4 p-6 md:p-10">
                            <p className="font-serif text-xl font-medium md:text-2xl">
                              {de
                                ? `Buffets ${buffetFrom} bis ${buffetTo} pro Person, Gesamtpreis im Angebot`
                                : `Buffets ${buffetFrom} to ${buffetTo} per person, total price in the quote`}
                            </p>
                            <div className="flex flex-col gap-3 sm:flex-row">
                              <LocalizedLink
                                to="contact"
                                className="inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-8 text-base font-medium text-primary-foreground shadow-md transition-colors hover:bg-primary/90 motion-reduce:transition-none"
                              >
                                {de ? "Angebot anfragen" : "Request a quote"}
                              </LocalizedLink>
                              <a
                                href="#buffets"
                                className="inline-flex min-h-12 items-center justify-center rounded-lg border border-primary/30 px-6 text-base font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground motion-reduce:transition-none"
                              >
                                {de ? "Buffets ansehen" : "View buffets"}
                              </a>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3 md:gap-5 lg:grid-cols-4">
                          {group.products.map((product) => (
                            <ProductCard key={product.id} product={product} language={lang} />
                          ))}
                          {group.id === "gruppe-20" && (
                            <a
                              href="#buffets"
                              className="group relative flex min-h-64 flex-col justify-end overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm"
                            >
                              <OfficeImage
                                image={IMAGES.flyingBuffet}
                                alt={`${de ? "Angerichtete Teller und Weingläser bei einem STORIA-Catering" : "Plated dishes and wine glasses at a STORIA catering"} ${kiAltSuffix(lang)}`}
                                sizes="(min-width: 1024px) 22vw, 100vw"
                                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none motion-reduce:transition-none"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                              <div className="relative z-10 p-4 text-white">
                                <p className="font-mono text-[10px] uppercase tracking-wider text-white/80">
                                  {de ? "Unsere Buffets" : "Our buffets"}
                                </p>
                                <p className="font-serif text-lg font-medium md:text-xl">
                                  {de ? "ab " : "from "}
                                  {formatEuro(OFFICE_BUFFETS[0].pricePerPerson, lang)}
                                  {de ? " pro Person" : " per person"}
                                </p>
                                <span className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium underline underline-offset-2">
                                  {de ? "Buffets ansehen" : "View buffets"}
                                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                                </span>
                              </div>
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mx-auto mt-20 grid max-w-6xl gap-4 md:grid-cols-3">
                {(de
                  ? [
                      { icon: ShoppingBag, title: "Mindestbestellwert bei Lieferung", text: "Je einfache Strecke bis 1 km 50 €, bis 8 km 150 €, darüber 200 €. Liegt der Warenwert darunter, berechnen wir die Differenz als Mindermengenzuschlag. Bei Selbstabholung gibt es keinen Mindestbestellwert." },
                      { icon: Clock, title: "Vorlauf", text: "Mindestens 24 Stunden; Lieferungen am Wochenende bis Donnerstag, 23:59 Uhr, bestellen." },
                      { icon: Receipt, title: "Rechnung", text: "Alle Preise inkl. MwSt., für Firmenkunden stellen wir Netto-Rechnungen aus. Lieferkosten sehen Sie im Warenkorb vor der Bestellung." },
                    ]
                  : [
                      { icon: ShoppingBag, title: "Minimum order value for delivery", text: "Per one-way trip €50 up to 1 km, €150 up to 8 km, €200 beyond. If the value of your goods is below it, we charge the difference as a small-order surcharge. There is no minimum order value for self-pickup." },
                      { icon: Clock, title: "Lead time", text: "At least 24 hours; weekend deliveries must be ordered by Thursday, 11:59 pm." },
                      { icon: Receipt, title: "Invoice", text: "All prices include VAT; we issue net invoices for business customers. You see delivery costs in the cart before you order." },
                    ]
                ).map((info) => (
                  <div key={info.title} className="rounded-2xl border border-border/60 bg-card/90 p-6">
                    <info.icon className="mb-3 h-6 w-6 text-primary" aria-hidden="true" />
                    <h3 className="mb-2 font-serif text-lg font-medium">{info.title}</h3>
                    <p className="text-sm text-muted-foreground">{info.text}</p>
                  </div>
                ))}
              </div>

              <p className="mx-auto mt-8 max-w-6xl text-center text-muted-foreground">
                {de ? (
                  <>
                    Zur Auswahl:{" "}
                    <LocalizedLink to="catering.fingerfood" className={linkClass}>Fingerfood-Buffet</LocalizedLink>,{" "}
                    <LocalizedLink to="catering.platters" className={linkClass}>Platten zum Teilen</LocalizedLink>{" "}
                    und alle Preise in der{" "}
                    <LocalizedLink to="seo.cateringPreise" className={linkClass}>Preisübersicht für Catering in München</LocalizedLink>.
                  </>
                ) : (
                  <>
                    To choose from:{" "}
                    <LocalizedLink to="catering.fingerfood" className={linkClass}>finger food buffet</LocalizedLink>,{" "}
                    <LocalizedLink to="catering.platters" className={linkClass}>sharing platters</LocalizedLink>{" "}
                    and all prices in the{" "}
                    <LocalizedLink to="seo.cateringPreise" className={linkClass}>catering price overview for Munich</LocalizedLink>.
                  </>
                )}
              </p>
            </div>
          </section>

          {/* Buffets und Event-Pakete für größere Teams */}
          <section id="buffets" className="container mx-auto scroll-mt-24 px-4 py-24 md:py-32">
            <div className="mx-auto mb-12 max-w-3xl text-center">
              <p className={`${labelClass} mb-3`}>{de ? "Für größere Teams" : "For larger teams"}</p>
              <h2 className={`${sectionH2Class} mb-4`}>
                {de ? "Buffets und Pakete für größere Teams" : "Buffets and packages for larger teams"}
              </h2>
              <p className="text-lg text-muted-foreground">
                {de
                  ? "Ab etwa 20 Personen lohnt sich eines unserer drei Buffets. Preise pro Person inkl. MwSt., ohne Lieferung; das Angebot erstellen wir auf Anfrage."
                  : "From about 20 people, one of our three buffets is a good fit. Prices per person incl. VAT, excl. delivery; we prepare the quote on request."}
              </p>
            </div>

            <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-3">
              {OFFICE_BUFFETS.map((buffet) => (
                <article key={buffet.id} className="flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card/90 shadow-sm">
                  <ImageCard
                    image={buffet.image}
                    alt={`${buffet.alt[lang]} ${kiAltSuffix(lang)}`}
                    sizes="(min-width: 768px) 360px, 100vw"
                    className="aspect-[16/10] bg-muted"
                    badge={`${formatEuro(buffet.pricePerPerson, lang)} ${de ? "pro Person" : "per person"}`}
                  />
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="mb-1 font-serif text-xl font-medium">{buffet.name[lang]}</h3>
                    <p className="font-mono text-xs uppercase tracking-wider text-primary/80">
                      {buffet.items} {de ? "Positionen" : "items"}
                    </p>
                    <p className="mt-3 text-sm text-muted-foreground">
                      {de ? `Beispiel für ${BUFFET_GUESTS_EXAMPLE} Personen: ` : `Example for ${BUFFET_GUESTS_EXAMPLE} people: `}
                      <strong className="text-foreground">{formatEuro(buffet.pricePerPerson * BUFFET_GUESTS_EXAMPLE, lang)}</strong>
                      {de ? " (Gesamtpreis, inkl. MwSt., ohne Lieferung)" : " (total, incl. VAT, excl. delivery)"}
                    </p>
                    <div className="mt-auto pt-4">
                      <LocalizedLink
                        to="contact"
                        className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 motion-reduce:transition-none"
                      >
                        {de ? "Angebot anfragen" : "Request a quote"}
                      </LocalizedLink>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {eventPackages.length > 0 && (
              <div className="mx-auto mt-24 max-w-6xl">
                <div className="mx-auto mb-10 max-w-3xl text-center">
                  <p className={`${labelClass} mb-3`}>{de ? "Im Restaurant" : "At the restaurant"}</p>
                  <h3 className="mb-3 font-serif text-2xl font-medium md:text-3xl">
                    {de ? "Lieber gemeinsam im STORIA feiern?" : "Prefer to celebrate together at STORIA?"}
                  </h3>
                  <p className="text-muted-foreground">
                    {de
                      ? "Unsere Event-Pakete für Teams im Ristorante STORIA in der Maxvorstadt, Preis pro Person."
                      : "Our event packages for teams at Ristorante STORIA in Maxvorstadt, price per person."}
                  </p>
                </div>
                <div className="grid gap-6 md:grid-cols-3">
                  {eventPackages.map((pkg) => (
                    <article key={pkg.id} className="flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card/90 shadow-sm">
                      <ImageCard
                        image={pkg.image}
                        alt={`${pkg.alt} ${kiAltSuffix(lang)}`}
                        sizes="(min-width: 768px) 360px, 100vw"
                        className="aspect-[16/10] bg-muted"
                        badge={`${formatEuro(pkg.pricePerPerson, lang)} ${de ? "pro Person" : "per person"}`}
                      />
                      <div className="flex flex-1 flex-col p-5">
                        <h4 className="mb-1 font-serif text-xl font-medium">{pkg.name}</h4>
                        {pkg.minGuests !== null && pkg.maxGuests !== null && (
                          <p className="font-mono text-xs uppercase tracking-wider text-primary/80">
                            {de ? `${pkg.minGuests} bis ${pkg.maxGuests} Gäste` : `${pkg.minGuests} to ${pkg.maxGuests} guests`}
                          </p>
                        )}
                        <p className="mt-3 text-sm text-muted-foreground">{pkg.summary}</p>
                        <ul className="mt-3 space-y-1.5 text-sm">
                          {pkg.highlights.map((highlight) => (
                            <li key={highlight} className="flex gap-2">
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                              <span>{highlight}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="mt-auto pt-4">
                          <LocalizedLink
                            to="events#contact"
                            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-primary/30 px-6 text-sm font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground motion-reduce:transition-none"
                          >
                            {de ? "Event anfragen" : "Request this event"}
                          </LocalizedLink>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Messen, Unternehmen, Anlässe, Bestellen */}
          <section className="bg-primary/5 py-24 md:py-32">
            <div className="container mx-auto px-4">
              <div className="mx-auto grid max-w-6xl gap-6 text-base md:grid-cols-2">
                <div className="rounded-2xl border border-border/60 bg-card/90 p-6 md:p-8">
                  <Presentation className="mb-4 h-8 w-8 text-primary" aria-hidden="true" />
                  <h2 className="mb-3 font-serif text-2xl font-medium">
                    {de ? "Auch für Messen & Seminare" : "Also for Trade Fairs & Seminars"}
                  </h2>
                  <p className="text-base text-muted-foreground">
                    {de ? (
                      <>
                        Neben dem klassischen Büro-Catering liefern wir auch direkt zu <strong>Messen und Seminaren</strong>:
                        Zur <strong>Messe München/Riem</strong>, zum ICM, zum MOC oder zu Seminarräumen in ganz München.
                        Kontaktieren Sie uns für spezielle <strong>Messe-Catering-Pakete</strong> und Seminar-Verpflegung.
                      </>
                    ) : (
                      <>
                        Besides classic office catering, we also deliver directly to <strong>trade fairs and seminars</strong>:
                        to <strong>Messe München/Riem</strong>, ICM, MOC or seminar rooms throughout Munich.
                        Contact us for special <strong>trade fair catering packages</strong>.
                      </>
                    )}
                  </p>
                </div>

                <div className="rounded-2xl border border-border/60 bg-card/90 p-6 md:p-8">
                  <Building2 className="mb-4 h-8 w-8 text-primary" aria-hidden="true" />
                  <h2 className="mb-3 font-serif text-2xl font-medium">
                    {de ? "Beliebt bei Münchner Unternehmen" : "Popular with Munich Businesses"}
                  </h2>
                  <p className="text-muted-foreground">
                    {de
                      ? "Zahlreiche Unternehmen in der Münchner Innenstadt, Maxvorstadt, Schwabing und darüber hinaus vertrauen auf unser Büro-Catering. Ob Start-up, Agentur oder Konzern – wir passen unser Angebot an Ihre Bedürfnisse an."
                      : "Numerous companies in Munich's city centre, Maxvorstadt, Schwabing and beyond trust our office catering. Whether start-up, agency or corporation – we adapt our offering to your needs."}
                  </p>
                </div>

                <div className="rounded-2xl border border-border/60 bg-card/90 p-6 md:p-8">
                  <PartyPopper className="mb-4 h-8 w-8 text-primary" aria-hidden="true" />
                  <h2 className="mb-3 font-serif text-2xl font-medium">
                    {de ? "Auch für besondere Büro-Anlässe" : "Also for Special Office Occasions"}
                  </h2>
                  <p className="text-muted-foreground">
                    {de ? (
                      <>
                        Neben dem regulären Business Lunch bieten wir auch Catering für besondere
                        Büro-Events: Onboarding-Lunch für neue Mitarbeiter,{" "}
                        <LocalizedLink to="seo.firmenfeier" className={linkClass}>Firmenjubiläen</LocalizedLink>
                        , Projektabschlüsse oder{" "}
                        <LocalizedLink to="seo.weihnachtsfeier" className={linkClass}>die Weihnachtsfeier im Büro</LocalizedLink>
                        . Mit{" "}
                        <LocalizedLink to="catering.desserts" className={linkClass}>hausgemachtem Tiramisù</LocalizedLink>{" "}
                        als Nachtisch wird jedes Büro-Essen zum Highlight.
                      </>
                    ) : (
                      <>
                        Besides regular business lunch, we also offer catering for special office events:
                        onboarding lunch,{" "}
                        <LocalizedLink to="seo.firmenfeier" className={linkClass}>company anniversaries</LocalizedLink>
                        , project completions or{" "}
                        <LocalizedLink to="seo.weihnachtsfeier" className={linkClass}>the Christmas party at the office</LocalizedLink>
                        . With{" "}
                        <LocalizedLink to="catering.desserts" className={linkClass}>homemade tiramisù</LocalizedLink>{" "}
                        for dessert, every office meal becomes a highlight.
                      </>
                    )}
                  </p>
                </div>

                <div className="rounded-2xl border border-primary/20 bg-primary/5 p-6 md:p-8">
                  <ShoppingBag className="mb-4 h-8 w-8 text-primary" aria-hidden="true" />
                  <h2 className="mb-3 font-serif text-2xl font-medium">
                    {de ? "Jetzt Büro-Catering bestellen" : "Order Office Catering Now"}
                  </h2>
                  <p className="text-muted-foreground">
                    {de ? (
                      <>
                        Bestellen Sie{" "}
                        <LocalizedLink to="catering.platters" className={linkClass}>bequem online</LocalizedLink>{" "}
                        oder{" "}
                        <LocalizedLink to="contact" className={linkClass}>kontaktieren Sie uns</LocalizedLink>{" "}
                        telefonisch. Wir beraten Sie gerne und erstellen Ihnen ein individuelles Angebot
                        für regelmäßiges oder einmaliges Büro-Catering. Netto-Rechnungen für Geschäftskunden
                        sind selbstverständlich möglich.
                      </>
                    ) : (
                      <>
                        Order{" "}
                        <LocalizedLink to="catering.platters" className={linkClass}>conveniently online</LocalizedLink>{" "}
                        or{" "}
                        <LocalizedLink to="contact" className={linkClass}>contact us</LocalizedLink>{" "}
                        by phone. Net invoices for business customers are available as standard.
                      </>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* USP Grid */}
          <section className="py-24 md:py-32">
            <div className="container mx-auto px-4">
              <h2 className={`${sectionH2Class} mb-12 text-center`}>
                {de ? "Warum Büro-Catering von STORIA?" : "Why Office Catering from STORIA?"}
              </h2>
              <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {usps.map((usp) => (
                  <div key={usp.title} className="rounded-2xl border border-border/60 bg-card/80 p-6 text-center">
                    <usp.icon className="mx-auto mb-4 h-8 w-8 text-primary" aria-hidden="true" />
                    <h3 className="mb-2 text-lg font-medium">{usp.title}</h3>
                    <p className="text-sm text-muted-foreground">{usp.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Perfekt für... */}
          <section className="bg-primary/5 py-24 md:py-32">
            <div className="container mx-auto px-4">
              <h2 className={`${sectionH2Class} mb-12 text-center`}>
                {de ? "Perfekt für Ihren Büro-Anlass" : "Perfect for Your Office Occasion"}
              </h2>
              <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {occasions.map((item) => (
                  <LocalizedLink
                    key={item.title}
                    to={item.to}
                    className="group block min-h-11 rounded-2xl border border-border/60 bg-card/90 p-6 transition-all hover:shadow-lg motion-reduce:transition-none"
                  >
                    <h3 className="mb-2 text-lg font-medium transition-colors group-hover:text-primary">{item.title}</h3>
                    <p className="text-sm text-muted-foreground">{item.desc}</p>
                  </LocalizedLink>
                ))}
              </div>
            </div>
          </section>

          {/* FAQ Section */}
          <section className="py-24 md:py-32">
            <div className="container mx-auto max-w-4xl px-4">
              <h2 className={`${sectionH2Class} mb-10 text-center`}>{t.seo.bueroCatering.faqTitle}</h2>
              <div className="space-y-4">
                {faqItems.map((faq) => (
                  <div key={faq.question} className="rounded-2xl border border-border/60 bg-card/80 p-6">
                    <h3 className="mb-2 text-lg font-medium">{faq.question}</h3>
                    <p className="leading-relaxed text-muted-foreground">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Ristorante Link */}
          <section className="container mx-auto px-4 pb-24 md:pb-32">
            <div className="mx-auto max-w-4xl rounded-2xl border bg-muted/50 p-8 text-center">
              <h2 className="mb-3 text-xl font-semibold">
                {de ? "Lieber Mittagessen direkt im Restaurant?" : "Prefer lunch directly at the restaurant?"}
              </h2>
              <p className="mb-4 text-muted-foreground">
                {de
                  ? "Das Ristorante STORIA in München Maxvorstadt serviert täglich ein Mittagsmenü – frisch gekocht, mit wechselnden Pasta- und Pizzaspecials."
                  : "Ristorante STORIA in Munich Maxvorstadt serves a daily lunch menu – freshly cooked, with changing pasta and pizza specials."}
              </p>
              <a
                href="https://www.ristorantestoria.de/lunch-muenchen-maxvorstadt/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline"
              >
                {de ? "→ Mittagsmenü im STORIA entdecken" : "→ Discover the lunch menu at STORIA"}
              </a>
            </div>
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
