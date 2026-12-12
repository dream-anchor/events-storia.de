import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import prerender from "@prerenderer/rollup-plugin";
import { getPrerenderRoutes } from "./src/config/routes";

// SSG: Routes to prerender for SEO (DE + EN).
// Single Source of Truth: src/config/routes.ts (dieselbe Quelle wie scripts/generate-sitemap.ts),
// damit Prerender-Liste und Sitemap nicht auseinanderlaufen. Admin/Checkout/Konto haben
// prerender:false und werden nicht vorgerendert.
const PRERENDER_ROUTES = getPrerenderRoutes();

/**
 * Entfernt aus dem vorgerenderten <head> die statischen Tags aus index.html (ohne data-rh),
 * sobald react-helmet-async eine eigene Variante (data-rh) für denselben Tag gesetzt hat.
 * Helmet hängt Canonical/Meta/hreflang nur an, statt die statischen zu ersetzen -> sonst stehen
 * zwei Canonicals im HTML und der erste (Startseite) gewinnt.
 */
function dedupeHeadTags(html: string): string {
  const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/);
  if (!headMatch) return html;
  const head = headMatch[1];
  const tagKey = (tag: string): string | null => {
    if (/^<link\b/i.test(tag)) {
      if (/rel="canonical"/i.test(tag)) return 'canonical';
      if (/rel="alternate"/i.test(tag)) {
        const hl = tag.match(/hreflang="([^"]*)"/i);
        return hl ? `alternate:${hl[1].toLowerCase()}` : null;
      }
      return null;
    }
    if (/^<meta\b/i.test(tag)) {
      const m = tag.match(/\b(name|property)="([^"]*)"/i);
      return m ? `meta:${m[1].toLowerCase()}:${m[2]}` : null;
    }
    return null;
  };
  const tags = head.match(/<(?:link|meta)\b[^>]*>/gi) ?? [];
  const helmetKeys = new Set<string>();
  for (const t of tags) {
    if (/data-rh=/i.test(t)) {
      const k = tagKey(t);
      if (k) helmetKeys.add(k);
    }
  }
  let newHead = head;
  for (const t of tags) {
    if (/data-rh=/i.test(t)) continue;
    const k = tagKey(t);
    if (k && helmetKeys.has(k)) newHead = newHead.replace(t, '');
  }
  return html.replace(head, () => newHead);
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // IMPORTANT: Refine v5 routerProvider uses `react-router`.
      // Ensure the app does not load a second router context via `react-router-dom` imports.
      "react-router-dom": "react-router",
    },
  },
  // SSG: Prerender configuration for static HTML generation
  build: {
    rollupOptions: {
      plugins: mode === 'production' ? [
        prerender({
          routes: PRERENDER_ROUTES,
          renderer: '@prerenderer/renderer-puppeteer',
          rendererOptions: {
            renderAfterDocumentEvent: 'prerender-ready',
            headless: true,
            navigationOptions: { timeout: 60000 },
            maxConcurrentRoutes: 2,
            timeout: 120000,
            launchOptions: {
              protocolTimeout: 180000,
              args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
            },
          },
          postProcess(renderedRoute) {
            renderedRoute.html = dedupeHeadTags(renderedRoute.html);
            // Add prerendered marker for debugging
            renderedRoute.html = renderedRoute.html.replace(
              '</head>',
              '<meta name="prerendered" content="true"></head>'
            );
          },
        })
      ] : []
    }
  },
  // Export routes for sitemap generation
  define: {
    __PRERENDER_ROUTES__: JSON.stringify(PRERENDER_ROUTES),
  },
}));
