import { useEffect } from "react";

/**
 * Dispatches a 'prerender-ready' event once the current route is really rendered,
 * signalling to SSG tools (Puppeteer) that the page is ready for capture.
 *
 * Fruehere Version feuerte pauschal 100 ms nach dem App-Mount. Die Seiten sind aber per
 * React.lazy eingebunden: zu dem Zeitpunkt war der Seiten-Chunk noch nicht geladen, und der
 * Snapshot enthielt Title/Canonical/H1 der Startseite (index.html). Jetzt wird gewartet, bis
 *  - ein <h1> im DOM steht und
 *  - react-helmet-async den Canonical (data-rh) passend zum aktuellen Pfad gesetzt hat,
 * danach folgt eine kurze Beruhigungszeit. Fallback nach maxWait, damit kein Build haengt
 * (z. B. bei Seiten ohne <SEO>).
 */
const normalize = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

const isRouteRendered = (): boolean => {
  if (!document.querySelector("h1")) return false;
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"][data-rh]');
  if (!canonical) return false;
  try {
    return normalize(new URL(canonical.href).pathname) === normalize(window.location.pathname);
  } catch {
    return false;
  }
};

export const usePrerenderReady = (settleMs = 400, maxWaitMs = 20000) => {
  useEffect(() => {
    let fired = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;

    const fire = () => {
      if (fired) return;
      fired = true;
      cleanup();
      document.dispatchEvent(new Event("prerender-ready"));
    };

    const check = () => {
      if (fired || settleTimer) return;
      if (isRouteRendered()) settleTimer = setTimeout(fire, settleMs);
    };

    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    const maxTimer = setTimeout(fire, maxWaitMs);

    function cleanup() {
      observer.disconnect();
      clearTimeout(maxTimer);
      if (settleTimer) clearTimeout(settleTimer);
    }

    check();
    return cleanup;
  }, [settleMs, maxWaitMs]);
};
