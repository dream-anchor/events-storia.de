import Header from "@/components/Header";
import Footer from "@/components/Footer";
import InternalLinks from "@/components/InternalLinks";
import FloatingActions from "@/components/FloatingActions";
import SEO from "@/components/SEO";
import StructuredData from "@/components/StructuredData";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { LocalizedLink } from "@/components/LocalizedLink";
import { useLanguage } from "@/contexts/LanguageContext";

interface FAQQuestion {
  question: string;
  answer: string;
}

interface FAQCategory {
  title: string;
  questions: FAQQuestion[];
}

const faqCategoriesDe: FAQCategory[] = [
  {
    title: "Allgemeines zum Catering",
    questions: [
      {
        question: "Was ist STORIA Catering?",
        answer: "STORIA Catering ist der Catering-Service des Ristorante STORIA in der Karlstrasse 47a, 80333 München. Wir bieten authentische italienische Küche für Ihre Veranstaltungen – von hausgemachten Antipasti und Fingerfood-Buffets bis hin zu kompletten Menüs für Firmenfeiern, Hochzeiten und private Events."
      },
      {
        question: "Wer steht hinter STORIA Catering?",
        answer: "Hinter STORIA Catering steht die Speranza GmbH mit Geschäftsführerin Agnese Lettieri. Unser erfahrenes Küchenteam bereitet alle Gerichte frisch und mit hochwertigen Zutaten zu – dieselbe Qualität, die Gäste aus unserem Restaurant kennen."
      },
      {
        question: "Seit wann gibt es STORIA Catering?",
        answer: "Das Ristorante STORIA ist seit vielen Jahren eine feste Größe in der Münchner Gastronomieszene. Der Catering-Service ist eine natürliche Erweiterung unseres Angebots, um die Qualität unserer Küche auch außerhalb des Restaurants erlebbar zu machen."
      },
      {
        question: "Was unterscheidet STORIA Catering von anderen Anbietern?",
        answer: "Bei uns bekommen Sie echte italienische Küche – keine Massenware, sondern frisch zubereitete Gerichte nach traditionellen Rezepten. Wir legen Wert auf hochwertige Zutaten, authentische Aromen und eine persönliche Beratung für jede Veranstaltung."
      }
    ]
  },
  {
    title: "Angebot & Speisen",
    questions: [
      {
        question: "Welche Catering-Kategorien bietet STORIA an?",
        answer: "Wir bieten fünf Hauptkategorien: Fingerfood-Buffet mit kleinen Häppchen und Antipasti, Buffet-Platten mit Aufschnitt, Käse und mediterranen Spezialitäten, Auflauf & Ofengerichte für warme Buffets, original neapolitanische Pizze und hausgemachte Desserts wie Tiramisu oder Panna Cotta."
      },
      {
        question: "Gibt es vegetarische oder vegane Optionen?",
        answer: "Ja, wir bieten eine große Auswahl an vegetarischen Gerichten wie Caprese, Bruschetta, Gemüse-Antipasti, vegetarische Pizzen und Desserts. Vegane Optionen sind auf Anfrage ebenfalls möglich – sprechen Sie uns bei der Bestellung einfach an."
      },
      {
        question: "Kann ich individuelle Menüs zusammenstellen?",
        answer: "Selbstverständlich! Für größere Events erstellen wir gerne ein individuelles Angebot nach Ihren Wünschen. Nutzen Sie unser Kontaktformular oder rufen Sie uns an – wir beraten Sie persönlich."
      },
      {
        question: "Wie groß sind die Portionen? Wieviel muss ich pro Person bestellen?",
        answer: "Unsere Portionsgrößen sind auf Erfahrungswerten basiert: Fingerfood rechnen wir mit 8-10 Stück pro Person, Buffet-Platten mit ca. 150-200g pro Person. Bei der Bestellung geben wir Empfehlungen basierend auf Ihrer Gästezahl und Veranstaltungsart."
      },
      {
        question: "Woher kommen die Zutaten?",
        answer: "Wir beziehen unsere Zutaten von ausgewählten Lieferanten – viele Produkte kommen direkt aus Italien: Mozzarella di Bufala, San Marzano Tomaten, original italienische Salumi und Käsesorten. Frische Zutaten wie Gemüse und Kräuter beziehen wir regional."
      },
      {
        question: "Sind Allergene und Zusatzstoffe ausgewiesen?",
        answer: "Ja, alle Allergene und Zusatzstoffe sind in unserer Speisekarte und auf der Website gekennzeichnet. Bei speziellen Unverträglichkeiten oder Allergien kontaktieren Sie uns bitte vorab, damit wir Sie individuell beraten können."
      },
      {
        question: "Bieten Sie auch glutenfreie Gerichte an?",
        answer: "Einige unserer Gerichte sind von Natur aus glutenfrei (z.B. bestimmte Antipasti, Salate). Bitte teilen Sie uns Ihre Anforderungen bei der Bestellung mit, damit wir passende Optionen für Sie auswählen können."
      },
      {
        question: "Wie werden die Speisen geliefert – warm oder kalt?",
        answer: "Die meisten Catering-Gerichte werden kühlfrisch geliefert und können vor Ort erwärmt werden (Anleitungen liegen bei). Warme Lieferung ist für bestimmte Gerichte und größere Events auf Anfrage möglich."
      },
      {
        question: "Wie lange sind die Speisen haltbar?",
        answer: "Unsere frischen Speisen sollten am Liefertag oder spätestens am Folgetag verzehrt werden. Genaue Haltbarkeitshinweise finden Sie auf der Verpackung. Kühl lagern bis zum Servieren."
      }
    ]
  },
  {
    title: "Preise & Mindestbestellungen",
    questions: [
      {
        question: "In welcher Preisspanne liegt das Catering?",
        answer: "Unsere Preise variieren je nach Kategorie: Fingerfood ab 4,50 € je Portion, Platten für 6–8 Personen ab 35 €, Ofengerichte für 6–8 Personen ab 72 €, Pizza ab 9,90 €, Desserts ab 5,50 € je Portion. Unsere Buffets kosten 65 bis 110 € pro Person. Für größere Events erstellen wir individuelle Angebote."
      },
      {
        question: "Gibt es einen Mindestbestellwert?",
        answer: "Ja. Der Mindestbestellwert für Lieferungen hängt von der Entfernung ab (je einfache Strecke bis 1 km 50 €, bis 8 km 150 €, darüber 200 €) und wird Ihnen im Warenkorb angezeigt. Liegt der Warenwert darunter, können Sie trotzdem bestellen – wir berechnen dann die Differenz als Mindermengenzuschlag, der ebenfalls vorher angezeigt wird. Bei Selbstabholung gibt es keinen Mindestbestellwert und keine Lieferkosten."
      },
      {
        question: "Sind die Preise inkl. oder exkl. MwSt.?",
        answer: "Alle angegebenen Preise auf unserer Website verstehen sich inklusive der gesetzlichen Mehrwertsteuer (7% für Speisen zur Abholung/Lieferung)."
      },
      {
        question: "Gibt es Rabatte für größere Bestellungen?",
        answer: "Für Großbestellungen und regelmäßige Firmenbestellungen bieten wir gerne individuelle Konditionen. Kontaktieren Sie uns für ein maßgeschneidertes Angebot."
      },
      {
        question: "Was kostet die Lieferung?",
        answer: "Die Lieferkosten hängen von der Entfernung ab und werden Ihnen vor der Bestellung im Warenkorb in Euro inklusive Umsatzsteuer angezeigt. Catering mit Mehrweggeschirr berechnen wir mit Hin- und Rückfahrt, weil wir das Geschirr wieder abholen; Pizza nur mit einer Fahrt. Bei Selbstabholung in der Karlstraße 47a fallen keine Lieferkosten an."
      }
    ]
  },
  {
    title: "Ablauf & Buchung",
    questions: [
      {
        question: "Wie kann ich Catering bestellen?",
        answer: "Sie können direkt über unseren Online-Shop bestellen, uns per E-Mail (info@events-storia.de) kontaktieren oder telefonisch unter +49 89 51519696 erreichen. Für größere Events empfehlen wir eine persönliche Beratung."
      },
      {
        question: "Wie viel Vorlaufzeit brauchen Sie für eine Bestellung?",
        answer: "Catering im Online-Shop benötigt in der Regel mindestens 24 Stunden Vorlauf; Lieferungen am Wochenende müssen bis Donnerstag, 23:59 Uhr, bestellt sein. Pizza liefern wir mit mindestens einer Stunde Vorlauf. Für größere Events und individuelle Menüs empfehlen wir eine Anfrage mindestens 1–2 Wochen im Voraus."
      },
      {
        question: "Kann ich eine Bestellung ändern oder stornieren?",
        answer: "Ja. Catering-Bestellungen (Platten, Buffets, Aufläufe, warme Gerichte) können bis 48 Stunden vor dem Liefertermin kostenfrei storniert werden; zwischen 48 und 24 Stunden berechnen wir 50 %, danach 100 % des Warenwerts abzüglich ersparter Aufwendungen. Pizza ist bis 2 Stunden vor dem Liefertermin kostenfrei stornierbar, danach 100 % abzüglich ersparter Aufwendungen. Mengenänderungen nehmen wir bis 48 Stunden vor dem Liefertermin an. Details: AGB § 23."
      },
      {
        question: "Bekomme ich eine Auftragsbestätigung?",
        answer: "Ja, nach jeder Bestellung erhalten Sie eine schriftliche Auftragsbestätigung per E-Mail mit allen Details zu Ihrer Bestellung, Liefertermin und Zahlungsinformationen."
      }
    ]
  },
  {
    title: "Lieferung & Abholung",
    questions: [
      {
        question: "In welche Gebiete liefert STORIA Catering?",
        answer: "Wir liefern in München und Umgebung; die Lieferkosten richten sich nach der Entfernung und werden Ihnen im Warenkorb vorab angezeigt. Dazu gehören u.a.: Schwabing, Maxvorstadt, Bogenhausen, Haidhausen, Sendling, Pasing, Freising, Unterschleißheim, Garching, Unterföhring, Ismaning, Grünwald und Pullach. Bei Fragen zu Ihrem Standort kontaktieren Sie uns."
      },
      {
        question: "Kann ich die Bestellung auch selbst abholen?",
        answer: "Ja, Selbstabholung ist möglich in unserem Restaurant: Karlstraße 47a, 80333 München. Bitte geben Sie bei der Bestellung an, dass Sie selbst abholen möchten, und vereinbaren Sie einen Abholtermin."
      },
      {
        question: "Wann erfolgt die Lieferung?",
        answer: "Catering-Lieferungen erfolgen in der Regel am Morgen des Veranstaltungstages oder nach Absprache. Den genauen Lieferzeitraum legen wir gemeinsam mit Ihnen fest."
      }
    ]
  },
  {
    title: "Events & Feiern",
    questions: [
      {
        question: "Für welche Anlässe eignet sich STORIA Catering?",
        answer: "Unser Catering passt zu vielen Anlässen: Firmenfeiern, Meetings, Konferenzen, Geburtstage, Hochzeiten, Taufen, Jubiläen, Gartenpartys, Weihnachtsfeiern und private Dinner. Wir beraten Sie gerne, welche Optionen für Ihre Feier am besten passen."
      },
      {
        question: "Kann ich auch im Restaurant feiern?",
        answer: "Ja! Das Ristorante STORIA kann für private Events gemietet werden – von kleinen Gruppen bis zur exklusiven Nutzung des gesamten Restaurants. Besuchen Sie unsere Events-Seite für Details oder kontaktieren Sie uns direkt."
      },
      {
        question: "Bieten Sie Full-Service-Catering mit Personal an?",
        answer: "Für größere Events bieten wir auf Anfrage Full-Service-Catering mit Servicepersonal sowie Auf- und Abbau. Diese Leistungen werden nach Stunden berechnet und stehen in Ihrem Angebot. Kontaktieren Sie uns für ein individuelles Angebot."
      }
    ]
  },
  {
    title: "Service, Personal & Equipment",
    questions: [
      {
        question: "Kann ich Servicepersonal dazubuchen?",
        answer: "Ja, Servicepersonal sowie Auf- und Abbau sind buchbar. Sie werden nach Stunden berechnet und stehen in Ihrem Angebot. Sprechen Sie uns bei der Bestellung darauf an."
      },
      {
        question: "Stellen Sie Geschirr oder Warmhaltegeräte bereit?",
        answer: "Catering liefern wir mit Mehrweggeschirr, das wir wieder abholen; die Reinigung ist im Preis enthalten. Pizza kommt in Einwegverpackung. Warmhaltegeräte (Chafing Dishes) können Sie im Warenkorb für 25 € je Stück zubuchen."
      },
      {
        question: "Holen Sie das Leihequipment wieder ab?",
        answer: "Ja, Leihequipment wird nach dem Event zu einem vereinbarten Termin wieder abgeholt. Die Rückholung ist in der Leihgebühr enthalten."
      }
    ]
  },
  {
    title: "Zahlung & Hinweise",
    questions: [
      {
        question: "Welche Zahlungsmethoden werden akzeptiert?",
        answer: "Online bezahlen Sie über unseren Zahlungsdienstleister Stripe – per Kreditkarte, Apple Pay, Google Pay, Klarna oder SEPA-Lastschrift. Firmenkunden können, soweit angeboten, über Billie auf Rechnung zahlen; es gilt das von Billie im Bestellprozess angezeigte Zahlungsziel. Welche Zahlungsarten zur Verfügung stehen, sehen Sie im Bestellprozess bzw. im Angebot. Vor Ort im Restaurant akzeptieren wir außerdem Bargeld und Karte."
      },
      {
        question: "Benötigen Sie eine Anzahlung?",
        answer: "Für Veranstaltungen und individuelle Catering-Angebote kann eine Anzahlung anfallen. Höhe und Fälligkeit stehen im jeweiligen Angebot; die Anzahlung wird mit dem Gesamtpreis verrechnet."
      },
      {
        question: "Welche Stornobedingungen gelten für Veranstaltungen?",
        answer: "Absage der ganzen Veranstaltung: bis 30 Tage vorher kostenfrei · 29 bis 15 Tage vorher 25 % · 14 bis 8 Tage vorher 50 % · 7 Tage bis mehr als 48 Stunden vorher 80 % · 48 Stunden vorher oder weniger sowie bei Nichterscheinen 90 % des vereinbarten Auftragswerts (ohne Leistungen Dritter). Bereits bei Dritten beauftragte Leistungen, die nicht mehr kostenfrei stornierbar sind, werden zusätzlich berechnet. Anzahlungen verrechnen wir. Der Nachweis eines geringeren Schadens bleibt Ihnen unbenommen. Vollständige Bedingungen: AGB § 12 und § 13.\n\nGästezahl: Bis 30 Tage vorher können Sie die Gästezahl beliebig oft kostenfrei verringern. Danach können Sie sie bis 48 Stunden vorher noch um bis zu 5 % verringern; berechnet wird mindestens die Gästezahl 30 Tage vorher abzüglich 5 % (Beispiel: bei 100 Gästen mindestens 95 Personen, auch wenn nur 50 kommen)."
      }
    ]
  },
  {
    title: "Kontakt & Beratung",
    questions: [
      {
        question: "Wie erreiche ich STORIA Catering am schnellsten?",
        answer: "Am schnellsten erreichen Sie uns telefonisch unter +49 89 51519696 (während unserer Öffnungszeiten) oder per E-Mail an info@events-storia.de. Wir antworten in der Regel innerhalb von 24 Stunden."
      },
      {
        question: "Wann ist die beste Zeit für eine Beratung?",
        answer: "Telefonische Beratung ist am besten außerhalb der Hauptgeschäftszeiten (vor 12 Uhr oder nach 14 Uhr). Alternativ können Sie uns jederzeit per E-Mail kontaktieren, und wir rufen Sie gerne zurück."
      },
      {
        question: "Bieten Sie eine Verkostung vor der Buchung an?",
        answer: "Für größere Events (z.B. Hochzeiten, große Firmenfeiern) bieten wir nach Absprache eine Verkostung im Restaurant an. Kontaktieren Sie uns für Details und Terminvereinbarung."
      }
    ]
  }
];

const faqCategoriesEn: FAQCategory[] = [
  {
    title: "General catering information",
    questions: [
      {
        question: "What is STORIA Catering?",
        answer: "STORIA Catering is the catering service of Ristorante STORIA at Karlstrasse 47a, 80333 München. We offer authentic Italian cuisine for your events – from homemade antipasti and finger food buffets to complete menus for company celebrations, weddings and private events."
      },
      {
        question: "Who is behind STORIA Catering?",
        answer: "STORIA Catering is run by Speranza GmbH, with Agnese Lettieri as Managing Director. Our experienced kitchen team prepares every dish fresh with high-quality ingredients – the same quality that guests know from our restaurant."
      },
      {
        question: "How long has STORIA Catering been around?",
        answer: "Ristorante STORIA has been a fixture on Munich’s restaurant scene for many years. The catering service is a natural extension of what we offer, so that you can enjoy the quality of our cooking outside the restaurant too."
      },
      {
        question: "What sets STORIA Catering apart from other providers?",
        answer: "With us you get genuine Italian cuisine – nothing mass-produced, but freshly prepared dishes made to traditional recipes. We value high-quality ingredients, authentic flavours and personal advice for every event."
      }
    ]
  },
  {
    title: "Menu & food",
    questions: [
      {
        question: "Which catering categories does STORIA offer?",
        answer: "We offer five main categories: a finger food buffet with small bites and antipasti, buffet platters with cold cuts, cheese and Mediterranean specialities, casseroles & oven-baked dishes for hot buffets, original Neapolitan pizzas and homemade desserts such as tiramisu or panna cotta."
      },
      {
        question: "Are there vegetarian or vegan options?",
        answer: "Yes, we offer a wide selection of vegetarian dishes such as caprese, bruschetta, vegetable antipasti, vegetarian pizzas and desserts. Vegan options are also possible on request – just mention it to us when you order."
      },
      {
        question: "Can I put together my own menu?",
        answer: "Of course! For larger events we are happy to prepare an individual quote according to your wishes. Use our contact form or give us a call – we will advise you personally."
      },
      {
        question: "How big are the portions? How much do I need to order per person?",
        answer: "Our portion sizes are based on experience: for finger food we allow 8-10 pieces per person, for buffet platters approx. 150-200g per person. When you order, we give recommendations based on your number of guests and the type of event."
      },
      {
        question: "Where do the ingredients come from?",
        answer: "We source our ingredients from selected suppliers – many products come directly from Italy: mozzarella di bufala, San Marzano tomatoes, original Italian salumi and cheeses. We source fresh ingredients such as vegetables and herbs regionally."
      },
      {
        question: "Are allergens and additives labelled?",
        answer: "Yes, all allergens and additives are labelled in our menu and on the website. If you have particular intolerances or allergies, please contact us in advance so that we can advise you individually."
      },
      {
        question: "Do you also offer gluten-free dishes?",
        answer: "Some of our dishes are naturally gluten-free (e.g. certain antipasti, salads). Please tell us your requirements when you order so that we can select suitable options for you."
      },
      {
        question: "How is the food delivered – hot or cold?",
        answer: "Most catering dishes are delivered chilled and fresh and can be heated on site (instructions are included). Hot delivery is possible on request for certain dishes and larger events."
      },
      {
        question: "How long does the food keep?",
        answer: "Our fresh food should be eaten on the day of delivery or by the following day at the latest. You will find exact storage information on the packaging. Keep chilled until serving."
      }
    ]
  },
  {
    title: "Prices & minimum orders",
    questions: [
      {
        question: "What is the price range for catering?",
        answer: "Our prices vary by category: finger food from €4.50 per portion, platters for 6–8 people from €35, oven-baked dishes for 6–8 people from €72, pizza from €9.90, desserts from €5.50 per portion. Our buffets cost €65 to €110 per person. For larger events we prepare individual quotes."
      },
      {
        question: "Is there a minimum order value?",
        answer: "Yes. The minimum order value for deliveries depends on the distance (per one-way trip: up to 1 km €50, up to 8 km €150, beyond that €200) and is shown to you in the cart. If the value of your goods is below it, you can still order – we then charge the difference as a minimum-order surcharge, which is also shown beforehand. If you collect the order yourself, there is no minimum order value and there are no delivery costs."
      },
      {
        question: "Do the prices include or exclude VAT?",
        answer: "All prices stated on our website include statutory VAT (7% for food for collection/delivery)."
      },
      {
        question: "Are there discounts for larger orders?",
        answer: "We are happy to offer individual terms for large orders and regular company orders. Contact us for a tailor-made quote."
      },
      {
        question: "How much does delivery cost?",
        answer: "Delivery costs depend on the distance and are shown to you in the cart, in euros including VAT, before you order. For catering with reusable tableware we charge for the outward and return journey, because we collect the tableware again; for pizza, only for one journey. If you collect from Karlstraße 47a, there are no delivery costs."
      }
    ]
  },
  {
    title: "Ordering & booking",
    questions: [
      {
        question: "How can I order catering?",
        answer: "You can order directly through our online shop, contact us by email (info@events-storia.de) or reach us by phone on +49 89 51519696. For larger events we recommend a personal consultation."
      },
      {
        question: "How much notice do you need for an order?",
        answer: "Catering ordered in the online shop generally requires at least 24 hours’ notice; weekend deliveries must be ordered by Thursday, 23:59. We deliver pizza with at least one hour’s notice. For larger events and individual menus we recommend enquiring at least 1–2 weeks in advance."
      },
      {
        question: "Can I change or cancel an order?",
        answer: "Yes. Catering orders (platters, buffets, casseroles, hot dishes) can be cancelled free of charge up to 48 hours before the delivery time; between 48 and 24 hours we charge 50%, after that 100% of the value of the goods, less expenses saved. Pizza can be cancelled free of charge up to 2 hours before the delivery time, after that 100% less expenses saved. We accept changes to quantities up to 48 hours before the delivery time. Details: Terms and Conditions (AGB) § 23."
      },
      {
        question: "Will I receive an order confirmation?",
        answer: "Yes, after every order you will receive a written order confirmation by email with all the details of your order, delivery date and payment information."
      }
    ]
  },
  {
    title: "Delivery & collection",
    questions: [
      {
        question: "Which areas does STORIA Catering deliver to?",
        answer: "We deliver in Munich and the surrounding area; delivery costs depend on the distance and are shown to you in advance in the cart. This includes, among others: Schwabing, Maxvorstadt, Bogenhausen, Haidhausen, Sendling, Pasing, Freising, Unterschleißheim, Garching, Unterföhring, Ismaning, Grünwald and Pullach. If you have questions about your location, contact us."
      },
      {
        question: "Can I also collect the order myself?",
        answer: "Yes, you can collect from our restaurant: Karlstraße 47a, 80333 München. Please state when ordering that you would like to collect the order yourself, and arrange a collection time."
      },
      {
        question: "When is the delivery made?",
        answer: "Catering deliveries are generally made on the morning of the event day or by arrangement. We set the exact delivery window together with you."
      }
    ]
  },
  {
    title: "Events & celebrations",
    questions: [
      {
        question: "Which occasions is STORIA Catering suitable for?",
        answer: "Our catering suits many occasions: company celebrations, meetings, conferences, birthdays, weddings, christenings, anniversaries, garden parties, Christmas parties and private dinners. We are happy to advise you on which options best suit your celebration."
      },
      {
        question: "Can I also celebrate at the restaurant?",
        answer: "Yes! Ristorante STORIA can be hired for private events – from small groups to exclusive use of the entire restaurant. Visit our events page for details or contact us directly."
      },
      {
        question: "Do you offer full-service catering with staff?",
        answer: "For larger events we offer, on request, full-service catering with service staff as well as set-up and clearing away. These services are charged by the hour and are listed in your quote. Contact us for an individual quote."
      }
    ]
  },
  {
    title: "Service, staff & equipment",
    questions: [
      {
        question: "Can I book service staff in addition?",
        answer: "Yes, service staff as well as set-up and clearing away can be booked. They are charged by the hour and are listed in your quote. Just ask us about this when you order."
      },
      {
        question: "Do you provide tableware or food warmers?",
        answer: "We deliver catering with reusable tableware, which we collect again; cleaning is included in the price. Pizza comes in disposable packaging. You can add food warmers (chafing dishes) in the cart for €25 each."
      },
      {
        question: "Do you collect the hired equipment again?",
        answer: "Yes, hired equipment is collected again after the event at an agreed time. Collection is included in the hire fee."
      }
    ]
  },
  {
    title: "Payment & important information",
    questions: [
      {
        question: "Which payment methods are accepted?",
        answer: "Online you pay through our payment service provider Stripe – by credit card, Apple Pay, Google Pay, Klarna or SEPA direct debit. Business customers can, where offered, pay by invoice through Billie; the payment term shown by Billie during the ordering process applies. You can see which payment methods are available during the ordering process or in your quote. On site at the restaurant we also accept cash and card."
      },
      {
        question: "Do you require a deposit?",
        answer: "A deposit may be payable for events and individual catering quotes. The amount and due date are stated in the respective quote; the deposit is credited against the total price."
      },
      {
        question: "What cancellation terms apply to events?",
        answer: "Cancellation of the entire event: free of charge up to 30 days beforehand · 29 to 15 days beforehand 25% · 14 to 8 days beforehand 50% · 7 days to more than 48 hours beforehand 80% · 48 hours beforehand or less, and in the event of a no-show, 90% of the agreed order value (excluding third-party services). Services already commissioned from third parties that can no longer be cancelled free of charge are charged in addition. We credit any deposits. You remain free to prove that the loss was lower. Full terms: Terms and Conditions (AGB) § 12 and § 13.\n\nNumber of guests: Up to 30 days beforehand you can reduce the number of guests free of charge as often as you like. After that you can still reduce it by up to 5% until 48 hours beforehand; the minimum charged is the number of guests 30 days beforehand less 5% (example: with 100 guests, at least 95 people, even if only 50 attend)."
      }
    ]
  },
  {
    title: "Contact & advice",
    questions: [
      {
        question: "What is the quickest way to reach STORIA Catering?",
        answer: "The quickest way to reach us is by phone on +49 89 51519696 (during our opening hours) or by email at info@events-storia.de. We generally reply within 24 hours."
      },
      {
        question: "When is the best time for a consultation?",
        answer: "Telephone consultations are best outside our busiest hours (before 12 noon or after 2 pm). Alternatively, you can contact us by email at any time and we will be happy to call you back."
      },
      {
        question: "Do you offer a tasting before booking?",
        answer: "For larger events (e.g. weddings, large company celebrations) we offer a tasting at the restaurant by arrangement. Contact us for details and to arrange a date."
      }
    ]
  }
];

const FAQ = () => {
  const { t, language } = useLanguage();
  const isEn = language === 'en';
  const faqCategories = isEn ? faqCategoriesEn : faqCategoriesDe;

  // Collect all FAQ items for StructuredData
  const allFaqItems = faqCategories.flatMap(category =>
    category.questions.map(q => ({
      question: q.question,
      answer: q.answer,
    }))
  );

  return (
    <>
      <SEO
        title={t.seo.faq.title}
        description={t.seo.faq.description}
      />

      <StructuredData
        type="faq"
        faqItems={allFaqItems}
        breadcrumbs={[
          { name: 'Home', url: isEn ? '/en' : '/' },
          { name: 'FAQ', url: isEn ? '/en/catering-faq-munich' : '/faq-catering-muenchen' },
        ]}
      />

      <div className="min-h-screen bg-background">
        <Header />

        <main className="pt-32 pb-20 px-4">
          <div className="max-w-3xl mx-auto">
            <h1 className="text-4xl md:text-5xl font-serif font-semibold text-foreground mb-6 text-center">
              {isEn ? 'Frequently Asked Questions' : 'Häufig gestellte Fragen'}
            </h1>

            <p className="text-lg text-muted-foreground text-center mb-12 max-w-2xl mx-auto">
              {isEn
                ? 'Here you will find answers to the most important questions about STORIA Catering. Can’t find your question?'
                : 'Hier finden Sie Antworten auf die wichtigsten Fragen rund um STORIA Catering. Ihre Frage ist nicht dabei?'}{" "}
              <LocalizedLink to="contact" className="text-primary hover:underline">
                {isEn ? 'Contact us' : 'Kontaktieren Sie uns'}
              </LocalizedLink>
              .
            </p>

            <div className="space-y-10">
              {faqCategories.map((category, categoryIndex) => (
                <section key={categoryIndex}>
                  <h2 className="text-2xl font-serif font-semibold text-foreground mb-4">
                    {category.title}
                  </h2>

                  <Accordion type="single" collapsible className="w-full">
                    {category.questions.map((item, questionIndex) => (
                      <AccordionItem
                        key={questionIndex}
                        value={`${categoryIndex}-${questionIndex}`}
                      >
                        <AccordionTrigger className="text-left text-base font-medium">
                          {item.question}
                        </AccordionTrigger>
                        <AccordionContent forceMount className="text-muted-foreground leading-relaxed">
                          {item.answer}
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </section>
              ))}
            </div>

            {/* CTA Section */}
            <div className="mt-16 p-8 bg-muted/30 rounded-lg text-center">
              <h3 className="text-xl font-serif font-semibold text-foreground mb-3">
                {isEn ? 'Do you have any other questions?' : 'Haben Sie weitere Fragen?'}
              </h3>
              <p className="text-muted-foreground mb-6">
                {isEn
                  ? 'Our team will be happy to advise you personally about your event.'
                  : 'Unser Team berät Sie gerne persönlich zu Ihrem Event.'}
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <LocalizedLink
                  to="contact"
                  className="inline-flex items-center justify-center px-6 py-3 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors font-medium"
                >
                  {isEn ? 'Get in touch' : 'Kontakt aufnehmen'}
                </LocalizedLink>
                <a
                  href="tel:+498951519696"
                  className="inline-flex items-center justify-center px-6 py-3 border border-primary text-primary rounded-lg hover:bg-primary/5 transition-colors font-medium"
                >
                  +49 89 51519696
                </a>
              </div>
            </div>
          </div>
        </main>

        <InternalLinks />
        <Footer />
        <FloatingActions />
      </div>
    </>
  );
};

export default FAQ;
