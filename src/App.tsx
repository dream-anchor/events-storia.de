import { lazy, Suspense, type ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { CookieConsentProvider } from "@/contexts/CookieConsentContext";
import { CartProvider } from "@/contexts/CartContext";
import { PriceDisplayProvider } from "@/contexts/PriceDisplayContext";
import { CustomerAuthProvider } from "@/contexts/CustomerAuthContext";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import GeschenkKoerbe from "./pages/catering/GeschenkKoerbe";
import { AdminAuthGuard } from "./components/admin/AdminAuthGuard";
import { AdminLoader } from "./components/admin/AdminLoader";
import FloatingActions from "./components/FloatingActions";
import MobileStickyActionBar from "./components/MobileStickyActionBar";
import GoogleAnalytics from "./components/GoogleAnalytics";
import MicrosoftClarity from "./components/MicrosoftClarity";
import CookieBanner from "./components/CookieBanner";
import CookieSettingsButton from "./components/CookieSettingsButton";
import ScrollToTop from "./components/ScrollToTop";
import CartButton from "./components/cart/CartButton";
import CartSheet from "./components/cart/CartSheet";
import { usePrerenderReady } from "./hooks/usePrerenderReady";
import StickyCartPanel from "./components/cart/StickyCartPanel";
import MaestroInquiryBridge from "./components/maestro/MaestroInquiryBridge";

// Lazy-loaded routes (Code Splitting)
const PublicOffer = lazy(() => import("./pages/PublicOffer"));
const RefineAdminApp = lazy(() => import("./pages/RefineAdmin").then(m => ({ default: m.RefineAdminApp })));
const AdminLogin = lazy(() => import("./pages/AdminLogin"));
const Checkout = lazy(() => import("./pages/Checkout"));
const CustomerAuth = lazy(() => import("./pages/CustomerAuth"));
const CustomerProfile = lazy(() => import("./pages/CustomerProfile"));
const OrderSuccess = lazy(() => import("./pages/OrderSuccess"));
const PasswordReset = lazy(() => import("./pages/PasswordReset"));
const FAQ = lazy(() => import("./pages/FAQ"));
const Kontakt = lazy(() => import("./pages/Kontakt"));
const Anfrage = lazy(() => import("./pages/Anfrage"));
const Restzahlung = lazy(() => import("./pages/Restzahlung"));
const Gutschein = lazy(() => import("./pages/Gutschein"));
const GutscheinDanke = lazy(() => import("./pages/GutscheinDanke"));
const GiftOrderRedirect = lazy(() => import("./pages/GiftOrderRedirect"));
const GiftThanks = lazy(() => import("./pages/GiftThanks"));
const GiftConfirm = lazy(() => import("./pages/GiftConfirm"));
const Danke = lazy(() => import("./pages/Danke"));
const EventPaymentResult = lazy(() => import("./pages/EventPaymentResult"));

// Legal Pages (lazy)
const Impressum = lazy(() => import("./pages/Impressum"));
const Datenschutz = lazy(() => import("./pages/Datenschutz"));
const CookieRichtlinie = lazy(() => import("./pages/CookieRichtlinie"));
const AGB = lazy(() => import("./pages/AGB"));
const Widerrufsbelehrung = lazy(() => import("./pages/Widerrufsbelehrung"));
const VertragWiderrufen = lazy(() => import("./pages/VertragWiderrufen"));
const Lebensmittelhinweise = lazy(() => import("./pages/Lebensmittelhinweise"));

/** Renders frontend-only global components (cart, cookie banner, etc.) only on non-admin routes */
const FrontendGlobals = () => {
  const location = useLocation();

  // Admin-Routen: keine Frontend-Globals
  if (location.pathname.startsWith('/admin')) return null;

  // Public-Offer-Routen: KEIN Warenkorb/CartPanel — der Warenkorb gehört
  // zum Catering-Shop, nicht zum Event-Angebot. Wenn ein Kunde parallel etwas
  // im Shop hatte, soll das hier nicht angezeigt werden (verwirrt: zeigt
  // fremde Daten die nichts mit dem Angebot zu tun haben).
  const isOfferRoute =
    location.pathname.startsWith('/offer/') ||
    location.pathname.startsWith('/ihr-angebot/') ||
    location.pathname.startsWith('/your-offer/') ||
    location.pathname.startsWith('/restzahlung/') ||
    location.pathname.startsWith('/en/balance-payment/');

  if (isOfferRoute) {
    return (
      <>
        {/* Nur die wirklich globalen Elemente — kein Warenkorb */}
        <GoogleAnalytics />
        <MicrosoftClarity />
        <MaestroInquiryBridge />
        <CookieBanner />
        <CookieSettingsButton />
      </>
    );
  }

  return (
    <>
      <GoogleAnalytics />
      <MicrosoftClarity />
      <MaestroInquiryBridge />
      <FloatingActions />
      <MobileStickyActionBar />
      <CartButton />
      <StickyCartPanel />
      <CartSheet />
      <CookieBanner />
      <CookieSettingsButton />
    </>
  );
};

/**
 * Customer auth is only needed on public/customer pages.
 * Keeping it away from /admin prevents competing auth session checks during
 * Maestro login and avoids Supabase auth-client deadlocks on redirects.
 */
const CustomerAuthScope = ({ children }: { children: ReactNode }) => {
  const location = useLocation();

  if (location.pathname.startsWith('/admin')) {
    return <>{children}</>;
  }

  return <CustomerAuthProvider>{children}</CustomerAuthProvider>;
};

// Catering Pages (lazy)
const BuffetFingerfood = lazy(() => import("./pages/catering/BuffetFingerfood"));
const BuffetPlatten = lazy(() => import("./pages/catering/BuffetPlatten"));
const BuffetAuflauf = lazy(() => import("./pages/catering/BuffetAuflauf"));
const PizzeNapoletane = lazy(() => import("./pages/catering/PizzeNapoletane"));
const Desserts = lazy(() => import("./pages/catering/Desserts"));
const EventsImStoria = lazy(() => import("./pages/catering/EventsImStoria"));

// SEO Landing Pages (lazy)
const ItalienischesCateringMuenchen = lazy(() => import("./pages/seo/ItalienischesCateringMuenchen"));
const FirmenfeierCateringMuenchen = lazy(() => import("./pages/seo/FirmenfeierCateringMuenchen"));
const WeihnachtsfeierCateringMuenchen = lazy(() => import("./pages/seo/WeihnachtsfeierCateringMuenchen"));
const PizzaCateringMuenchen = lazy(() => import("./pages/seo/PizzaCateringMuenchen"));
const BueroCateringMuenchen = lazy(() => import("./pages/seo/BueroCateringMuenchen"));
const FingerfoodCateringMuenchen = lazy(() => import("./pages/seo/FingerfoodCateringMuenchen"));
const CateringPreiseMuenchen = lazy(() => import("./pages/seo/CateringPreiseMuenchen"));
const HochzeitCateringMuenchen = lazy(() => import("./pages/seo/HochzeitCateringMuenchen"));
const GeburtstagCateringMuenchen = lazy(() => import("./pages/seo/GeburtstagCateringMuenchen"));
const PartyserviceMuenchen = lazy(() => import("./pages/seo/PartyserviceMuenchen"));
const CateringLieferserviceMuenchen = lazy(() => import("./pages/seo/CateringLieferserviceMuenchen"));
const MesseCateringMuenchen = lazy(() => import("./pages/seo/MesseCateringMuenchen"));

const queryClient = new QueryClient();

// App component with all providers and contexts
const App = () => {
  // SSG: Signal to prerenderer that the page is ready for capture
  usePrerenderReady();

  return (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <PriceDisplayProvider>
        <CookieConsentProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <LanguageProvider>
                <CartProvider>
                  <CustomerAuthScope>
                    <ScrollToTop />
                    <FrontendGlobals />
                    <Suspense fallback={<div className="min-h-screen" />}>
                  <Routes>
                    {/* === German Routes (no prefix) === */}
                    <Route path="/" element={<Index />} />
                    <Route path="/kontakt" element={<Kontakt />} />
                    {/* PRIO-1-Notfall-Korrektur (20.08.2026): Original-Seite aus der Git-Historie
                        (vor Commit 491e2d56, Entfernung als "verwaist" am 29.06.2026) 1:1
                        wiederhergestellt - eigenständige SEO-Landingpage, keine Kopie von /kontakt.
                        Einziger Unterschied zum Original: der alte mehrstufige Funnel im FunnelSlot
                        wurde durch das aktuelle MAESTRO-Widget ersetzt, Layout sonst unverändert. */}
                    <Route path="/anfrage" element={<Anfrage />} />

                    {/* Catering */}
                    <Route path="/catering/buffet-fingerfood" element={<BuffetFingerfood />} />
                    <Route path="/catering/buffet-platten" element={<BuffetPlatten />} />
                    <Route path="/catering/buffet-auflauf" element={<BuffetAuflauf />} />
                    <Route path="/catering/pizze-napoletane" element={<PizzeNapoletane />} />
                    <Route path="/catering/desserts" element={<Desserts />} />
                    <Route path="/catering/geschenkkoerbe" element={<GeschenkKoerbe />} />
                    <Route path="/events" element={<EventsImStoria />} />
                    {/* Redirects for old URLs */}
                    <Route path="/catering/flying-buffet" element={<EventsImStoria />} />
                    <Route path="/catering/festmenus" element={<EventsImStoria />} />

                    {/* Checkout & Account */}
                    <Route path="/checkout" element={<Checkout />} />
                    <Route path="/login" element={<CustomerAuth />} />
                    <Route path="/konto" element={<CustomerProfile />} />
                    <Route path="/konto/passwort-reset" element={<PasswordReset />} />
                    <Route path="/konto/bestellung-erfolgreich" element={<OrderSuccess />} />

                    {/* Public Offer */}
                    <Route path="/offer/:id" element={<PublicOffer />} />
                    <Route path="/ihr-angebot/:slug" element={<PublicOffer />} />

                    {/* Balance Payment */}
                    <Route path="/restzahlung/:slug" element={<Restzahlung />} />
                    <Route path="/en/balance-payment/:slug" element={<Restzahlung />} />

                    {/* Gutschein / Voucher */}
                    {/* MAESTRO Anfrage — Danke-Seite */}
                    <Route path="/danke" element={<Danke />} />
                    <Route path="/en/thank-you" element={<Danke />} />
                    {/* Rücksprung Event-Zahlungslink (create-event-payment-session) */}
                    <Route path="/payment/success" element={<EventPaymentResult status="success" />} />
                    <Route path="/payment/cancelled" element={<EventPaymentResult status="cancelled" />} />

                    <Route path="/gutschein" element={<Gutschein />} />
                    <Route path="/gutschein/danke" element={<GutscheinDanke />} />
                    <Route path="/en/voucher" element={<Gutschein />} />
                    <Route path="/en/voucher/thanks" element={<GutscheinDanke />} />

                    {/* Geschenkkörbe: Kategorie-Seite /catering/geschenkkoerbe; alte Korb-Shop-URLs leiten um (noindex; Landingpage liegt auf ristorantestoria.de) */}
                    <Route path="/geschenkkoerbe" element={<Navigate to="/catering/geschenkkoerbe/" replace />} />
                    <Route path="/geschenkkoerbe/bestellung" element={<GiftOrderRedirect />} />
                    <Route path="/geschenkkoerbe/danke" element={<GiftThanks />} />
                    <Route path="/geschenkkoerbe/bestaetigen" element={<GiftConfirm />} />
                    <Route path="/en/geschenkkoerbe" element={<Navigate to="/en/catering/gift-baskets/" replace />} />
                    <Route path="/en/geschenkkoerbe/bestellung" element={<GiftOrderRedirect />} />
                    <Route path="/en/geschenkkoerbe/danke" element={<GiftThanks />} />
                    <Route path="/en/geschenkkoerbe/bestaetigen" element={<GiftConfirm />} />

                    {/* Legal */}
                    <Route path="/impressum" element={<Impressum />} />
                    <Route path="/datenschutz" element={<Datenschutz />} />
                    <Route path="/cookie-richtlinie" element={<CookieRichtlinie />} />
                    <Route path="/agb" element={<AGB />} />
                    {/* AGB Gutscheine = AGB Teil E; Haftungsausschluss/Zahlungsinformationen entfallen (Server-301 in public/.htaccess) */}
                    <Route path="/agb-gutscheine" element={<Navigate to="/agb/#paragraf-28" replace />} />
                    {/* Frühere Einzel-AGB → einheitliche AGB (Server-301 in public/.htaccess) */}
                    <Route path="/agb-restaurant" element={<Navigate to="/agb/" replace />} />
                    <Route path="/agb-catering" element={<Navigate to="/agb/" replace />} />
                    <Route path="/agb-veranstaltungen" element={<Navigate to="/agb/" replace />} />
                    <Route path="/widerrufsbelehrung" element={<Widerrufsbelehrung />} />
                    <Route path="/vertrag-widerrufen" element={<VertragWiderrufen />} />
                    <Route path="/zahlungsinformationen" element={<Navigate to="/agb/#paragraf-4" replace />} />
                    <Route path="/lebensmittelhinweise" element={<Lebensmittelhinweise />} />
                    <Route path="/haftungsausschluss" element={<Navigate to="/impressum/" replace />} />
                    <Route path="/faq-catering-muenchen" element={<FAQ />} />

                    {/* SEO Landing Pages DE */}
                    <Route path="/italienisches-catering-muenchen" element={<ItalienischesCateringMuenchen />} />
                    <Route path="/firmenfeier-catering-muenchen" element={<FirmenfeierCateringMuenchen />} />
                    <Route path="/weihnachtsfeier-catering-muenchen" element={<WeihnachtsfeierCateringMuenchen />} />
                    <Route path="/pizza-catering-muenchen" element={<PizzaCateringMuenchen />} />
                    <Route path="/buero-catering-muenchen" element={<BueroCateringMuenchen />} />
                    <Route path="/fingerfood-catering-muenchen" element={<FingerfoodCateringMuenchen />} />
                    <Route path="/catering-preise-muenchen" element={<CateringPreiseMuenchen />} />
                    <Route path="/hochzeit-catering-muenchen" element={<HochzeitCateringMuenchen />} />
                    <Route path="/geburtstag-catering-muenchen" element={<GeburtstagCateringMuenchen />} />
                    <Route path="/partyservice-muenchen" element={<PartyserviceMuenchen />} />
                    <Route path="/catering-lieferservice-muenchen" element={<CateringLieferserviceMuenchen />} />
                    <Route path="/messe-catering-muenchen" element={<MesseCateringMuenchen />} />

                    {/* === English Routes (/en/ prefix) === */}
                    <Route path="/en" element={<Index />} />
                    <Route path="/en/contact" element={<Kontakt />} />

                    {/* Catering EN */}
                    <Route path="/en/catering/finger-food-buffet" element={<BuffetFingerfood />} />
                    <Route path="/en/catering/platters-sharing" element={<BuffetPlatten />} />
                    <Route path="/en/catering/hot-dishes" element={<BuffetAuflauf />} />
                    <Route path="/en/catering/pizza-napoletana" element={<PizzeNapoletane />} />
                    <Route path="/en/catering/desserts" element={<Desserts />} />
                    <Route path="/en/catering/gift-baskets" element={<GeschenkKoerbe />} />
                    <Route path="/en/events" element={<EventsImStoria />} />

                    {/* Checkout & Account EN */}
                    <Route path="/en/checkout" element={<Checkout />} />
                    <Route path="/en/login" element={<CustomerAuth />} />
                    <Route path="/en/account" element={<CustomerProfile />} />
                    <Route path="/en/account/password-reset" element={<PasswordReset />} />
                    <Route path="/en/account/order-success" element={<OrderSuccess />} />

                    {/* Public Offer EN */}
                    <Route path="/en/offer/:id" element={<PublicOffer />} />
                    <Route path="/en/your-offer/:slug" element={<PublicOffer />} />

                    {/* Legal EN */}
                    <Route path="/en/imprint" element={<Impressum />} />
                    <Route path="/en/privacy" element={<Datenschutz />} />
                    <Route path="/en/cookie-policy" element={<CookieRichtlinie />} />
                    <Route path="/en/terms" element={<AGB />} />
                    <Route path="/en/voucher-terms" element={<Navigate to="/agb/#paragraf-28" replace />} />
                    <Route path="/en/restaurant-terms" element={<Navigate to="/en/terms/" replace />} />
                    <Route path="/en/catering-terms" element={<Navigate to="/en/terms/" replace />} />
                    <Route path="/en/cancellation-policy" element={<Widerrufsbelehrung />} />
                    <Route path="/en/withdraw-contract" element={<VertragWiderrufen />} />
                    <Route path="/en/payment-information" element={<Navigate to="/agb/#paragraf-4" replace />} />
                    <Route path="/en/food-information" element={<Lebensmittelhinweise />} />
                    <Route path="/en/disclaimer" element={<Navigate to="/en/imprint/" replace />} />
                    <Route path="/en/catering-faq-munich" element={<FAQ />} />

                    {/* SEO Landing Pages EN */}
                    <Route path="/en/italian-catering-munich" element={<ItalienischesCateringMuenchen />} />
                    <Route path="/en/corporate-event-catering-munich" element={<FirmenfeierCateringMuenchen />} />
                    <Route path="/en/christmas-party-catering-munich" element={<WeihnachtsfeierCateringMuenchen />} />
                    <Route path="/en/pizza-catering-munich" element={<PizzaCateringMuenchen />} />
                    <Route path="/en/office-catering-munich" element={<BueroCateringMuenchen />} />
                    <Route path="/en/fingerfood-catering-munich" element={<FingerfoodCateringMuenchen />} />
                    <Route path="/en/catering-prices-munich" element={<CateringPreiseMuenchen />} />
                    <Route path="/en/wedding-catering-munich" element={<HochzeitCateringMuenchen />} />
                    <Route path="/en/birthday-catering-munich" element={<GeburtstagCateringMuenchen />} />
                    <Route path="/en/party-service-munich" element={<PartyserviceMuenchen />} />
                    <Route path="/en/catering-delivery-service-munich" element={<CateringLieferserviceMuenchen />} />
                    <Route path="/en/trade-fair-catering-munich" element={<MesseCateringMuenchen />} />

                    {/* === Admin (language-neutral) === */}
                    <Route
                      path="/admin/login"
                      element={
                        <Suspense fallback={<AdminLoader timeoutMs={0} />}>
                          <AdminLogin />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/admin/*"
                      element={
                        <AdminAuthGuard>
                          <Suspense fallback={<AdminLoader />}>
                            <RefineAdminApp />
                          </Suspense>
                        </AdminAuthGuard>
                      }
                    />

                    <Route path="*" element={<NotFound />} />
                  </Routes>
                    </Suspense>
                  </CustomerAuthScope>
                </CartProvider>
              </LanguageProvider>
            </BrowserRouter>
        </CookieConsentProvider>
      </PriceDisplayProvider>
    </TooltipProvider>
  </QueryClientProvider>
  );
};

export default App;
