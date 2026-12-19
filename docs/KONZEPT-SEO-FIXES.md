# KONZEPT — SEO/GEO-Fixes nach dem Search-Audit vom 01.09.2026

## Ausgangslage

Vollständiger GSC-Deep-Dive am 01.09.2026 (Export: `~/Downloads/01_DOCUMENTS/SEO/events-storia.de/2026-09/2026-09-01_01`,
Artifact: `events-storia.de Search Audit`). Kernbefund: nicht Content oder Rankings sind der Flaschenhals,
sondern (a) eine Indexierungslücke über praktisch das gesamte Cluster-System inkl. beider
Kontaktformular-Seiten, (b) eine technische Vermischung der Markenentität mit ristorantestoria.de,
(c) Structured-Data-Fehler auf genau den Top-Landingpages.

**Ziel dieses Loops:** mehr qualifizierte Lead-Anfragen (Kontakt/Angebot/Checkout) über organische
Suche + GEO. Nicht Ziel: Content-Rewrites, GA4-Conversion-Tracking (spätere Phase, siehe Roadmap
im Audit-Artifact).

## Scope

Vier von Antoine freigegebene Maßnahmenblöcke, in dieser Reihenfolge (Abhängigkeiten beachten):

1. **P0 — Structured-Data-Fehler** (reine Bugfixes, keine Abwägung nötig)
2. **P1 — Markenkonzept STORIA Catering vs. Ristorante Storia** (Entity-Disambiguierung)
3. **P2 — URL-Kanonisierung** (Grundlage für P3: neue interne Links sollen kanonische URLs treffen)
4. **P3 — Interne Verlinkung stärken** (adressiert die Crawl-Budget-Ursache der Indexierungslücke)
5. **P4 — Indexierung bei Google beantragen** (erst NACHDEM P3 deployed ist — sonst wird für
   schlecht verlinkte Seiten beantragt, die dann wieder rausfallen)

Nicht in diesem Loop: GBP-Einträge (externe Kontoeinstellung, kein Code), GA4-Conversion-Tracking,
Content-Rewrites der Cluster-Seiten selbst.

---

## P0 — Structured-Data-Fehler: exakte Ursachen (bereits im Code verifiziert, 01.09.2026)

Alle drei Fehler sitzen in `src/components/StructuredData.tsx`.

### P0.1 — Review-Snippets: „Ungültiger Objekttyp für Feld parent_node"

Betroffen: `/en/catering-prices-munich/`, `/catering-lieferservice-muenchen/`,
`/en/catering-delivery-service-munich/`, `/en/trade-fair-catering-munich/`,
`/en/party-service-munich/` — die 4 Seiten `CateringPreiseMuenchen.tsx`,
`CateringLieferserviceMuenchen.tsx`, `PartyserviceMuenchen.tsx`, `MesseCateringMuenchen.tsx`,
alle mit `<StructuredData type="service" ... />`.

**Ursache:** `serviceSchema` (Zeile ~345–362) hängt `aggregateRating` direkt an einen Knoten mit
`'@type': 'Service'`. Google akzeptiert `Service` nicht als Parent-Typ für Review-Rich-Results
(nur Product/LocalBusiness/Organization u.ä.) — daher der Validierungsfehler.

**Fix:** `aggregateRating` aus `serviceSchema` entfernen. Die Business-weite Bewertung lebt bereits
korrekt auf `cateringBusinessSchema`/`organizationSchema` (type="localbusiness"), die Service-Seiten
brauchen keine eigene.

### P0.2 — Merchant Listing: „Feld brand doppelt" (25 Pizza-Artikel, `/catering/pizze-napoletane/`)

**Ursache:** Zwei unabhängige Schema-Builder feuern beide bei `type === 'product'`:
- `itemListSchema` (Zeile ~390, Bedingung `type === 'itemlist' || type === 'product'`) — jedes
  Produkt als `ListItem.item` mit `@id: #product-${sku}` und eigenem `brand`.
- `productSchemas` (Zeile ~477) — dieselben Produkte nochmal als eigenständige `<script>`-Blöcke
  mit **derselben** `@id` und ebenfalls eigenem `brand` (gerendert in Zeile ~582 bei
  `type === 'product'`).

Google sieht dasselbe Produkt (gleiche `@id`) zweimal deklariert, je mit `brand` → „doppelt".

**Fix:** Bedingung von `itemListSchema` auf `type === 'itemlist'` verengen (Zeile 390), damit bei
`type === 'product'` nur noch `productSchemas` feuert. Alternative (falls `itemlist` nirgends mehr
gebraucht wird): `productSchemas` als einzige Quelle behalten, `itemListSchema` nur noch für echte
Übersichtsseiten ohne Einzelprodukt-Schema nutzen. **Vor dem Fix prüfen**, ob eine Seite `type="itemlist"`
tatsächlich verwendet (`grep -rn 'type="itemlist"' src/pages`) — falls nicht, ist die Verengung
gefahrlos.

### P0.3 — Merchant Listing: fehlende Offer-Felder (dieselben 25 Artikel)

`hasMerchantReturnPolicy`, `shippingDetails`, `validFrom` fehlen im `offers`-Objekt von
`productSchemas` (Zeile ~488–500). Pflichtfelder für Google Merchant Listings ohne die keine
Produkt-Rich-Snippets erscheinen.

**Fix:** in `offers` ergänzen — Rückgaberecht/Versand/Gültigkeit spiegeln, was auf der Website und
in den AGB (`AGBCatering.tsx`) ohnehin steht (keine neuen Geschäftsentscheidungen, nur Schema
nachziehen).

---

## P1 — Markenkonzept: STORIA Catering vs. Ristorante Storia

### Der Befund, der die Kannibalisierung technisch erklärt

`Index.tsx` (Homepage, `/` — die mit Abstand klickstärkste Seite: 106 Klicks/5.533 Impr.) rendert
`<StructuredData type="restaurant" faqItems={faqItems} />`. Das lädt `restaurantSchema`
(Zeile ~118–150): `'@type': 'Restaurant'`, `'@id': '#restaurant'`, **`sameAs` verweist auf
`instagram.com/storia_ristorante`** (der Instagram-Account des Restaurants!), plus eine geteilte
`AggregateRating` (4.8★/890 Bewertungen). `Kontakt.tsx` dagegen nutzt bereits die saubere Variante
`<StructuredData type="localbusiness" />` → `cateringBusinessSchema` (`'@type': 'CateringBusiness'`,
kein Restaurant-Bezug, kein geteiltes Instagram).

**events-storia.de erklärt sich also auf der eigenen Homepage strukturiert als „Restaurant" und
verlinkt dort auf den Instagram-Account des Restaurants.** Für Google ist das ein starkes Signal,
beide Domains als (teilweise) dieselbe Entität zu behandeln — deckt sich exakt mit dem
Audit-Befund „storia münchen": 977 Impressionen, Position 7,19, 1 Klick.

### Konzept: Intent-Segmentierung (Antoines Vorgabe, präzisiert)

„storia münchen" / „storia" / „ristorante storia" / „storia restaurant münchen" (nackte
Marken-Suche, i.d.R. Tisch/Standort/Öffnungszeiten-Intent) → **ristorantestoria.de soll gewinnen.**
„storia catering" / „storia events" (Marke + Catering-Zusatz, bereits stark: 70,6% / 38,1% CTR)
→ **events-storia.de soll gewinnen.** Reine Catering-Keywords ohne Marke → ausschließlich
events-storia.de (unstrittig, kein Overlap).

> **ÜBERHOLT (19.12.2026):** Die Festlegung „reine Catering-Keywords → ausschließlich events-storia.de“ gilt nicht mehr.
> Das Search-Console-Audit zeigt, dass `ristorantestoria.de/catering/` für „Catering München“ (Pos. 22,5 vs. 37,8) und
> „italienisches Catering München“ (Pos. 9,6 vs. 40,4) deutlich besser rankt; diese Begriffe gehören dort hin.
> Der Shop zielt auf Bestell-Absicht und „STORIA Catering“. Siehe `docs/LOOP-SEO-FIXES.md` § P7 und `docs/seo-strategy.md`.

**Wichtig:** ristorantestoria.de ist ein separates Repo/Projekt — dieser Loop fasst dort keinen
Code an. Alle Hebel hier wirken nur auf events-storia.de: das Ziel ist, dass events-storia.de
aufhört, sich selbst als Restaurant-Entität zu präsentieren, nicht ristorantestoria.de zu verändern.

### P1.1 — Homepage-Schema auf CateringBusiness umstellen

`Index.tsx`: `type="restaurant"` → `type="localbusiness"` (analog `Kontakt.tsx`), FAQ-Schema separat
über `type="faq"` nachziehen (Kontakt.tsx macht exakt das als Vorbild: drei `<StructuredData>`-Aufrufe
nacheinander). **Vorher `localBusinessSchema` (Zeile ~230, `'@type': ['LocalBusiness',
'CateringBusiness', 'Restaurant']`) mit `cateringBusinessSchema` (Zeile ~269) vergleichen** — beide
tragen ähnliche Business-Daten, aber nur `localBusinessSchema` hat `'Restaurant'` explizit im
Type-Array. Falls `restaurantSchema` und `localBusinessSchema` nach dem Umbau nirgends mehr referenziert
werden, als toten Code markieren (nicht in diesem Loop löschen, nur vermerken).

### P1.2 — `sameAs`-Verweis auf das Restaurant-Instagram prüfen

Wo immer `instagram.com/storia_ristorante` auf events-storia.de-Seiten als `sameAs` auftaucht:
entfernen oder durch den eigenen Catering-Account ersetzen, falls vorhanden — sonst weglassen statt
falsch verlinken. `grep -rn "storia_ristorante" src`.

### P1.3 — Title/Meta/Schema-Namen konsistent „STORIA Catering"

`llm-de.html`/`llm-en.html` nutzen bereits „STORIA Catering" korrekt. Stichprobe der übrigen
SEO-Landingpages (`src/pages/seo/*.tsx`) und `organizationSchema`/`websiteSchema` in
`StructuredData.tsx`: wo nur „STORIA" ohne Zusatz als `name` steht, auf „STORIA Catering" bzw.
„STORIA Events & Catering München" vereinheitlichen — Entity-Disambiguierung für Google.

### Nicht in diesem Loop (Prüfaufträge an Antoine, kein Code)

- **GBP-Insights** für „storia münchen" gegenprüfen: klären, welches Google-Business-Profil dort
  tatsächlich erscheint und ob es korrekt auf ristorantestoria.de zeigt.
- Falls zwei GBP-Profile existieren: Kategorien/Website-Links gegenprüfen (Restaurant-Profil →
  ristorantestoria.de, Catering-Profil → events-storia.de).

---

## P2 — URL-Kanonisierung

10 URLs als „Seite mit Weiterleitung" erfasst (größtenteils erwartbare Normalisierung), 3 als
„Alternative Seite mit richtigem kanonischen Tag" (Duplicate-Content-Signal), 1×403 auf
`/catering/`. Vor P3 klären, damit neue interne Links nicht auf Wegwerf-URLs zeigen.

- **P2.1** Trailing-Slash-Konsistenz: `scripts/generate-sitemap.ts` und interne `<Link>`/`<a>`-Ziele
  auf eine einzige Form (mit Slash, wie in der Sitemap) prüfen.
- **P2.2** `/catering/` (403 „Wegen Zugriffsverbot blockiert"): klären ob Absicht (Kategorieseite
  ohne eigenen Content, bewusst geblockt) oder Bug. Falls Bug: Route/Redirect korrigieren.

## P3 — Interne Verlinkung stärken

Startseite aktuell 8 interne Links, Unterseiten 3–4 — zu dünn für 33 Seiten Content-System.
Ziel-URLs (aus P2 kanonisiert): Anlass-Cluster (6 DE + EN-Pendants), Kulinarik-Cluster (6 DE + EN),
`/kontakt/`, `/en/contact/`, `/events/`, `/en/events/`. Sinnvolle Linkquellen: Footer (systemweit),
Homepage-Sektion „Anlässe"/„Küche", Cross-Links zwischen verwandten Cluster-Seiten (z. B.
Weihnachtsfeier-Seite verlinkt auf Buffet/Fingerfood).

## P4 — Indexierung bei Google beantragen

Tool: `~/Developer/Websites/seo.schrittmacher.ai/scripts/google-index-submit.mjs` (universelles
Cross-Projekt-Script, unterstützt `--url <einzelne-URL>` mehrfach). **Blockiert**: `scripts/service-account.json`
fehlt lokal in diesem Repo-Checkout des Tools (korrekt .gitignored, sensibles Credential). Erst
ausführbar, wenn Antoine die Datei bereitstellt oder `GOOGLE_APPLICATION_CREDENTIALS` setzt — siehe
hartes Gate in `docs/LOOP-SEO-FIXES.md`. Erst NACH P3-Deploy ausführen.

---

## P5 — Nachlauf verbliebener Nebenbefunde (freigegeben 02.09.2026)

`llm.html` (Organization-Schema) hat dieselbe `ristorantestoria.de`/OpenTable-Konfusion wie das in
P1.1 gelöste Homepage-Problem — nur außerhalb des damaligen Instagram-Grep-Scopes übersehen. Fix
analog P1.2: entfernen statt raten.

`/catering/` und `/en/catering/` sind tote Pfade ohne eigenen Content (SPA-Fallback liefert
Homepage mit Selbst-Canonical). Entscheidung: 301-Redirect auf die inhaltlich vollständigste
Kulinarik-Unterseite (`pizze-napoletane`/`pizza-napoletana`) statt einer neuen Übersichtsseite —
letztere wäre eine Content-Entscheidung außerhalb des Loop-Scopes.

## P6 — PageSpeed-Insights-Befunde (Report vom 02.09.2026, Desktop, events-storia.de Homepage)

Lighthouse-Scores: Performance 0.97, Accessibility 0.96, Best Practices 1.0, SEO 1.0,
**Agentic Browsing 0.67** (schwächste Kategorie — direkt GEO-relevant). Vier Befunde sind konkret
genug für einen sicheren, minimalen Fix; zwei größere Performance-Posten werden bewusst
zurückgestellt (siehe „Nicht in diesem Loop" unten).

### P6.1 — `llms.txt` erfüllt die llms.txt-Spec nicht: „Die Datei enthält keine Links"

Ursache verifiziert: `public/llms.txt` endet mit zwei **bloßen URLs**
(`https://www.events-storia.de/llm-de.html`), nicht mit Markdown-Link-Syntax `[Text](URL)`. Die
llms.txt-Spec (llmstxt.org) verlangt echte Markdown-Links — Lighthouses Parser erkennt bloße URLs
nicht als Links. Fix: eine Sektion mit echten Markdown-Links zu den wichtigsten Seiten ergänzen
(passt inhaltlich zu P3: dieselben Cluster-/Conversion-Ziele, die wir in P3 intern verlinkt haben —
`/kontakt/`, `/events/`, die 6 Anlass- und 5 Kulinarik-Cluster-Seiten), plus die bestehenden zwei
Detail-Links in korrekte Markdown-Syntax umwandeln.

### P6.2 — Color-Contrast: 3 Elemente unter dem 4.5:1-Minimum (Homepage)

Alle 3 exakt lokalisiert (Chrome-DevTools-Selektor + Ist/Soll-Kontrast):
1. `figure.max-w-4xl > figcaption.mt-2` — Bildunterschrift „Lieferung mit eigenen…" — Kontrast 3.66
   (Text `text-muted-foreground/75` auf `#faf8f5`).
2. `section.py-10 > div.container > h2.font-display` — „ENTDECKEN SIE MEHR" — Kontrast 2.68 (Text
   `text-muted-foreground/60`).
3. Footer-Link „Maestro" (`/admin`) — Kontrast 1.97 (`#b36265` auf `#931f23`, schlechtester Wert).

Fix: Opacity-Modifier bzw. Textfarbe der drei Elemente anheben, bis 4.5:1 erreicht ist (Tailwind:
z. B. `/75`→`/90` oder dunklerer Farbton je nach Ist-Kontrast — Kontrastrechner nutzen, nicht raten).

### P6.3 — Unused Preconnect-Hints entfernen

`<link rel="preconnect" href="https://static.elfsight.com">` und
`<link rel="preconnect" href="https://iieethejhwfsyzhbweps.supabase.co" crossorigin>` im `<head>`
werden laut Lighthouse nie genutzt (falsche/veraltete Supabase-Projekt-ID? Das aktuelle Supabase-
Projekt ist laut `.github/workflows/deploy-ionos.yml` `sovlfqncotxcjqseeawp`, nicht
`iieethejhwfsyzhbweps` — vermutlich Altlast). Trivialer, risikofreier Cleanup.

### P6.4 — Homepage-Grid-Bilder ohne responsive Auslieferung (~477 KiB Verschwendung)

8 Bilder auf der Homepage werden in Originalgröße ausgeliefert, aber stark verkleinert angezeigt —
größte Einzelposten: `hero-pizza-*.webp` (angezeigt 502×282, Datei 1615×1080 → 138 KB verschenkt),
`firmenfeier-catering-muenchen-storia-*.webp` (506×282 vs. 1609×1071 → 125 KB), `catering-
lieferservice-muenchen-storia-*.webp` (896×473 vs. 1500×792 → 114 KB). Verstößt gegen die eigene
Konvention „Bilder: srcSet mit Breakpoint-Varianten" (`~/Developer/Websites/CLAUDE.md`). Fix:
`srcSet`/`sizes` für die Homepage-Grid-Bilder ergänzen oder die Quelldateien auf ca. 2× Anzeigegröße
zuschneiden (Retina-Faktor, nicht mehr).

### Nicht in diesem Loop (bewusst zurückgestellt, größere Eingriffe)

- **JS-Bundle `index-*.js` (352 KB, davon 172 KB „unused" laut Coverage):** Netzwerk-Ketten-Analyse
  zeigt, dass die Homepage beim Laden sequenziell 8+ Supabase-Menu-Queries auslöst (menus →
  menu_categories → menu_items je Kategorie), längste Kette 1.439 ms — Hauptursache für den
  LCP-Wert. Ein echter Fix (Route-based Code-Splitting, Menu-Daten nur bei Bedarf laden statt beim
  initialen Homepage-Render) ist eine Architektur-Entscheidung, kein mechanischer Loop-Schritt —
  Kandidat für einen eigenen KONZEPT/LOOP, falls Antoine das priorisieren will.
- **CSS-Bundle `index-*.css` (30 KB „unused" auf dieser Seite):** normales Verhalten bei einer
  einzigen globalen Tailwind-Datei über eine Multi-Page-App hinweg — echte Reduktion bräuchte
  CSS-Code-Splitting pro Route, ebenfalls kein Quick-Fix.

## Deploy-Modell dieses Repos (wichtig für die Loop-Disziplin)

`.github/workflows/deploy-ionos.yml` deployt bei **jedem Push auf `main`** automatisch per SFTP auf
die Live-Seite — es gibt **keine PR-gated CI** (kein Test-Suite-Gate). Das heißt: jeder Merge nach
`main` ist ein sofortiges Live-Deployment. Genau deshalb gilt die Bündelung aus
`~/.claude/CLAUDE.md` § „Loop-Arbeit" hier besonders streng — Beweis vor jedem Merge ist
**lokal** `bun run build` (inkl. Sitemap-Generierung) und `bun run lint`, beide grün, plus wo möglich
eine Sichtprüfung des generierten JSON-LD (z. B. via Google Rich Results Test URL-Prüfung nach Deploy,
nicht Teil des lokalen Beweises).
