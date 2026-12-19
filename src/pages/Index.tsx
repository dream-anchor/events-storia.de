import Header from "@/components/Header";
import Navigation from "@/components/Navigation";
import Hero from "@/components/Hero";
import CateringGrid from "@/components/CateringGrid";
import GiftBasketBanner from "@/components/GiftBasketBanner";
import VoucherBanner from "@/components/VoucherBanner";
import lieferungMuenchen from "@/assets/catering-lieferservice-muenchen-storia.webp";
import CateringCTA from "@/components/CateringCTA";
import Footer from "@/components/Footer";
import InternalLinks from "@/components/InternalLinks";
import SEO from "@/components/SEO";
import StructuredData from "@/components/StructuredData";
import ConsentElfsightReviews from "@/components/ConsentElfsightReviews";
import { LocalizedLink } from "@/components/LocalizedLink";
import { useLanguage } from "@/contexts/LanguageContext";
import { PHONE_DISPLAY } from "@/config/contact";

const Index = () => {
  const { t, language } = useLanguage();

  const faqItems =
    language === "de"
      ? [
          {
            question: "Was bietet STORIA Catering an?",
            answer:
              "STORIA Catering bietet authentische italienische Küche für Events, Büro und Zuhause: Fingerfood, Platten, warme Gerichte, Pizza Napoletana, Antipasti, Desserts und individuelles Business Catering.",
          },
          {
            question: "Wie kann ich ein Catering-Angebot anfragen?",
            answer:
              `Sie können ganz einfach über unser Kontaktformular oder telefonisch unter ${PHONE_DISPLAY} ein unverbindliches Angebot anfragen. Wir beraten Sie gerne zu Ihrem Event.`,
          },
          {
            question: "Wohin liefert STORIA Catering?",
            answer:
              "Wir liefern in ganz München und Umgebung. Kontaktieren Sie uns für Lieferungen außerhalb Münchens.",
          },
          {
            question: "Für wie viele Personen kann ich Catering bestellen?",
            answer:
              "Unser Catering ist flexibel – von kleinen Team-Lunches (viele Fingerfood-Portionen sind ab 4 Personen bestellbar) bis hin zu großen Events mit mehreren hundert Gästen.",
          },
          {
            question: "Bietet STORIA auch Business Lunch und Office Catering an?",
            answer:
              "Ja, wir bieten spezielles Business Catering für Meetings, Workshops und Team-Events. Frische italienische Küche direkt ins Büro geliefert.",
          },
        ]
      : [
          {
            question: "What does STORIA Catering offer?",
            answer:
              "STORIA Catering offers authentic Italian cuisine for events, office and home: finger food, platters, hot dishes, Pizza Napoletana, antipasti, desserts and custom business catering.",
          },
          {
            question: "How can I request a catering quote?",
            answer:
              `You can easily request a non-binding quote via our contact form or by calling ${PHONE_DISPLAY}. We are happy to advise you on your event.`,
          },
          {
            question: "Where does STORIA Catering deliver?",
            answer: "We deliver throughout Munich and surrounding areas. Contact us for deliveries outside Munich.",
          },
          {
            question: "For how many people can I order catering?",
            answer:
              "Our catering is flexible – from small team lunches (many finger food portions can be ordered from 4 people) to large events with several hundred guests.",
          },
          {
            question: "Does STORIA also offer business lunch and office catering?",
            answer:
              "Yes, we offer special business catering for meetings, workshops and team events. Fresh Italian cuisine delivered directly to your office.",
          },
        ];

  return (
    <>
      <SEO
        title={t.seo.home.title}
        description={t.seo.home.description}
      />
      <StructuredData type="localbusiness" />
      <StructuredData type="faq" faqItems={faqItems} />
      <Header />
      <Navigation />
      <div className="min-h-screen bg-background flex flex-col">
        <main className="flex-1">
          <Hero />
          <CateringGrid />
          <GiftBasketBanner />
          <VoucherBanner />

          {/* SEO Content Section — Glassmorphism Welcome Card */}
          <section className="py-12 md:py-20">
            <div className="container mx-auto px-4">
              <div className="max-w-[800px] mx-auto bg-white/70 dark:bg-white/10 backdrop-blur-[15px] rounded-3xl p-8 md:p-12 shadow-[0_20px_40px_rgba(0,0,0,0.05)] border border-white/40 text-center">
                <h2 className="font-serif text-2xl md:text-[2.5rem] md:leading-tight tracking-[0.02em] text-foreground mb-6">
                  {language === 'de'
                    ? 'Ihr italienischer Catering-Partner in München'
                    : 'Your Italian Catering Partner in Munich'}
                </h2>
                <div className="text-[#444] dark:text-muted-foreground text-base md:text-lg leading-[1.8] space-y-4">
                  {language === 'de' ? (
                    <>
                      <p>
                        STORIA Catering bringt die authentische Küche unseres Ristorante STORIA
                        aus der Münchner Maxvorstadt direkt zu Ihnen – ob ins Büro, nach Hause
                        oder zu Ihrem Event. Von elegantem{' '}
                        <LocalizedLink to="catering.fingerfood" className="underline hover:text-foreground transition-colors">Fingerfood</LocalizedLink> für
                        Empfänge über{' '}
                        <LocalizedLink to="catering.pizza" className="underline hover:text-foreground transition-colors">neapolitanische Pizza aus dem Steinofen</LocalizedLink> bis
                        hin zu{' '}
                        <LocalizedLink to="catering.casseroles" className="underline hover:text-foreground transition-colors">warmen Aufläufen</LocalizedLink> und{' '}
                        <LocalizedLink to="catering.desserts" className="underline hover:text-foreground transition-colors">hausgemachtem Tiramisù</LocalizedLink> –
                        alles frisch zubereitet und zuverlässig geliefert.
                      </p>
                      <p>
                        Ob{' '}
                        <LocalizedLink to="seo.firmenfeier" className="underline hover:text-foreground transition-colors">Firmenevent</LocalizedLink>,{' '}
                        <LocalizedLink to="seo.weihnachtsfeier" className="underline hover:text-foreground transition-colors">Weihnachtsfeier</LocalizedLink>,
                        Geburtstagsparty oder ein entspanntes
                        Dinner mit Freunden: Wir erstellen Ihnen ein individuelles Angebot,
                        passend zu Personenanzahl, Anlass und Budget. Ob{' '}
                        <LocalizedLink to="seo.pizzaCatering" className="underline hover:text-foreground transition-colors">Pizza Catering</LocalizedLink> oder{' '}
                        <LocalizedLink to="seo.bueroCatering" className="underline hover:text-foreground transition-colors">Büro Catering</LocalizedLink> –
                        seit Jahren vertrauen Münchner Unternehmen und Privatpersonen auf unseren Catering-Service.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        STORIA Catering brings the authentic cuisine of our Ristorante STORIA
                        in Munich's Maxvorstadt directly to you – whether to your office, home
                        or event. From elegant{' '}
                        <LocalizedLink to="catering.fingerfood" className="underline hover:text-foreground transition-colors">finger food</LocalizedLink> for
                        receptions to{' '}
                        <LocalizedLink to="catering.pizza" className="underline hover:text-foreground transition-colors">Neapolitan stone-oven pizza</LocalizedLink> to{' '}
                        <LocalizedLink to="catering.casseroles" className="underline hover:text-foreground transition-colors">hot casseroles</LocalizedLink> and{' '}
                        <LocalizedLink to="catering.desserts" className="underline hover:text-foreground transition-colors">homemade tiramisù</LocalizedLink> –
                        everything freshly prepared and reliably delivered.
                      </p>
                      <p>
                        Whether{' '}
                        <LocalizedLink to="seo.firmenfeier" className="underline hover:text-foreground transition-colors">corporate event</LocalizedLink>,{' '}
                        <LocalizedLink to="seo.weihnachtsfeier" className="underline hover:text-foreground transition-colors">Christmas party</LocalizedLink>,
                        birthday celebration or a relaxed
                        dinner with friends: We create a customised offer tailored to your guest count,
                        occasion and budget. Whether{' '}
                        <LocalizedLink to="seo.pizzaCatering" className="underline hover:text-foreground transition-colors">pizza catering</LocalizedLink> or{' '}
                        <LocalizedLink to="seo.bueroCatering" className="underline hover:text-foreground transition-colors">office catering</LocalizedLink> –
                        for years, Munich businesses and private clients have trusted our catering service.
                      </p>
                    </>
                  )}
                </div>
                <LocalizedLink
                  to="events#contact"
                  className="inline-block mt-8 px-8 py-3 bg-[#8b0000] text-white rounded-full shadow-[0_4px_15px_rgba(139,0,0,0.3)] hover:shadow-[0_8px_25px_rgba(139,0,0,0.4)] hover:-translate-y-0.5 transition-all duration-300 font-medium"
                >
                  {language === 'de' ? 'Unverbindlich anfragen' : 'Request a Quote'}
                </LocalizedLink>
              </div>
            </div>
          </section>

          <CateringCTA />

          {/* Delivery Image Section */}
          <section className="py-8 md:py-12">
            <div className="container mx-auto px-4">
              <figure className="max-w-4xl mx-auto">
                <img
                  src={lieferungMuenchen}
                  alt={
                    language === "de"
                      ? "STORIA Catering Lieferservice München – Lieferwagen und Vespa am Marienplatz"
                      : "STORIA Catering Delivery Service Munich – Delivery truck and Vespa at Marienplatz"
                  }
                  className="w-full rounded-xl shadow-lg"
                  width="1500"
                  height="792"
                  loading="lazy"
                  decoding="async"
                />
                <figcaption className="mt-2 text-sm text-center text-muted-foreground/90 leading-snug">
                  {language === "de"
                    ? "Lieferung mit eigenen und bei Bedarf gemieteten Fahrzeugen. Abbildung dient der symbolischen Darstellung."
                    : "Delivery with own and, if required, rented vehicles. Image is for illustrative purposes."}
                </figcaption>
              </figure>
            </div>
          </section>

          {/* Customer Reviews Section */}
          <section className="py-16 md:py-20 bg-muted/30">
            <div className="container mx-auto px-4">
              <div className="text-center mb-10">
                <h2 className="text-3xl md:text-4xl font-serif font-medium mb-3">
                  {language === "de" ? "Bewertungen für das Ristorante STORIA" : "Reviews for Ristorante STORIA"}
                </h2>
                <p className="text-lg text-muted-foreground max-w-xl mx-auto">
                  {language === "de"
                    ? "Erfahrungen aus unserem Restaurant in München"
                    : "Experiences from our restaurant in Munich"}
                </p>
              </div>
              <ConsentElfsightReviews />
              <p className="text-center text-lg text-muted-foreground mt-8 max-w-2xl mx-auto">
                {language === "de" ? (
                  <>
                    Auf Wunsch liefern wir Ihnen diese Küche auch
                    <br />
                    nach Hause, ins Büro oder zum Event.
                  </>
                ) : (
                  <>
                    On request, we also deliver this cuisine
                    <br />
                    to your home, office or event.
                  </>
                )}
              </p>
            </div>
          </section>

          {/* FAQ — dieselben Fragen/Antworten wie im FAQPage-Schema (StructuredData oben); sichtbar im HTML */}
          <section className="py-12 md:py-16">
            <div className="container mx-auto px-4 max-w-4xl">
              <h2 className="text-2xl md:text-3xl font-serif font-medium mb-8 text-center">
                {language === "de" ? "Häufige Fragen zu STORIA Catering" : "Frequently Asked Questions about STORIA Catering"}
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

          {/* Entdecken Sie mehr — Internal SEO Links Hub */}
          <section className="py-10 md:py-14 border-t border-border/50">
            <div className="container mx-auto px-4 text-center">
              <h2 className="font-display text-sm md:text-base text-muted-foreground/90 tracking-[0.25em] uppercase mb-5">
                {language === 'de' ? 'Entdecken Sie mehr' : 'Discover More'}
              </h2>
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm md:text-base text-muted-foreground">
                <LocalizedLink to="seo.italienischesCatering" className="hover:text-foreground transition-colors">{language === 'de' ? 'Italienisches Catering München' : 'Italian Catering Munich'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="seo.firmenfeier" className="hover:text-foreground transition-colors">{language === 'de' ? 'Firmenfeier Catering' : 'Corporate Event Catering'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="seo.weihnachtsfeier" className="hover:text-foreground transition-colors">{language === 'de' ? 'Weihnachtsfeier Catering' : 'Christmas Party Catering'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="seo.pizzaCatering" className="hover:text-foreground transition-colors">{language === 'de' ? 'Pizza Catering München' : 'Pizza Catering Munich'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="seo.bueroCatering" className="hover:text-foreground transition-colors">{language === 'de' ? 'Büro Catering München' : 'Office Catering Munich'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="catering.fingerfood" className="hover:text-foreground transition-colors">{language === 'de' ? 'Fingerfood Catering' : 'Finger Food Catering'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="catering.platters" className="hover:text-foreground transition-colors">{language === 'de' ? 'Platten & Sharing' : 'Platters & Sharing'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="catering.casseroles" className="hover:text-foreground transition-colors">{language === 'de' ? 'Warme Gerichte' : 'Hot Dishes'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="catering.pizza" className="hover:text-foreground transition-colors">{language === 'de' ? 'Pizza Napoletana' : 'Pizza Napoletana'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="catering.desserts" className="hover:text-foreground transition-colors">{language === 'de' ? 'Desserts' : 'Desserts'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="events" className="hover:text-foreground transition-colors">{language === 'de' ? 'Events im Storia' : 'Events at Storia'}</LocalizedLink>
                <span className="text-muted-foreground/30">·</span>
                <LocalizedLink to="faq" className="hover:text-foreground transition-colors">{language === 'de' ? 'FAQ Catering' : 'Catering FAQ'}</LocalizedLink>
              </div>
            </div>
          </section>
        </main>
        <InternalLinks />
        <Footer />
      </div>
    </>
  );
};

export default Index;
