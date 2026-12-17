/**
 * Central route configuration for i18n URL routing.
 * DE routes have no prefix, EN routes get /en/ prefix.
 * This file is the single source of truth for all route mappings.
 */

export type RouteKey =
  | 'home'
  | 'contact'
  | 'events'
  | 'catering.fingerfood'
  | 'catering.platters'
  | 'catering.casseroles'
  | 'catering.pizza'
  | 'catering.desserts'
  | 'catering.giftBaskets'
  | 'checkout'
  | 'login'
  | 'account'
  | 'account.passwordReset'
  | 'account.orderSuccess'
  | 'faq'
  | 'voucher'
  | 'seo.italienischesCatering'
  | 'seo.firmenfeier'
  | 'seo.weihnachtsfeier'
  | 'seo.pizzaCatering'
  | 'seo.bueroCatering'
  | 'seo.fingerfoodCatering'
  | 'seo.cateringPreise'
  | 'seo.hochzeitCatering'
  | 'seo.geburtstagCatering'
  | 'seo.partyservice'
  | 'seo.lieferservice'
  | 'seo.messeCatering'
  | 'legal.imprint'
  | 'legal.privacy'
  | 'legal.cookies'
  | 'legal.terms'
  | 'legal.withdrawal'
  | 'legal.withdrawContract'
  | 'legal.foodInfo';

export interface RouteConfig {
  key: RouteKey;
  /** German path (no prefix) */
  de: string;
  /** English path slug (without /en prefix — prefix is added by helpers) */
  en: string;
  languages: ('de' | 'en')[];
  prerender?: boolean;
  priority?: number;
  changefreq?: 'weekly' | 'monthly' | 'yearly';
  noIndex?: boolean;
}

export const ROUTES: RouteConfig[] = [
  // Main pages
  { key: 'home', de: '/', en: '/', languages: ['de', 'en'], prerender: true, priority: 1.0, changefreq: 'weekly' },
  { key: 'contact', de: '/kontakt', en: '/contact', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'events', de: '/events', en: '/events', languages: ['de', 'en'], prerender: true, priority: 0.9, changefreq: 'weekly' },

  // Catering pages
  { key: 'catering.fingerfood', de: '/catering/buffet-fingerfood', en: '/catering/finger-food-buffet', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'weekly' },
  { key: 'catering.platters', de: '/catering/buffet-platten', en: '/catering/platters-sharing', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'weekly' },
  { key: 'catering.casseroles', de: '/catering/buffet-auflauf', en: '/catering/hot-dishes', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'weekly' },
  { key: 'catering.pizza', de: '/catering/pizze-napoletane', en: '/catering/pizza-napoletana', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'weekly' },
  { key: 'catering.desserts', de: '/catering/desserts', en: '/catering/desserts', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'weekly' },

  // Geschenkkörbe: Inhalt kommt live aus dem Katalog (kein Prerender), noindex; Landingpage liegt auf ristorantestoria.de
  { key: 'catering.giftBaskets', de: '/catering/geschenkkoerbe', en: '/catering/gift-baskets', languages: ['de', 'en'], prerender: false, noIndex: true },

  // Gutschein-Kaufseite (Marke + Kauf). Generische Suchbegriffe (Restaurant-Gutschein München) gehören der Landingpage
  // ristorantestoria.de/gutschein-muenchen/ — siehe docs/seo-strategy.md. Danke-Seiten (/gutschein/danke, /en/voucher/thanks) bewusst nicht aufgeführt.
  { key: 'voucher', de: '/gutschein', en: '/voucher', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },

  // FAQ
  { key: 'faq', de: '/faq-catering-muenchen', en: '/catering-faq-munich', languages: ['de', 'en'], prerender: true, priority: 0.7, changefreq: 'monthly' },

  // SEO Landing Pages
  { key: 'seo.italienischesCatering', de: '/italienisches-catering-muenchen', en: '/italian-catering-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.firmenfeier', de: '/firmenfeier-catering-muenchen', en: '/corporate-event-catering-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.weihnachtsfeier', de: '/weihnachtsfeier-catering-muenchen', en: '/christmas-party-catering-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.pizzaCatering', de: '/pizza-catering-muenchen', en: '/pizza-catering-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.bueroCatering', de: '/buero-catering-muenchen', en: '/office-catering-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.fingerfoodCatering', de: '/fingerfood-catering-muenchen', en: '/fingerfood-catering-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.cateringPreise', de: '/catering-preise-muenchen', en: '/catering-prices-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.hochzeitCatering', de: '/hochzeit-catering-muenchen', en: '/wedding-catering-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.geburtstagCatering', de: '/geburtstag-catering-muenchen', en: '/birthday-catering-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.partyservice', de: '/partyservice-muenchen', en: '/party-service-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.lieferservice', de: '/catering-lieferservice-muenchen', en: '/catering-delivery-service-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },
  { key: 'seo.messeCatering', de: '/messe-catering-muenchen', en: '/trade-fair-catering-munich', languages: ['de', 'en'], prerender: true, priority: 0.8, changefreq: 'monthly' },

  // Checkout & Account (no prerender — dynamic/auth)
  { key: 'checkout', de: '/checkout', en: '/checkout', languages: ['de', 'en'], prerender: false },
  { key: 'login', de: '/login', en: '/login', languages: ['de', 'en'], prerender: false },
  { key: 'account', de: '/konto', en: '/account', languages: ['de', 'en'], prerender: false },
  { key: 'account.passwordReset', de: '/konto/passwort-reset', en: '/account/password-reset', languages: ['de', 'en'], prerender: false },
  { key: 'account.orderSuccess', de: '/konto/bestellung-erfolgreich', en: '/account/order-success', languages: ['de', 'en'], prerender: false },

  // Legal pages
  { key: 'legal.imprint', de: '/impressum', en: '/imprint', languages: ['de', 'en'], prerender: true, priority: 0.3, changefreq: 'yearly' },
  { key: 'legal.privacy', de: '/datenschutz', en: '/privacy', languages: ['de', 'en'], prerender: true, priority: 0.3, changefreq: 'yearly', noIndex: true },
  { key: 'legal.cookies', de: '/cookie-richtlinie', en: '/cookie-policy', languages: ['de', 'en'], prerender: true, priority: 0.2, changefreq: 'yearly', noIndex: true },
  // Einheitliche AGB (AGB-2026-10) — ersetzt AGB Catering/Veranstaltungen/Restaurant (301 in public/.htaccess)
  { key: 'legal.terms', de: '/agb', en: '/terms', languages: ['de', 'en'], prerender: true, priority: 0.3, changefreq: 'yearly', noIndex: true },
  { key: 'legal.withdrawal', de: '/widerrufsbelehrung', en: '/cancellation-policy', languages: ['de', 'en'], prerender: true, priority: 0.3, changefreq: 'yearly', noIndex: true },
  // Elektronische Widerrufsfunktion § 356a BGB („Vertrag widerrufen“): Formular, kein Prerender (dynamisch), noindex
  { key: 'legal.withdrawContract', de: '/vertrag-widerrufen', en: '/withdraw-contract', languages: ['de', 'en'], prerender: false, noIndex: true },
  { key: 'legal.foodInfo', de: '/lebensmittelhinweise', en: '/food-information', languages: ['de', 'en'], prerender: true, priority: 0.2, changefreq: 'yearly', noIndex: true },
];

// --- Lookup Maps (built once) ---

const routeByKey = new Map<RouteKey, RouteConfig>();
const routeByDePath = new Map<string, RouteConfig>();
const routeByEnPath = new Map<string, RouteConfig>();

for (const route of ROUTES) {
  routeByKey.set(route.key, route);
  routeByDePath.set(route.de, route);
  routeByEnPath.set(route.en, route);
}

// --- Helper Functions ---

// Trailing-Slash-Konsistenz mit scripts/generate-sitemap.ts und der .htaccess-301-Regel
// (die JEDE Nicht-Datei-URL auf eine Form mit Slash erzwingt): interne Links müssen bereits
// mit Slash erzeugt werden, sonst crawlt/klickt man einen unnötigen Redirect-Hop.
const withTrailingSlash = (path: string): string =>
  path === '/' || path.endsWith('/') ? path : `${path}/`;

// Eingehende Pfade (z. B. location.pathname aus dem Browser) können mit oder ohne Slash
// ankommen — Lookups gegen die ROUTES-Maps (Keys ohne Slash) normalisieren vor dem Vergleich.
const stripTrailingSlash = (path: string): string =>
  path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;

/** Get the full localized path for a route key */
export function getLocalizedPath(key: RouteKey, lang: 'de' | 'en'): string {
  const route = routeByKey.get(key);
  if (!route) return '/';
  const path = lang === 'en'
    ? (route.en === '/' ? '/en' : `/en${route.en}`)
    : route.de;
  return withTrailingSlash(path);
}

/** Find route config by German path (accepts path with or without trailing slash) */
export function getRouteByDePath(dePath: string): RouteConfig | undefined {
  return routeByDePath.get(stripTrailingSlash(dePath));
}

/** Find route config by English path (without /en prefix; with or without trailing slash) */
export function getRouteByEnPath(enPath: string): RouteConfig | undefined {
  return routeByEnPath.get(stripTrailingSlash(enPath));
}

/** Get the alternate language path for a given full path.
 *  Static mappings are preferred. If the path is not in the ROUTES table
 *  (e.g. /anfrage or a dynamic route like /offer/12345), the language prefix
 *  is toggled dynamically while preserving the rest of the path — never
 *  redirecting to the home page. Query string and hash are preserved by the
 *  caller (LanguageContext) via a suffix, so we only operate on the path.
 *  Output always carries a trailing slash, matching the sitemap and the
 *  .htaccess-enforced canonical form. */
export function getAlternatePath(currentFullPath: string, currentLang: 'de' | 'en'): string {
  // Strip hash and query
  const [rawPathOnly] = currentFullPath.split(/[?#]/);
  const pathOnly = stripTrailingSlash(rawPathOnly);

  if (currentLang === 'en') {
    // Currently EN → switching to DE.
    // Remove /en prefix to obtain the EN slug, then look up the static DE path.
    const enSlug = pathOnly === '/en' ? '/' : pathOnly.replace(/^\/en/, '');
    const route = routeByEnPath.get(enSlug);
    if (route) return withTrailingSlash(route.de);
    // Dynamic fallback: no mapping found → keep the path, just drop the /en prefix.
    return withTrailingSlash(enSlug || '/');
  } else {
    // Currently DE → switching to EN.
    // Look up the static EN path from the DE path.
    const route = routeByDePath.get(pathOnly);
    if (route) return withTrailingSlash(route.en === '/' ? '/en' : `/en${route.en}`);
    // Dynamic fallback: no mapping found → keep the path, just add the /en prefix.
    if (pathOnly === '/') return '/en';
    return withTrailingSlash(`/en${pathOnly}`);
  }
}

/** Detect language from a pathname */
export function getLanguageFromPath(pathname: string): 'de' | 'en' {
  return pathname.startsWith('/en/') || pathname === '/en' ? 'en' : 'de';
}

/** Generate list of all prerender routes (DE + EN) */
export function getPrerenderRoutes(): string[] {
  const routes: string[] = [];
  for (const route of ROUTES) {
    if (!route.prerender) continue;
    if (route.languages.includes('de')) {
      routes.push(route.de);
    }
    if (route.languages.includes('en')) {
      routes.push(route.en === '/' ? '/en' : `/en${route.en}`);
    }
  }
  return routes;
}
