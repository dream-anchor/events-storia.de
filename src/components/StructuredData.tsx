import { Helmet } from 'react-helmet-async';
import { useLanguage } from '@/contexts/LanguageContext';

interface ProductData {
  name: string;
  name_en?: string;
  description: string;
  description_en?: string;
  price: number;
  image?: string;
  sku?: string;
  servingInfo?: string;
}

interface HowToStep {
  name: string;
  text: string;
  image?: string;
}

interface ServiceData {
  name: string;
  description: string;
  serviceType: string;
  areaServed?: string;
}

interface StructuredDataProps {
  type?: 'restaurant' | 'menu' | 'faq' | 'breadcrumb' | 'event' | 'product' | 'localbusiness' | 'service' | 'itemlist' | 'howto';
  breadcrumbs?: Array<{ name: string; url: string }>;
  faqItems?: Array<{ question: string; answer: string }>;
  eventData?: {
    name: string;
    description: string;
    startDate: string;
    endDate: string;
  };
  products?: ProductData[];
  // NEW: Service schema for catering categories
  serviceData?: ServiceData;
  // NEW: HowTo schema for booking process
  howToSteps?: HowToStep[];
  howToName?: string;
  // NEW: ItemList name for menu categories
  itemListName?: string;
  // Zusätzliche, fertig gebaute Schema-Knoten (ohne @context), z. B. Product für die Gutschein-Seite
  extraSchemas?: object[];
}

const StructuredData = ({
  type = 'restaurant',
  breadcrumbs,
  faqItems,
  eventData,
  products,
  serviceData,
  howToSteps,
  howToName,
  itemListName,
  extraSchemas,
}: StructuredDataProps) => {
  const { language } = useLanguage();

  const baseBusinessInfo = {
    name: 'STORIA Catering & Events München',
    alternateName: ['STORIA Catering', 'STORIA Events', 'Ristorante STORIA'],
    telephone: '+49-89-51519696',
    email: 'info@events-storia.de',
    url: 'https://events-storia.de',
    logo: 'https://events-storia.de/storia-logo.webp',
    image: 'https://events-storia.de/og-image.jpg',
    priceRange: '€€',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Karlstraße 47a',
      addressLocality: 'München',
      postalCode: '80333',
      addressRegion: 'Bayern',
      addressCountry: 'DE',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: 48.1447,
      longitude: 11.5628,
    },
    // Corrected opening hours matching actual business hours
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        opens: '09:00',
        closes: '01:00',
      },
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Saturday', 'Sunday'],
        opens: '12:00',
        closes: '01:00',
      },
    ],
    // Local SEO: hasMap for Google Maps integration
    hasMap: 'https://www.google.com/maps/place/Karlstra%C3%9Fe+47a,+80333+M%C3%BCnchen',
    // Local SEO: Payment methods
    paymentAccepted: ['Cash', 'Credit Card', 'EC Card', 'Bank Transfer', 'Invoice'],
    currenciesAccepted: 'EUR',
    // Local SEO: Accessibility
    isAccessibleForFree: false,
    publicAccess: true,
    smokingAllowed: false,
  };

  // Updated AggregateRating with current review data
  const aggregateRating = {
    '@type': 'AggregateRating',
    ratingValue: '4.8',
    reviewCount: '890',
    bestRating: '5',
    worstRating: '1',
  };

  const restaurantSchema = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    '@id': 'https://events-storia.de/#restaurant',
    ...baseBusinessInfo,
    description: language === 'de'
      ? 'STORIA Catering & Events München: Italienisches Fingerfood, Pizza, Buffets für Firmenfeiern, Weihnachtsfeiern und private Events. Frisch zubereitet aus der Maxvorstadt.'
      : 'STORIA Catering & Events Munich: Italian finger food, pizza, buffets for corporate parties, Christmas parties and private events. Freshly prepared from Maxvorstadt.',
    servesCuisine: ['Italian', 'Pizza Napoletana', 'Pasta', 'Mediterranean', 'Fingerfood'],
    acceptsReservations: 'True',
    hasMenu: 'https://events-storia.de/catering/buffet-fingerfood',
    // Kein eigener Catering-Instagram-Account verifiziert (früher fälschlich auf das Restaurant
    // "ristorante_storia" verlinkt, siehe P1.2) — weglassen statt falsch verlinken.
    sameAs: [
      'https://www.facebook.com/STORIAMunich',
    ],
    founder: [
      { '@type': 'Person', name: 'Domenico Speranza', alternateName: 'Mimmo' },
      { '@type': 'Person', name: 'Nicola Speranza' },
    ],
    aggregateRating,
    potentialAction: {
      '@type': 'OrderAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: 'https://events-storia.de/catering/buffet-fingerfood',
        actionPlatform: ['http://schema.org/DesktopWebPlatform', 'http://schema.org/MobileWebPlatform'],
      },
      deliveryMethod: 'http://purl.org/goodrelations/v1#DeliveryModeOwnFleet',
    },
  };

  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': 'https://events-storia.de/#website',
    name: 'STORIA Catering & Events München',
    url: 'https://events-storia.de',
    publisher: { '@id': 'https://events-storia.de/#organization' },
    inLanguage: ['de-DE', 'en-US'],
    potentialAction: {
      '@type': 'SearchAction',
      target: 'https://events-storia.de/search?q={search_term_string}',
      'query-input': 'required name=search_term_string',
    },
  };

  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': 'https://events-storia.de/#organization',
    name: 'Speranza GmbH',
    legalName: 'Speranza GmbH',
    alternateName: ['STORIA Catering München', 'STORIA Events', 'STORIA Catering'],
    description: language === 'de'
      ? 'Italienisches Catering & Eventservice aus München Maxvorstadt. Seit 2008 servieren wir Fingerfood, Pizza, Buffets für Firmenfeiern, Weihnachtsfeiern und private Events.'
      : 'Italian catering & event service from Munich Maxvorstadt. Since 2008, we have been serving finger food, pizza, buffets for corporate parties, Christmas parties and private events.',
    url: 'https://events-storia.de',
    logo: {
      '@type': 'ImageObject',
      url: 'https://events-storia.de/storia-logo.webp',
      width: 512,
      height: 256,
    },
    image: 'https://events-storia.de/og-image.jpg',
    foundingDate: '2008',
    foundingLocation: {
      '@type': 'Place',
      name: 'München, Bayern, Deutschland',
    },
    founders: [
      { '@type': 'Person', name: 'Domenico Speranza', alternateName: 'Mimmo' },
      { '@type': 'Person', name: 'Nicola Speranza' },
    ],
    // Kein eigener Catering-Instagram-Account verifiziert (früher fälschlich auf das Restaurant
    // "ristorante_storia" verlinkt, siehe P1.2) — weglassen statt falsch verlinken.
    sameAs: [
      'https://www.facebook.com/STORIAMunich',
    ],
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: '+49-89-51519696',
        contactType: 'customer service',
        availableLanguage: ['German', 'English', 'Italian'],
        areaServed: 'DE',
      },
      {
        '@type': 'ContactPoint',
        email: 'info@events-storia.de',
        contactType: 'sales',
        availableLanguage: ['German', 'English', 'Italian'],
      },
    ],
    address: baseBusinessInfo.address,
    areaServed: {
      '@type': 'GeoCircle',
      geoMidpoint: baseBusinessInfo.geo,
      geoRadius: '50000',
    },
    knowsAbout: [
      'Italian catering',
      'Corporate events',
      'Christmas party catering',
      'Pizza Napoletana',
      'Fingerfood',
      'Business catering Munich',
      'Event location Munich',
    ],
    slogan: language === 'de' ? 'Italienisches Catering mit Leidenschaft' : 'Italian catering with passion',
  };

  const localBusinessSchema = {
    '@context': 'https://schema.org',
    '@type': ['LocalBusiness', 'CateringBusiness', 'Restaurant'],
    '@id': 'https://events-storia.de/#localbusiness',
    ...baseBusinessInfo,
    description: language === 'de'
      ? 'Italienisches Catering für Firmenfeiern, Weihnachtsfeiern & Events in München. Fingerfood, Pizza, Buffets – frisch aus der Maxvorstadt.'
      : 'Italian catering for corporate parties, Christmas parties & events in Munich. Finger food, pizza, buffets – fresh from Maxvorstadt.',
    // Local SEO: areaServed with multiple administrative areas
    areaServed: [
      { '@type': 'City', name: 'München' },
      { '@type': 'AdministrativeArea', name: 'Maxvorstadt' },
      { '@type': 'AdministrativeArea', name: 'Schwabing' },
      { '@type': 'AdministrativeArea', name: 'Neuhausen-Nymphenburg' },
      { '@type': 'AdministrativeArea', name: 'Bogenhausen' },
      { '@type': 'AdministrativeArea', name: 'Sendling' },
      { '@type': 'AdministrativeArea', name: 'Haidhausen' },
      { '@type': 'State', name: 'Bayern' },
    ],
    // Local SEO: containedInPlace for location hierarchy
    containedInPlace: {
      '@type': 'Neighborhood',
      name: 'Maxvorstadt',
      containedInPlace: {
        '@type': 'City',
        name: 'München',
        containedInPlace: {
          '@type': 'State',
          name: 'Bayern',
          containedInPlace: {
            '@type': 'Country',
            name: 'Deutschland',
          },
        },
      },
    },
    aggregateRating,
    servesCuisine: ['Italian', 'Pizza Napoletana', 'Pasta', 'Mediterranean', 'Fingerfood'],
  };

  // Enhanced LocalBusiness/CateringBusiness schema for location pages
  const cateringBusinessSchema = {
    '@context': 'https://schema.org',
    '@type': 'CateringBusiness',
    '@id': 'https://events-storia.de/#cateringbusiness',
    ...baseBusinessInfo,
    description: language === 'de'
      ? 'Italienisches Catering für Firmenfeiern, Weihnachtsfeiern und Events in München. Fingerfood, Pizza, Buffets – frisch zubereitet und flexibel geliefert. Kapazität: bis zu 200 Gäste.'
      : 'Italian catering for corporate parties, Christmas parties and events in Munich. Finger food, pizza, buffets – freshly prepared and flexibly delivered. Capacity: up to 200 guests.',
    servesCuisine: ['Italian', 'Pizza Napoletana', 'Pasta', 'Mediterranean', 'Fingerfood'],
    aggregateRating,
    // Extended areaServed with specific Munich neighborhoods
    areaServed: [
      { '@type': 'City', name: 'München' },
      { '@type': 'AdministrativeArea', name: 'Maxvorstadt' },
      { '@type': 'AdministrativeArea', name: 'Schwabing' },
      { '@type': 'AdministrativeArea', name: 'Neuhausen-Nymphenburg' },
      { '@type': 'AdministrativeArea', name: 'Bogenhausen' },
      { '@type': 'AdministrativeArea', name: 'Sendling' },
      { '@type': 'AdministrativeArea', name: 'Haidhausen' },
      {
        '@type': 'AdministrativeArea',
        name: language === 'de' ? 'München und Umgebung' : 'Munich and surrounding area',
        description: language === 'de'
          ? 'Die Lieferkosten richten sich nach der Entfernung und werden im Warenkorb vorab angezeigt.'
          : 'Delivery costs depend on the distance and are shown in the cart before you order.',
      },
    ],
    // containedInPlace for location hierarchy
    containedInPlace: {
      '@type': 'Neighborhood',
      name: 'Maxvorstadt',
      containedInPlace: {
        '@type': 'City',
        name: 'München',
        containedInPlace: {
          '@type': 'State',
          name: 'Bayern',
        },
      },
    },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: language === 'de' ? 'Catering Angebote' : 'Catering Offers',
      itemListElement: [
        {
          '@type': 'Offer',
          itemOffered: { '@type': 'Service', name: 'Fingerfood Catering', description: language === 'de' ? 'Italienische Häppchen für Empfänge' : 'Italian finger food for receptions' },
        },
        {
          '@type': 'Offer',
          itemOffered: { '@type': 'Service', name: 'Pizza Catering', description: language === 'de' ? 'Neapolitanische Pizza für Events' : 'Neapolitan pizza for events' },
        },
        {
          '@type': 'Offer',
          itemOffered: { '@type': 'Service', name: 'Buffet Catering', description: language === 'de' ? 'Warme Gerichte und Platten' : 'Hot dishes and platters' },
        },
        {
          '@type': 'Offer',
          itemOffered: { '@type': 'Service', name: 'Event Catering', description: language === 'de' ? 'Komplettservice für Firmenfeiern' : 'Full service for corporate events' },
        },
      ],
    },
    deliveryChargeSpecification: {
      '@type': 'DeliveryChargeSpecification',
      appliesToDeliveryMethod: 'http://purl.org/goodrelations/v1#DeliveryModeOwnFleet',
      eligibleRegion: {
        '@type': 'GeoCircle',
        geoMidpoint: baseBusinessInfo.geo,
        geoRadius: '1000',
      },
      price: '0',
      priceCurrency: 'EUR',
      description: language === 'de' ? 'Kostenlose Lieferung innerhalb 1km ab 50€' : 'Free delivery within 1km from €50',
    },
  };

  // NEW: Service schema for catering categories
  const serviceSchema = serviceData ? {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `https://events-storia.de/#service-${serviceData.serviceType.toLowerCase().replace(/\s+/g, '-')}`,
    name: serviceData.name,
    description: serviceData.description,
    serviceType: serviceData.serviceType,
    provider: { '@id': 'https://events-storia.de/#organization' },
    areaServed: {
      '@type': 'City',
      name: serviceData.areaServed || 'München',
    },
    brand: {
      '@type': 'Brand',
      name: 'STORIA Catering',
    },
  } : null;

  // NEW: HowTo schema for booking process
  const howToSchema = howToSteps && howToSteps.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    '@id': 'https://events-storia.de/#howto-booking',
    name: howToName || (language === 'de' ? 'Event bei STORIA buchen' : 'Book an event at STORIA'),
    description: language === 'de'
      ? 'So einfach buchen Sie Ihr Catering oder Event bei STORIA München'
      : 'How to easily book your catering or event at STORIA Munich',
    totalTime: 'P1D',
    estimatedCost: {
      '@type': 'MonetaryAmount',
      currency: 'EUR',
      minValue: 50,
      description: language === 'de' ? 'Mindestbestellwert' : 'Minimum order value',
    },
    step: howToSteps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: step.name,
      text: step.text,
      ...(step.image && { image: step.image }),
    })),
  } : null;

  // NEW: ItemList schema for menu categories
  const itemListSchema = products && products.length > 0 && type === 'itemlist' ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    '@id': `https://events-storia.de/#itemlist-${(itemListName || 'products').toLowerCase().replace(/\s+/g, '-')}`,
    name: itemListName || (language === 'de' ? 'Catering Auswahl' : 'Catering Selection'),
    description: language === 'de'
      ? 'Unsere Auswahl an italienischen Catering-Gerichten'
      : 'Our selection of Italian catering dishes',
    numberOfItems: products.length,
    itemListElement: products.map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Product',
        '@id': `https://events-storia.de/#product-${product.sku || index}`,
        name: language === 'en' && product.name_en ? product.name_en : product.name,
        description: language === 'en' && product.description_en ? product.description_en : product.description,
        image: product.image || 'https://events-storia.de/og-image.jpg',
        brand: { '@type': 'Brand', name: 'STORIA Catering' },
        offers: {
          '@type': 'Offer',
          price: product.price.toFixed(2),
          priceCurrency: 'EUR',
          availability: 'https://schema.org/InStock',
          seller: { '@id': 'https://events-storia.de/#organization' },
        },
      },
    })),
  } : null;

  const breadcrumbSchema = breadcrumbs ? {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `https://events-storia.de${item.url}`,
    })),
  } : null;

  // Generate FAQPage schema when faqItems are provided
  // Now supports multiple FAQ schemas per page (unique @id per page)
  const faqSchema = faqItems && faqItems.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': `https://events-storia.de/#faq-${type}`,
    mainEntity: faqItems.map((item, index) => ({
      '@type': 'Question',
      '@id': `https://events-storia.de/#faq-${type}-q${index + 1}`,
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  } : null;

  const eventSchema = eventData ? {
    '@context': 'https://schema.org',
    '@type': 'FoodEvent',
    name: eventData.name,
    description: eventData.description,
    startDate: eventData.startDate,
    endDate: eventData.endDate,
    location: {
      '@type': 'Restaurant',
      name: 'STORIA Catering & Events München',
      address: baseBusinessInfo.address,
      geo: baseBusinessInfo.geo,
    },
    organizer: {
      '@type': 'Organization',
      name: 'Speranza GmbH',
      url: 'https://events-storia.de',
    },
    offers: {
      '@type': 'Offer',
      url: 'https://events-storia.de/events',
      availability: 'https://schema.org/InStock',
      priceCurrency: 'EUR',
    },
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
  } : null;

  // Product schema for catering items (individual products)
  const productSchemas = products?.map((product, index) => ({
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `https://events-storia.de/#product-${product.sku || index}`,
    name: language === 'en' && product.name_en ? product.name_en : product.name,
    description: language === 'en' && product.description_en ? product.description_en : product.description,
    image: product.image || 'https://events-storia.de/og-image.jpg',
    brand: {
      '@type': 'Brand',
      name: 'STORIA Catering',
    },
    category: language === 'de' ? 'Italienisches Catering' : 'Italian Catering',
    offers: {
      '@type': 'Offer',
      price: product.price.toFixed(2),
      priceCurrency: 'EUR',
      availability: 'https://schema.org/InStock',
      seller: { '@id': 'https://events-storia.de/#organization' },
      validFrom: new Date().toISOString().split('T')[0],
      priceValidUntil: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0],
      deliveryLeadTime: {
        '@type': 'QuantitativeValue',
        minValue: 1,
        maxValue: 3,
        unitCode: 'DAY',
      },
      // Kein Widerrufsrecht für Speisenlieferungen zu einem festen Termin (§ 312g Abs. 2 Nr. 9, zusätzlich Nr. 2 BGB) — AGB § 8
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
        applicableCountry: 'DE',
      },
      // Lieferkosten gespiegelt aus supabase/functions/calculate-delivery (AGB § 20): Catering 1–8 km,
      // Hin- und Rückfahrt = 2 × 50 € netto = 119,00 € brutto (Regelfall Münchner Stadtgebiet)
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: '119.00',
          currency: 'EUR',
        },
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'DE',
        },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 1,
            unitCode: 'DAY',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: 1,
            maxValue: 3,
            unitCode: 'DAY',
          },
        },
      },
    },
    aggregateRating,
    ...(product.servingInfo && { additionalProperty: { '@type': 'PropertyValue', name: 'Serving Info', value: product.servingInfo } }),
  })) || [];

  // Build a single @graph array to prevent duplicate schema issues
  const buildSchemaGraph = () => {
    const schemas: object[] = [];

    if (type === 'restaurant') {
      // Remove @context from individual schemas when using @graph
      const { '@context': _rc, ...restaurantWithoutContext } = restaurantSchema;
      const { '@context': _lc, ...localBusinessWithoutContext } = localBusinessSchema;
      const { '@context': _wc, ...websiteWithoutContext } = websiteSchema;
      const { '@context': _oc, ...organizationWithoutContext } = organizationSchema;

      schemas.push(restaurantWithoutContext, localBusinessWithoutContext, websiteWithoutContext, organizationWithoutContext);
    }

    if (type === 'localbusiness') {
      const { '@context': _cc, ...cateringWithoutContext } = cateringBusinessSchema;
      const { '@context': _oc, ...organizationWithoutContext } = organizationSchema;
      schemas.push(cateringWithoutContext, organizationWithoutContext);
    }

    // NEW: Service schema
    if (type === 'service' && serviceSchema) {
      const { '@context': _sc, ...serviceWithoutContext } = serviceSchema;
      const { '@context': _oc, ...organizationWithoutContext } = organizationSchema;
      schemas.push(serviceWithoutContext, organizationWithoutContext);
    }

    // NEW: HowTo schema
    if (howToSchema) {
      const { '@context': _hc, ...howToWithoutContext } = howToSchema;
      schemas.push(howToWithoutContext);
    }

    // NEW: ItemList schema
    if (itemListSchema) {
      const { '@context': _ilc, ...itemListWithoutContext } = itemListSchema;
      schemas.push(itemListWithoutContext);
    }

    if (breadcrumbSchema) {
      const { '@context': _bc, ...breadcrumbWithoutContext } = breadcrumbSchema;
      schemas.push(breadcrumbWithoutContext);
    }

    // Add FAQPage when faqSchema exists
    if (faqSchema) {
      const { '@context': _fc, ...faqWithoutContext } = faqSchema;
      schemas.push(faqWithoutContext);
    }

    if (extraSchemas?.length) schemas.push(...extraSchemas);

    if (eventSchema) {
      const { '@context': _ec, ...eventWithoutContext } = eventSchema;
      schemas.push(eventWithoutContext);
    }

    return schemas;
  };

  const graphSchemas = buildSchemaGraph();

  // Create single consolidated schema with @graph
  const consolidatedSchema = graphSchemas.length > 0 ? {
    '@context': 'https://schema.org',
    '@graph': graphSchemas,
  } : null;

  return (
    <Helmet>
      {/* Single consolidated schema for restaurant, localbusiness, service, howto, itemlist, faq, breadcrumb, event */}
      {consolidatedSchema && (
        <script type="application/ld+json">
          {JSON.stringify(consolidatedSchema)}
        </script>
      )}
      {/* Product schemas remain separate as they may be numerous (only when type is explicitly 'product') */}
      {type === 'product' && productSchemas.map((schema, index) => (
        <script key={index} type="application/ld+json">
          {JSON.stringify(schema)}
        </script>
      ))}
    </Helmet>
  );
};

export default StructuredData;
