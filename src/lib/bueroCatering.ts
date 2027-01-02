/**
 * Daten für die Landingpage /buero-catering-muenchen/ (DE) bzw. /en/office-catering-munich/ (EN).
 *
 * Alle Preise stehen zur Build-/Prerender-Zeit im HTML (statische JSON-Importe, kein Client-Fetch):
 * - Produkte und Preise: `src/data/static-menus.json` (wird beim Build von `scripts/fetch-menu-data.ts` aus Supabase erzeugt)
 * - Event-Pakete: `src/data/static-packages.json` (ebenfalls von `scripts/fetch-menu-data.ts`)
 * - Buffets 65 / 85 / 110 € pro Person: verbindliche Catering-Fakten (docs/seo-strategy.md „Fakten-Angleichung 20.12.2026“,
 *   src/pages/seo/CateringPreiseMuenchen.tsx, public/llms.txt). Die Buffet-Definitionen (MAESTRO) liegen nicht in diesem Repo.
 * Produkte werden über ihre ID gewählt (Namen sind nicht eindeutig, z. B. zwei „Parmigiana di Melanzane“).
 * Fehlt ein Produkt oder Paket in den Daten, wird die Karte nicht gezeigt (nichts Erfundenes als Ersatz).
 */
import staticMenusData from "@/data/static-menus.json";
import staticPackagesData from "@/data/static-packages.json";
import type { CateringMenu, CateringMenuItem } from "@/hooks/useCateringMenus";
import type { RouteKey } from "@/config/routes";

// Produktbilder (STORIA-Fotos, KI-bearbeitet → KiBadge), je 384 px breite und Originalvariante
import burratina from "@/assets/catering/fingerfood/burratina.webp";
import burratina384 from "@/assets/catering/fingerfood/burratina-384.webp";
import caponata from "@/assets/catering/fingerfood/caponata.webp";
import caponata384 from "@/assets/catering/fingerfood/caponata-384.webp";
import avocado from "@/assets/catering/fingerfood/avocado-garnelen.webp";
import avocado384 from "@/assets/catering/fingerfood/avocado-garnelen-384.webp";
import tiramisu from "@/assets/catering/fingerfood/tiramisu.webp";
import tiramisu384 from "@/assets/catering/fingerfood/tiramisu-384.webp";
import bruschette from "@/assets/catering/platten/bruschette.webp";
import bruschette384 from "@/assets/catering/platten/bruschette-384.webp";
import vitello from "@/assets/catering/platten/vitello-tonnato.webp";
import vitello384 from "@/assets/catering/platten/vitello-tonnato-384.webp";
import roastbeef from "@/assets/catering/platten/roastbeef.webp";
import roastbeef384 from "@/assets/catering/platten/roastbeef-384.webp";
import kaese from "@/assets/catering/platten/kaeseplatte.webp";
import kaese384 from "@/assets/catering/platten/kaeseplatte-384.webp";
import lasagna from "@/assets/catering/auflauf/lasagna.webp";
import lasagna384 from "@/assets/catering/auflauf/lasagna-384.webp";
import parmigiana from "@/assets/catering/auflauf/parmigiana.webp";
import parmigiana384 from "@/assets/catering/auflauf/parmigiana-384.webp";
import pollo from "@/assets/catering/auflauf/pollo-cacciatora.webp";
import pollo384 from "@/assets/catering/auflauf/pollo-cacciatora-384.webp";
import insalate from "@/assets/catering/platten/insalate-stagione.webp";
import insalate384 from "@/assets/catering/platten/insalate-stagione-384.webp";
import grillgemuese from "@/assets/catering/fingerfood/grillgemuese.webp";
import grillgemuese384 from "@/assets/catering/fingerfood/grillgemuese-384.webp";
import spezzatino from "@/assets/catering/auflauf/spezzatino.webp";
import spezzatino384 from "@/assets/catering/auflauf/spezzatino-384.webp";
import pizzaHero from "@/assets/catering/pizze/hero-pizza.webp";
import pizzaHero640 from "@/assets/catering/pizze/hero-pizza-640.webp";
// Hero, Buffets, Event-Pakete
import lieferung from "@/assets/catering-lieferservice-muenchen-storia.webp";
import lieferung640 from "@/assets/catering-lieferservice-muenchen-storia-640.webp";
import flyingBuffet from "@/assets/catering/flying-buffet/hero.webp";
import flyingBuffet640 from "@/assets/catering/flying-buffet/hero-640.webp";
import festmenus from "@/assets/catering/festmenus/hero.webp";
import festmenus640 from "@/assets/catering/festmenus/hero-640.webp";
import sommerfest from "@/assets/events/sommerfest-firmenfeier-catering-muenchen.webp";
import sommerfest640 from "@/assets/events/sommerfest-firmenfeier-catering-muenchen-640.webp";
import cocktails from "@/assets/events/cocktails-aperitivo.webp";
import cocktails640 from "@/assets/events/cocktails-aperitivo-640.webp";
import ravioliDinner from "@/assets/events/ravioli-dinner.webp";
import ravioliDinner640 from "@/assets/events/ravioli-dinner-640.webp";
import firmenfeier from "@/assets/events/firmenfeier-catering-muenchen-storia.webp";
import firmenfeier640 from "@/assets/events/firmenfeier-catering-muenchen-storia-640.webp";
import weinservice from "@/assets/weinservice.webp";
import weinservice640 from "@/assets/weinservice-640.webp";

export type Lang = "de" | "en";

export interface ImageSet {
  src: string;
  width: number;
  height: number;
  /** Kleinere Variante für srcSet (gleiches Seitenverhältnis). */
  small: { src: string; width: number };
}

const img = (
  src: string,
  width: number,
  height: number,
  smallSrc: string,
  smallWidth: number,
): ImageSet => ({ src, width, height, small: { src: smallSrc, width: smallWidth } });

export const IMAGES = {
  hero: img(lieferung, 1200, 634, lieferung640, 640),
  burratina: img(burratina, 768, 768, burratina384, 384),
  caponata: img(caponata, 768, 768, caponata384, 384),
  avocado: img(avocado, 768, 768, avocado384, 384),
  tiramisu: img(tiramisu, 768, 768, tiramisu384, 384),
  bruschette: img(bruschette, 768, 768, bruschette384, 384),
  vitello: img(vitello, 768, 768, vitello384, 384),
  roastbeef: img(roastbeef, 768, 768, roastbeef384, 384),
  kaese: img(kaese, 768, 768, kaese384, 384),
  lasagna: img(lasagna, 579, 579, lasagna384, 384),
  parmigiana: img(parmigiana, 768, 768, parmigiana384, 384),
  pollo: img(pollo, 768, 768, pollo384, 384),
  insalate: img(insalate, 768, 768, insalate384, 384),
  grillgemuese: img(grillgemuese, 768, 768, grillgemuese384, 384),
  spezzatino: img(spezzatino, 768, 768, spezzatino384, 384),
  pizza: img(pizzaHero, 1010, 568, pizzaHero640, 640),
  flyingBuffet: img(flyingBuffet, 1280, 720, flyingBuffet640, 640),
  festmenus: img(festmenus, 1920, 1080, festmenus640, 640),
  sommerfest: img(sommerfest, 1920, 1054, sommerfest640, 640),
  cocktails: img(cocktails, 1581, 1920, cocktails640, 640),
  ravioliDinner: img(ravioliDinner, 1000, 667, ravioliDinner640, 640),
  firmenfeier: img(firmenfeier, 1012, 565, firmenfeier640, 640),
  weinservice: img(weinservice, 1000, 667, weinservice640, 640),
} as const;

// ---------------------------------------------------------------------------
// Formatierung
// ---------------------------------------------------------------------------

/** 59 → „59 €“ / „€59“, 7.5 → „7,50 €“ / „€7.50“. */
export const formatEuro = (value: number, lang: Lang): string => {
  const digits = Number.isInteger(value) ? 0 : 2;
  if (lang === "de") {
    return `${value.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: 2 })} €`;
  }
  return `€${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;
};

// ---------------------------------------------------------------------------
// Produkte aus der Shop-Karte
// ---------------------------------------------------------------------------

export type ProductKind = "fingerfood" | "platter" | "oven" | "dessert";

interface ProductPick {
  id: string;
  kind: ProductKind;
  image: ImageSet;
}

export interface OfficeProduct {
  id: string;
  kind: ProductKind;
  name: string;
  price: number;
  /** Portionsangabe aus den Daten (`serving_info`, bei EN `serving_info_en`). */
  serving: string | null;
  /** Mindestmenge aus den Daten (`min_order`, bei EN `min_order_en`). */
  minOrder: string | null;
  image: ImageSet;
  shopRoute: RouteKey;
}

const SHOP_ROUTE: Record<ProductKind, RouteKey> = {
  fingerfood: "catering.fingerfood",
  platter: "catering.platters",
  oven: "catering.casseroles",
  dessert: "catering.desserts",
};

// IDs aus static-menus.json (Stand 02.01.2027, Live-Abzug)
const PICKS = {
  burratina: { id: "d6bd1f79-5554-4c40-9ab1-ecc4574cb977", kind: "fingerfood", image: IMAGES.burratina },
  caponata: { id: "1073b0cd-2484-467a-afbb-0121cc05473a", kind: "fingerfood", image: IMAGES.caponata },
  avocado: { id: "6b1a8314-3a87-49be-ba64-99aac4139c8c", kind: "fingerfood", image: IMAGES.avocado },
  tiramisu: { id: "da853c3b-b783-4d48-abef-6b2c236b9a37", kind: "dessert", image: IMAGES.tiramisu },
  bruschette: { id: "8802896f-bad6-4484-a336-a79d6eed9173", kind: "platter", image: IMAGES.bruschette },
  vitello: { id: "38b6808d-7c1a-46d9-94d1-be5259a4723b", kind: "platter", image: IMAGES.vitello },
  roastbeef: { id: "40eefe0d-d90b-409e-946d-a018c64397f4", kind: "platter", image: IMAGES.roastbeef },
  kaese: { id: "897f745d-b1e9-4303-91d6-9306def4ca46", kind: "platter", image: IMAGES.kaese },
  lasagna: { id: "21cb3cb9-b558-42af-b78a-bd09377e9a83", kind: "oven", image: IMAGES.lasagna },
  parmigiana: { id: "00356626-bbe1-449c-87de-b258cf8660e2", kind: "oven", image: IMAGES.parmigiana },
  pollo: { id: "05125223-17fa-44b6-955b-32c583f4ccd4", kind: "oven", image: IMAGES.pollo },
} satisfies Record<string, ProductPick>;

const menus = staticMenusData as unknown as CateringMenu[];

const allItems: CateringMenuItem[] = menus.flatMap((menu) =>
  menu.categories.flatMap((category) =>
    category.items.filter((item) => {
      const record = item as CateringMenuItem & { deleted_at?: string | null; archived_at?: string | null };
      return !record.deleted_at && !record.archived_at;
    }),
  ),
);

const resolveProduct = (pick: ProductPick, lang: Lang): OfficeProduct | null => {
  const item = allItems.find((candidate) => candidate.id === pick.id);
  if (!item || item.price === null || item.price <= 0) return null;
  return {
    id: item.id,
    kind: pick.kind,
    name: lang === "en" && item.name_en ? item.name_en : item.name,
    price: item.price,
    serving: (lang === "en" && item.serving_info_en ? item.serving_info_en : item.serving_info) || null,
    minOrder: (lang === "en" && item.min_order_en ? item.min_order_en : item.min_order) || null,
    image: pick.image,
    shopRoute: SHOP_ROUTE[pick.kind],
  };
};

const resolveAll = (picks: ProductPick[], lang: Lang): OfficeProduct[] =>
  picks.map((pick) => resolveProduct(pick, lang)).filter((p): p is OfficeProduct => p !== null);

const minPriceOf = (slug: string): number | null => {
  const prices = menus
    .filter((menu) => menu.slug === slug)
    .flatMap((menu) => menu.categories.flatMap((category) => category.items))
    .map((item) => item.price)
    .filter((price): price is number => typeof price === "number" && price > 0);
  return prices.length > 0 ? Math.min(...prices) : null;
};

export interface OfficeGroup {
  id: string;
  /** Anzeige der Gruppengröße, z. B. „4–8“. */
  size: string;
  products: OfficeProduct[];
  /** Beispielkombination mit Summe (nur Produkte, die je für 6–8 Personen gedacht sind). */
  combo: { names: string[]; total: number } | null;
}

export const getOfficeGroups = (lang: Lang): OfficeGroup[] => {
  const small = resolveAll([PICKS.burratina, PICKS.caponata, PICKS.avocado, PICKS.tiramisu], lang);
  const ten = resolveAll([PICKS.bruschette, PICKS.vitello, PICKS.lasagna, PICKS.parmigiana], lang);
  const twenty = resolveAll([PICKS.roastbeef, PICKS.kaese, PICKS.pollo], lang);

  // Beispiel für ca. 10 Personen: eine Platte plus ein Ofengericht, je „Ideal für 6–8 Personen“
  const vitelloPick = ten.find((p) => p.id === PICKS.vitello.id);
  const lasagnaPick = ten.find((p) => p.id === PICKS.lasagna.id);
  const combo =
    vitelloPick && lasagnaPick
      ? { names: [vitelloPick.name, lasagnaPick.name], total: vitelloPick.price + lasagnaPick.price }
      : null;

  return [
    { id: "gruppe-4-8", size: "4–8", products: small, combo: null },
    { id: "gruppe-10", size: lang === "de" ? "ca. 10" : "about 10", products: ten, combo },
    { id: "gruppe-20", size: lang === "de" ? "ca. 20" : "about 20", products: twenty, combo: null },
    { id: "gruppe-50", size: lang === "de" ? "ab 50" : "50+", products: [], combo: null },
  ];
};

/** Tiles „Büro-Catering-Formate“ (Bilder aus dem Shop-Bestand). */
export const FORMAT_IMAGES = {
  teamLunch: IMAGES.insalate,
  meeting: IMAGES.grillgemuese,
  pizza: IMAGES.pizza,
  warm: IMAGES.spezzatino,
} as const;

export interface PriceFloor {
  platter: number | null;
  oven: number | null;
  dessert: number | null;
}

/** Günstigster Preis je Kategorie aus den Daten („Platten ab 35 €“, „Ofengerichte ab 72 €“, „Desserts ab 5,50 €“). */
export const getPriceFloor = (): PriceFloor => ({
  platter: minPriceOf("buffet-platten"),
  oven: minPriceOf("buffet-auflauf"),
  dessert: minPriceOf("desserts"),
});

// ---------------------------------------------------------------------------
// Buffets (pro Person) und Event-Pakete im STORIA
// ---------------------------------------------------------------------------

export const BUFFET_GUESTS_EXAMPLE = 20;

export interface OfficeBuffet {
  id: string;
  name: { de: string; en: string };
  items: number;
  pricePerPerson: number;
  image: ImageSet;
  alt: { de: string; en: string };
}

/** Quelle: src/pages/seo/CateringPreiseMuenchen.tsx (priceCategories), docs/seo-strategy.md, public/llms.txt. */
export const OFFICE_BUFFETS: OfficeBuffet[] = [
  {
    id: "classico",
    name: { de: "Buffet Classico Italiano", en: "Buffet Classico Italiano" },
    items: 10,
    pricePerPerson: 65,
    image: IMAGES.flyingBuffet,
    alt: {
      de: "Angerichtete Teller und Weingläser bei einem Catering von STORIA in München",
      en: "Plated dishes and wine glasses at a STORIA catering in Munich",
    },
  },
  {
    id: "storia",
    name: { de: "STORIA – Italian Catering Buffet", en: "STORIA – Italian Catering Buffet" },
    items: 13,
    pricePerPerson: 85,
    image: IMAGES.festmenus,
    alt: {
      de: "Festlich gedeckter Tisch mit Tellern und Gläsern bei STORIA München",
      en: "Festively laid table with plates and glasses at STORIA Munich",
    },
  },
  {
    id: "premium",
    name: { de: "Premium STORIA – Italian Catering Buffet", en: "Premium STORIA – Italian Catering Buffet" },
    items: 20,
    pricePerPerson: 110,
    image: IMAGES.sommerfest,
    alt: {
      de: "Servicekräfte reichen Fingerfood an Stehtischen mit Blumenschmuck bei einem STORIA-Empfang",
      en: "Staff serving finger food at bistro tables with flowers at a STORIA reception",
    },
  },
];

interface EventPackageRow {
  id: string;
  name: string;
  name_en: string | null;
  price: number;
  price_per_person: boolean | null;
  min_guests: number | null;
  max_guests: number | null;
}

interface EventPackagePick {
  id: string;
  image: ImageSet;
  alt: { de: string; en: string };
  /**
   * Texte gespiegelt aus der Paketdefinition (Tabelle `packages`, Felder `description`/`includes`); Preis, Gästespanne und
   * Name kommen live aus `static-packages.json`. EN ist Übersetzung der DB-Texte (die Tabelle hat kein includes_en).
   */
  summary: { de: string; en: string };
  highlights: { de: string[]; en: string[] };
}

const EVENT_PACKAGE_PICKS: EventPackagePick[] = [
  {
    id: "f7db9e2e-5584-4718-9e66-757c38da338d", // Network-Aperitivo
    image: IMAGES.cocktails,
    alt: {
      de: "Zwei Aperitivo-Cocktails, Mimosa und Erdbeer-Drink, im Ristorante STORIA",
      en: "Two aperitivo cocktails, a mimosa and a strawberry drink, at Ristorante STORIA",
    },
    summary: {
      de: "Steh- oder Mixed-Event im Bar- & Open-Kitchen-Bereich",
      en: "Standing or mixed event in our Bar & Open-Kitchen area",
    },
    highlights: {
      de: ["Italienisches Fingerfood", "Live-Pasta-Station", "Weine & Cocktails"],
      en: ["Italian finger food", "Live pasta station", "Wines & cocktails"],
    },
  },
  {
    id: "7a742eb5-8a65-4a9b-bdf3-c68394e5f20f", // Business Dinner
    image: IMAGES.ravioliDinner,
    alt: {
      de: "Handgemachte Ravioli werden am Teller mit Tomatensauce angerichtet",
      en: "Handmade ravioli being finished with tomato sauce at the plate",
    },
    summary: {
      de: "Business Dinner im Restaurant: 3-Gänge-Menü mit Getränken",
      en: "Business dinner at the restaurant: 3-course menu with drinks",
    },
    highlights: {
      de: [
        "Burrata & Parma, Kalbsrückenmedaillons & Marsala, Panna Cotta",
        "Je Gang ein Glas korrespondierender Wein (0,1 l)",
        "Mineralwasser sowie Kaffee- und Espressospezialitäten",
      ],
      en: [
        "Burrata & Parma, veal medallions & Marsala, panna cotta",
        "One glass of matching wine per course (0.1 l)",
        "Mineral water plus coffee and espresso specialities",
      ],
    },
  },
  {
    id: "0cb41908-05e3-4289-8f4f-c7062ed2e440", // Business Dinner – Exclusive
    image: IMAGES.firmenfeier,
    alt: {
      de: "Festlich gedeckte Tische mit Kerzen und Weinregal im Ristorante STORIA",
      en: "Festively laid tables with candles and a wine shelf at Ristorante STORIA",
    },
    summary: {
      de: "Exklusives Dinner im Private Room",
      en: "Exclusive dinner in our Private Room",
    },
    highlights: {
      de: ["Welcome-Aperitivo", "Vorspeisenplatte", "Hauptgang", "Hausgemachtes Dessert", "Wein, Wasser & Kaffee"],
      en: ["Welcome aperitivo", "Starter platter", "Main course", "Homemade dessert", "Wine, water & coffee"],
    },
  },
];

export interface OfficeEventPackage {
  id: string;
  name: string;
  pricePerPerson: number;
  minGuests: number | null;
  maxGuests: number | null;
  summary: string;
  highlights: string[];
  image: ImageSet;
  alt: string;
}

const packageRows = staticPackagesData as unknown as EventPackageRow[];

export const getOfficeEventPackages = (lang: Lang): OfficeEventPackage[] =>
  EVENT_PACKAGE_PICKS.flatMap((pick) => {
    const row = packageRows.find((candidate) => candidate.id === pick.id);
    if (!row || !row.price_per_person || row.price <= 0) return [];
    const name = (lang === "en" && row.name_en ? row.name_en : row.name).trim();
    return [
      {
        id: row.id,
        name,
        pricePerPerson: row.price,
        minGuests: row.min_guests,
        maxGuests: row.max_guests,
        summary: pick.summary[lang],
        highlights: pick.highlights[lang],
        image: pick.image,
        alt: pick.alt[lang],
      },
    ];
  });
