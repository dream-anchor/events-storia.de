/**
 * Prueft dist/ nach dem Build: jede Prerender-Route (src/config/routes.ts) muss ein eigenes
 * <title>, genau EIN Canonical (www, Slash am Ende, passend zur Route) und ein <h1> haben.
 * Nur / und /en duerfen den Startseiten-Canonical tragen.
 *
 * Run: npx tsx scripts/verify-prerender.ts   (nach `bun run build`)
 */
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { getPrerenderRoutes } from '../src/config/routes';

const DOMAIN = 'https://www.events-storia.de';
const dist = resolve(process.cwd(), 'dist');
let failures = 0;

// Bewusste Ausnahmen: /en/imprint zeigt den deutschen Impressumstext und verweist per Canonical
// auf /impressum/ (hart gesetzt in src/pages/Impressum.tsx).
const CANONICAL_EXCEPTIONS: Record<string, string> = { '/en/imprint': `${DOMAIN}/impressum/` };

for (const route of getPrerenderRoutes()) {
  const file = resolve(dist, `.${route}`, 'index.html');
  const expected = CANONICAL_EXCEPTIONS[route] ?? `${DOMAIN}${route === '/' ? '/' : `${route}/`}`;
  if (!existsSync(file)) {
    console.log(`FAIL ${route} | dist-Datei fehlt`);
    failures++;
    continue;
  }
  const html = readFileSync(file, 'utf8');
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/)?.[1]?.replace(/&amp;/g, '&');
  const canonicals = [...html.matchAll(/<link[^>]*rel="canonical"[^>]*>/g)].map(
    (m) => m[0].match(/href="([^"]*)"/)?.[1],
  );
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]?.replace(/<[^>]+>/g, '').trim();
  // FAQ: Jede Frage/Antwort aus dem FAQPage-JSON-LD muss auch als sichtbarer Text im HTML stehen.
  const bodyText = (html.match(/<body[\s\S]*/)?.[0] ?? '')
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');
  const faqQuestions: string[] = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const walk = (o: unknown): void => {
        if (Array.isArray(o)) o.forEach(walk);
        else if (o && typeof o === 'object') {
          const rec = o as Record<string, unknown>;
          if (rec['@type'] === 'FAQPage' && Array.isArray(rec.mainEntity)) {
            for (const q of rec.mainEntity as { name?: string }[]) if (q.name) faqQuestions.push(q.name);
          }
          Object.values(rec).forEach(walk);
        }
      };
      walk(JSON.parse(m[1]));
    } catch {
      /* ignorieren */
    }
  }
  const faqMissing = faqQuestions.filter((q) => !bodyText.includes(q.replace(/\s+/g, ' ').trim()));
  if (faqMissing.length) console.log(`     FAQ-Fragen im Schema, aber nicht sichtbar im HTML: ${faqMissing.length}/${faqQuestions.length}`);
  const ok = Boolean(title && h1) && canonicals.length === 1 && canonicals[0] === expected && faqMissing.length === 0;
  if (!ok) failures++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${route} | ${title} | ${canonicals.join(' + ')} | ${h1?.slice(0, 50)}`);
}

console.log(failures ? `\n${failures} Fehler` : '\nalle Routen OK');
process.exit(failures ? 1 : 0);
