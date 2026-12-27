import { useState, useEffect } from "react";
import { Phone, Copy, Check, MessageCircle } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

const FloatingActions = () => {
  const [isVisible, setIsVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const isMobile = useIsMobile();
  const { t, language } = useLanguage();
  const location = useLocation();

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      const windowHeight = window.innerHeight;
      const documentHeight = document.documentElement.scrollHeight;
      
      // Sichtbar wenn gescrollt > 100px
      const hasScrolled = scrollY > 100;
      
      // Am Footer wenn ganz unten (50px Puffer)
      const nearBottom = scrollY + windowHeight >= documentHeight - 50;
      
      setIsVisible(hasScrolled && !nearBottom);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const copyToClipboard = async () => {
    await navigator.clipboard.writeText("+49 89 51519696");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Nicht auf Admin-, Checkout- oder Public-Offer-Seiten anzeigen
  if (location.pathname.startsWith('/admin')) return null;
  if (location.pathname === '/checkout') return null;
  if (location.pathname.startsWith('/offer/')) return null;

  // Mobile: Floating-Buttons sind ausgeblendet — die globale
  // MobileStickyActionBar übernimmt dort die dauerpräsenten CTAs.
  // Desktop-Verhalten bleibt unverändert.
  if (isMobile) return null;

  if (!isVisible) return null;

  const buttonClasses = "bg-white hover:bg-gray-50 text-primary border-2 border-primary/20 rounded-2xl px-5 py-3 shadow-xl transition-all hover:scale-105 flex flex-col items-center gap-1";

  return (
    <div className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom,1.5rem))] right-6 z-50 flex flex-col gap-3 animate-fade-in">
      {/* Telefon Button */}
      {isMobile ? (
        <a
          href="tel:+498951519696"
          className={buttonClasses}
        >
          <Phone className="h-5 w-5" />
          <span className="text-sm font-semibold">{t.floatingActions.call}</span>
        </a>
      ) : (
        <Popover>
          <PopoverTrigger asChild>
            <button className={buttonClasses}>
              <Phone className="h-5 w-5" />
              <span className="text-sm font-semibold">{t.floatingActions.call}</span>
            </button>
          </PopoverTrigger>
          <PopoverContent side="left" className="w-auto p-3">
            <div className="flex items-center gap-3">
              <span className="font-medium whitespace-nowrap">+49 89 51519696</span>
              <Button
                size="sm"
                variant="outline"
                onClick={copyToClipboard}
                className="h-8 px-2"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-green-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      )}

      {/* WhatsApp Button */}
      <a
        href={language === 'en' ? "https://wa.me/491636033912?text=Hello%2C%20I%20am%20planning%20an%20event%20and%20have%20an%20enquiry%20for%20STORIA.%20Thank%20you!" : "https://wa.me/491636033912?text=Hallo%2C%20ich%20plane%20ein%20Event%20und%20habe%20eine%20Anfrage%20an%20das%20STORIA.%20Vielen%20Dank!"}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClasses}
      >
        <MessageCircle className="h-5 w-5" />
        <span className="text-sm font-semibold">WhatsApp</span>
      </a>
    </div>
  );
};

export default FloatingActions;
