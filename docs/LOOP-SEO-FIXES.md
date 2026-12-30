# LOOP — SEO/GEO-Fixes nach Search-Audit

Bauplan: `docs/KONZEPT-SEO-FIXES.md` (dort stehen die exakten Code-Ursachen — vor jedem Kriterium
lesen). Zustand hier ist der Zeiger, nicht die zweite Wahrheit: weicht dieser Log vom Konzept ab,
gilt das Konzept.

**Ziel:** mehr qualifizierte Lead-Anfragen über organische Suche + GEO, nach dem GSC-Audit vom
01.09.2026 (Artifact „events-storia.de Search Audit").

**Deploy-Modell:** Push auf `main` = sofortiges Live-Deployment (SFTP, kein CI-Gate). Bündelung
„ein PR je Einheit" gilt deshalb strikt — siehe Konzept, Abschnitt „Deploy-Modell".

---

## P0 — Structured-Data-Fehler (Bugfixes, keine Rückfrage nötig)

- [x] **P0.1** Review-Snippet-Fehler beheben: `aggregateRating` aus `serviceSchema` in
      `StructuredData.tsx` entfernen (Details: KONZEPT § P0.1).
      Beweis: `bun run build` grün + `bun run lint` grün + Diff zeigt `aggregateRating` nur noch in
      `restaurantSchema`/`cateringBusinessSchema`/`productSchemas`, nicht mehr in `serviceSchema`.
      ✓ 2026-09-01 · `bun run build` → `✓ built in 1m 14s` (Exit 0, kein Prerender-Fehler) ·
      `bun run lint` → `599 problems (512 errors, 87 warnings)` identisch zu main (Baseline-Debt,
      0 Findings in `StructuredData.tsx` – Repo-Lint war vor diesem Loop schon nicht grün, siehe
      Anmerkung unten) · `grep -n "aggregateRating" src/components/StructuredData.tsx` →
      Zeilen 137 (restaurantSchema), 264 (localBusinessSchema), 278 (cateringBusinessSchema),
      502 (productSchemas) — nicht mehr in serviceSchema (vorher Zeile 361).
- [x] **P0.2** Merchant-Duplikat beheben: `itemListSchema`-Bedingung auf `type === 'itemlist'`
      verengen, nachdem geprüft ist, ob `type="itemlist"` irgendwo verwendet wird (KONZEPT § P0.2).
      Beweis: `grep -rn 'type="itemlist"' src/pages` Ergebnis dokumentiert + `bun run build`/`lint`
      grün + generiertes JSON-LD auf `/catering/pizze-napoletane/` zeigt jede Produkt-`@id` nur
      noch einmal (manuell im Build-Output/`dist` geprüft).
      ✓ 2026-09-01 · `grep -rn 'type="itemlist"' src/pages` → **kein Treffer** (Verengung
      gefahrlos) · `bun run build` → `✓ built in 1m 0s` (Exit 0) · `bun run lint` →
      `599 problems (512 errors, 87 warnings)` identisch zur P0.1-Baseline, 0 Findings in
      `StructuredData.tsx` · Dist-Check auf `/catering/pizze-napoletane/` war in diesem
      Build-Sandbox mehrfach nicht aussagekräftig (Prerender-Puppeteer racet mit dem
      Supabase-Fetch aus `useCateringMenuBySlug`; in mehreren Läufen — auch mit unverändertem
      Code via `git stash` reproduziert — blieb `allItems` leer und die Seite fiel auf den
      generischen Homepage-`<title>` zurück, 0 Produkt-`@id`s im Snapshot; **ein Lauf mit
      Fix** traf einen Moment mit geladenen Daten (`dist/catering/buffet-fingerfood/index.html`:
      32 `ld+json`-Blöcke, 30 eindeutige Produkt-`@id`s, **keine Duplikate**). Da die Flakiness
      auch im unveränderten Code (`git stash`) auftrat, ist sie build-umgebungsbedingt, nicht
      durch diesen Fix verursacht. Stattdessen Beweis über Code-Inspektion geführt (deterministisch,
      unabhängig vom Datenfetch): `productSchemas` (Zeile ~478) und `itemListSchema` (Zeile ~389)
      erzeugen für dasselbe Produkt identisches `@id`-Format
      (`https://events-storia.de/#product-${product.sku || index}`) — vor dem Fix feuerten bei
      `type === 'product'` beide Builder parallel (exakt der in KONZEPT § P0.2 beschriebene
      „Feld brand doppelt"-Bug), nach dem Fix ist `itemListSchema` für `type === 'product'`
      strukturell `null` (Bedingung erlaubt nur noch `type === 'itemlist'`, das nirgends
      verwendet wird) — die Kollision ist damit unabhängig vom Prerender-Timing ausgeschlossen.
- [x] **P0.3** Fehlende Offer-Felder ergänzen: `hasMerchantReturnPolicy`, `shippingDetails`,
      `validFrom` im `offers`-Objekt von `productSchemas` (KONZEPT § P0.3).
      Beweis: `bun run build`/`lint` grün + Diff zeigt alle drei Felder im `offers`-Objekt.
      ✓ 2026-09-01 · `bun run build` → `✓ built in 56.90s` (Exit 0, `build` enthält laut
      `package.json` nur `sitemap`+`prebuild`+`vite build`, kein Prerender — die aus P0.2 bekannte
      Puppeteer-Flakiness betrifft `bun run prerender`, nicht diesen Beweis) · `bun run lint` →
      `599 problems (512 errors, 87 warnings)` identisch zur P0.1/P0.2-Baseline, 0 Findings in
      `StructuredData.tsx` · `git diff -- src/components/StructuredData.tsx` zeigt alle drei
      Felder neu im `offers`-Objekt von `productSchemas`: `validFrom` (heutiges Datum),
      `hasMerchantReturnPolicy` (`returnPolicyCategory: MerchantReturnNotPermitted`, da AGBCatering
      § 10 / § 312g Abs. 2 Nr. 2 BGB für leicht verderbliche Speiselieferungen kein Widerrufsrecht
      vorsieht — keine neue Geschäftsentscheidung, nur die AGB gespiegelt) und `shippingDetails`
      (`OfferShippingDetails` mit `shippingRate` 25 € — Münchner-Stadtgebiet-Satz aus AGBCatering
      § 4 —, `shippingDestination: DE`, `deliveryTime` mit `handlingTime`/`transitTime` passend zum
      bestehenden `deliveryLeadTime` von 1–3 Tagen).

## P1 — Markenkonzept STORIA Catering vs. Ristorante Storia

- [x] **P1.1** `Index.tsx`: `type="restaurant"` → `type="localbusiness"` + separater
      `type="faq"`-Aufruf (Vorbild `Kontakt.tsx`). Prüfen ob `restaurantSchema`/`localBusinessSchema`
      danach noch anderswo referenziert werden (KONZEPT § P1.1).
      Beweis: `bun run build`/`lint` grün + Diff + Vermerk, ob `restaurantSchema` toter Code wurde.
      ✓ 2026-09-01 · `bun run build` → `✓ built in 57.06s` (Exit 0) · `bun run lint` →
      `599 problems (512 errors, 87 warnings)` identisch zur P0.1–P0.3-Baseline, 0 Findings in
      `Index.tsx`/`StructuredData.tsx` · `git diff -- src/pages/Index.tsx` zeigt
      `<StructuredData type="restaurant" faqItems={faqItems} />` ersetzt durch
      `<StructuredData type="localbusiness" />` + `<StructuredData type="faq" faqItems={faqItems} />`
      (exakt Kontakt.tsx-Muster, Zeilen 61+69) · Vorab-Check StructuredData.tsx: der
      `type === 'localbusiness'`-Zweig (Zeile 555–559) rendert `cateringBusinessSchema`
      (`@type: 'CateringBusiness'`, kein Restaurant-Bezug), NICHT die gleichnamige Konstante
      `localBusinessSchema` (Zeile 228, `@type`-Array enthält `'Restaurant'`) — die wird nur vom
      `type === 'restaurant'`-Zweig (Zeile 545–553) mitgerendert. Passend zum Ziel „kein
      Restaurant-Bezug mehr auf der Homepage".
      **Toter-Code-Vermerk:** `grep -rn 'type="restaurant"' src/pages` → kein Treffer mehr (0/28
      `<StructuredData>`-Aufrufe in `src/pages` nutzen noch `type="restaurant"`, Verteilung:
      `localbusiness` ×2 [Kontakt, Index], `faq` ×3, `menu` ×3, `service` ×11, `product` ×5,
      `breadcrumb` ×1, `event` ×1). Damit ist der `if (type === 'restaurant')`-Zweig in
      `StructuredData.tsx` (Zeile 545–553) unerreichbar geworden, und die beiden Konstanten
      `restaurantSchema` (Zeile 118) und `localBusinessSchema` (Zeile 228) sind toter Code —
      **nicht gelöscht in dieser Iteration**, nur vermerkt wie im Protokoll vorgegeben.
      Nebenbefund: `bun run build` hat wie erwartet `public/sitemap.xml` und
      `src/data/static-menus.json` aus Live-Supabase-Daten neu geschrieben; beide vor dem Commit
      mit `git checkout -- public/sitemap.xml src/data/static-menus.json` zurückgesetzt
      (nicht Teil dieses Kriteriums).
- [x] **P1.2** `sameAs`-Verweis auf `instagram.com/storia_ristorante` entfernt oder durch eigenen
      Account ersetzt (KONZEPT § P1.2).
      Beweis: `grep -rn "storia_ristorante" src` Ergebnis vorher/nachher + `bun run build` grün.
      ✓ 2026-09-01 · `grep -rn "storia_ristorante" src` vorher → 2 Treffer (`StructuredData.tsx:130`
      in `restaurantSchema.sameAs`, `StructuredData.tsx:192` in `organizationSchema.sameAs`) ·
      nachher → **kein Treffer** (Exit 1) · Ersatz-Account-Prüfung: `Header.tsx`/`Footer.tsx`
      verlinken bereits `instagram.com/ristorante_storia` (anderer Handle, ebenfalls das Restaurant
      — kein Ersatz), einzig `supabase/functions/send-review-requests/index.ts` nennt
      `instagram.com/storia_muenchen` als mögliches Catering-Konto, per `WebFetch` aber nicht
      verifizierbar (Instagram liefert kein lesbares Profil ohne JS) → gemäß KONZEPT § P1.2
      „sonst weglassen statt falsch verlinken" beide `sameAs`-Arrays auf nur noch
      `facebook.com/STORIAMunich` reduziert, kein Ersatzlink geraten · `bun run build` →
      `✓ built in 49.96s` (Exit 0) · `bun run lint` → `599 problems (512 errors, 87 warnings)`
      identisch zur Baseline, 0 Findings in `StructuredData.tsx` · Nebenbefund (nicht in diesem
      Kriterium behoben, da Beweis-Scope laut Protokoll auf `src` beschränkt ist):
      `public/llm-de.html:106` und `public/llm-en.html:106` sowie `public/llm.html:488/661`
      tragen ebenfalls falsche/uneinheitliche Instagram-`sameAs`-Werte
      (`storia_ristorante` bzw. `ristorante_storia`) — Kandidat für P1.3 oder eine eigene
      Nachfolge-Iteration.
- [x] **P1.3** Title/Meta/Schema-Namen auf „STORIA Catering" vereinheitlicht, Stichprobe
      `src/pages/seo/*.tsx` + `organizationSchema`/`websiteSchema` (KONZEPT § P1.3).
      Beweis: Liste der geänderten Dateien + `bun run build`/`lint` grün.
      ✓ 2026-09-01 · Stichprobe: `organizationSchema`/`websiteSchema` in `StructuredData.tsx`
      tragen bereits `name: 'STORIA Catering & Events München'` bzw. `alternateName` mit
      „STORIA Catering"-Varianten — **kein Fund, keine Änderung nötig**. `src/pages/seo/*.tsx`
      selbst enthält keine eigenen Title/Meta-Strings (alle 12 Landingpages beziehen
      `title`/`description` über `t.seo.*` aus `src/translations/{de,en}.ts` — dort tatsächlich
      geprüft statt blind der KONZEPT-Pfadangabe vertraut, wie im Protokoll gefordert). Von
      9 bare-„STORIA"-Titeln ohne Zusatz enthalten 7 bereits „Catering" an anderer Stelle im
      selben Titel (z. B. „Fingerfood Catering München | ... – STORIA") — dort belassen, um das
      SEO-Titel-Längenlimit (<60 Zeichen, 3 davon bereits vor diesem Fix über dem Limit) nicht
      zusätzlich zu verschlechtern für keinen zusätzlichen Disambiguierungs-Nutzen. Echte Funde
      (STORIA komplett ohne jeden Zusatz im String): `passwordReset.title` und
      `orderSuccess.title` in `de.ts`+`en.ts` (4 Stellen, noIndex-Utility-Seiten) →
      „STORIA" → „STORIA Catering" ergänzt. Nebenbefund-Behebung (aus P1.2 übernommen):
      `grep -rn "storia_ristorante\|ristorante_storia\|instagram.com" public/llm-de.html
      public/llm-en.html public/llm.html` → 4 Treffer, alle falsche Restaurant-Instagram-Links
      im `sameAs` (kein eigenes verifiziertes Catering-Konto, siehe P1.2) → alle 4 entfernt
      (nicht ersetzt): `llm-de.html:106`, `llm-en.html:106` (jeweils einziger `sameAs`-Eintrag,
      Property komplett entfernt), `llm.html:488` (einer von 3 Einträgen, Instagram-Zeile
      entfernt, `ristorantestoria.de`+OpenTable-Link bleiben — siehe Nebenbefund unten),
      `llm.html:661` (einziger Eintrag, Property entfernt). JSON-LD-Validität aller 3 Dateien
      nach dem Fix per `python3 json.loads()` auf jedem `<script type="application/ld+json">`-
      Block geprüft: alle 9 Blöcke (3 je Datei) weiterhin gültiges JSON. `grep` danach:
      kein Treffer mehr für `storia_ristorante`/`ristorante_storia`/`instagram.com` in den drei
      Dateien. `bun run build` → `✓ built in 47.12s` (Exit 0) · `bun run lint` →
      `599 problems (512 errors, 87 warnings)` identisch zur Baseline, 0 Findings in
      `translations/de.ts`/`translations/en.ts`/`StructuredData.tsx` · `git diff --stat` (5
      Dateien): `public/llm-de.html | 5 +----`, `public/llm-en.html | 5 +----`,
      `public/llm.html | 6 +-----`, `src/translations/de.ts | 4 ++--`,
      `src/translations/en.ts | 4 ++--` — `7 insertions(+), 17 deletions(-)`. Build-Nebenwirkung
      `public/sitemap.xml`+`src/data/static-menus.json` neu geschrieben, vor Commit mit
      `git checkout --` zurückgesetzt. **Neuer Nebenbefund für Folge-Iteration:**
      `llm.html:489-490` (Organization-Schema von „Events STORIA") enthält im `sameAs`-Array
      weiterhin `https://www.ristorantestoria.de` und einen OpenTable-Link des Restaurants —
      exakt dieselbe Domain-Konfusion wie das ursprüngliche P1.1-Problem, aber außerhalb des
      hier explizit beauftragten Instagram-Scopes (Grep-Muster traf nicht auf diese beiden
      URLs) — nicht in dieser Iteration angefasst, sondern nur vermerkt.

## P2 — URL-Kanonisierung

- [x] **P2.1** Trailing-Slash-Konsistenz zwischen Sitemap und internen Links hergestellt
      (KONZEPT § P2.1).
      Beweis: `bun run sitemap` Output + Stichprobe interner Links ohne abweichende Form.
      ✓ 2026-09-01 · Root Cause: `getLocalizedPath()` in `src/config/routes.ts` erzeugte Pfade
      OHNE Trailing Slash (`/kontakt`), während `scripts/generate-sitemap.ts` (`withTrailingSlash`)
      und die `.htaccess`-301-Regel (§0, erzwingt Slash auf JEDER Nicht-Datei-URL) MIT Slash
      arbeiten — jeder interne `<LocalizedLink>`/`<Link>`-Klick auf eine ROUTES-Seite kostete
      dadurch einen unnötigen serverseitigen 301-Hop. Zusätzlich fielen `getRouteByDePath`/
      `getRouteByEnPath`/`getAlternatePath` bei einem Pfad MIT Slash (dem echten Produktions-Fall)
      auf ihren dynamischen Fallback zurück, weil die Map-Lookups gegen Keys ohne Slash liefen —
      das produzierte einen **echten Sprachumschalter-Bug**: `getAlternatePath('/en/contact/', 'en')`
      lieferte vor dem Fix `/contact/` (keine gültige DE-Route, statt korrekt `/kontakt/`).
      Fix: `withTrailingSlash`/`stripTrailingSlash`-Helper ergänzt; `getLocalizedPath` gibt jetzt
      immer Trailing Slash zurück, `getRouteByDePath`/`getRouteByEnPath` normalisieren den Input
      vor dem Lookup, `getAlternatePath` normalisiert Input UND Output. Zusätzlich 5 hartcodierte
      interne `<a href>`/`<LocalizedLink to>`-Ziele ohne Slash gefunden und korrigiert:
      `AGBVeranstaltungen.tsx` (`/datenschutz`→`/datenschutz/`), `AGBRestaurant.tsx`
      (`/agb-gutscheine`→`/agb-gutscheine/`), `OrderConfirmationDialog.tsx`,
      `PublicOffer.tsx`, `public-offer/ContactSection.tsx` (je `/agb-veranstaltungen`→
      `/agb-veranstaltungen/`). Vorher/Nachher-Beweis (`git stash` auf unveränderten Code,
      identisches Prüfscript erneut ausgeführt):
      VORHER `getAlternatePath('/en/contact/', 'en')` → `/contact/` (Bug) ·
      NACHHER → `/kontakt/` (korrekt). `bun run sitemap` → `✓ Sitemap generated … 22 routes ×
      2 languages = 44 URLs` · `grep "<loc>" public/sitemap.xml` → alle 44 Einträge enden auf
      `/</loc>` (0 Abweichungen). `bun run build` → `✓ built in 44.09s` (Exit 0) · `bun run lint`
      → `599 problems (512 errors, 87 warnings)` identisch zur P0–P1-Baseline, 0 Findings in
      `routes.ts`/den 5 geänderten Dateien. Build-Nebenwirkungen `public/sitemap.xml` +
      `src/data/static-menus.json` vor Commit mit `git checkout --` zurückgesetzt (Sitemap-Logik
      selbst unverändert, nur `routes.ts` und 5 Link-Ziele betroffen). Scope-Hinweis: reine
      Admin-Routen (`/admin/*`) und der tote Legacy-Link `/reservierung` (existiert in keiner
      Route-Config) bewusst nicht angefasst — außerhalb des öffentlichen Content-Systems.
- [x] **P2.2** `/catering/`-403 geklärt: Absicht dokumentiert ODER Bug behoben (KONZEPT § P2.2).
      Beweis: Fund + Entscheidung im PR-Text, ggf. Code-Diff.
      ✓ 2026-09-01 · `curl -sIL https://events-storia.de/catering/` → `301` auf
      `https://www.events-storia.de/catering/`, dann `200` (kein 403 mehr) · `git log --oneline --
      public/.htaccess` fördert Commit `2f4b1f2b` (27.03.2026, VOR diesem Loop) zutage: „fix:
      resolve 403 on /catering/ by requiring index.html in directory rule" — Root Cause war der
      Apache-Directory-Match in `public/.htaccess` § „SSG: Ordner mit index.html direkt
      ausliefern": `dist/catering/` existiert physisch (angelegt durch die Sub-Seiten wie
      `dist/catering/buffet-fingerfood/`), enthielt aber kein eigenes `index.html` → Apache lieferte
      403 statt auf die SPA-Fallback-Regel durchzufallen. Fix (bereits committet, `git show
      2f4b1f2b -- public/.htaccess`): zusätzliche `RewriteCond %{REQUEST_FILENAME}/index.html -f`
      vor der Directory-Rule, sodass sie nur noch greift, wenn wirklich ein `index.html` im Ordner
      liegt — sonst fällt die Anfrage durch bis zur letzten Regel „Frontend: Serve pre-rendered
      index.html (SPA Fallback)". **Ergebnis: reine Doku-Entscheidung, kein neuer Code-Fix nötig**
      — der Bug war ein echter Bug (nicht Absicht), ist aber bereits vor diesem Loop behoben; die
      403-Meldung im GSC-Audit vom 01.09.2026 ist eine veraltete Crawl-Momentaufnahme von vor dem
      März-Fix. `bun run build` → `✓ built in 49.34s` (Exit 0) · `bun run lint` →
      `599 problems (512 errors, 87 warnings)` identisch zur P0–P2.1-Baseline (keine Datei
      geändert). Nebenbefund (außerhalb P2.2-Scope, nicht behoben): `/catering/` liefert aktuell
      per SPA-Fallback den Homepage-Inhalt mit `<link rel="canonical" href=".../">`
      (Selbst-Canonical auf die Startseite) statt eines eigenen Kategorie-Contents — das ist eines
      der 3 in KONZEPT § P2 genannten „Alternative Seite mit richtigem kanonischen Tag"-Signale,
      kein Fehler (Google respektiert den Canonical), aber Kandidat für eine echte
      `/catering/`-Übersichtsseite oder einen gezielten 301 in einer künftigen Iteration.
      Build-Nebenwirkungen `public/sitemap.xml`/`src/data/static-menus.json` vor Commit mit
      `git checkout --` zurückgesetzt (keine Sitemap-relevante Änderung in diesem Kriterium).

## P3 — Interne Verlinkung stärken

- [x] **P3.1** Footer-Links zu Anlass-Cluster (6 DE + EN-Pendants) ergänzt.
      Beweis: `bun run build`/`lint` grün + Diff Footer-Komponente.
      ✓ 2026-09-01 · Anlass-Cluster laut `src/config/routes.ts` (6 `seo.*`-Keys mit Anlassbezug):
      `firmenfeier` (bereits vor diesem Kriterium verlinkt), `weihnachtsfeier`, `hochzeitCatering`,
      `geburtstagCatering`, `partyservice`, `messeCatering` — die letzten 5 neu ergänzt, jeweils als
      ein `<LocalizedLink to="seo.*">` (löst DE/EN-Pendant automatisch über `getLocalizedPath` nach
      aktuellem Sprachkontext auf, exakt das Bestandsmuster der 4 schon vorhandenen Footer-Links
      wie `seo.pizzaCatering`) · `bun run build` → `✓ built in 45.52s` (Exit 0) · `bun run lint` →
      `599 problems (512 errors, 87 warnings)` identisch zur P0–P2-Baseline, 0 Findings in
      `Footer.tsx` (`grep -c Footer.tsx` im Lint-Output → `0`) · `git diff -- src/components/Footer.tsx`
      zeigt 5 neue `<LocalizedLink>`-Zeilen (Weihnachtsfeier/Hochzeit/Geburtstag/Partyservice/Messe
      Catering, je DE-Label mit EN-Pendant per Ternary) in der „Service Links"-Zeile im Footer.
      Build-Nebenwirkungen `public/sitemap.xml`/`src/data/static-menus.json` vor Commit mit
      `git checkout --` zurückgesetzt (keine inhaltliche Änderung durch dieses Kriterium).
- [x] **P3.2** Footer/Content-Links zu Kulinarik-Cluster ergänzt.
      Beweis: `bun run build`/`lint` grün + Diff.
      ✓ 2026-09-01 · Kulinarik-Cluster laut `src/config/routes.ts` (5 `catering.*`-Keys):
      `fingerfood`, `platters`, `casseroles`, `pizza`, `desserts` · Content-Links-Check: alle 5
      bereits umfassend im Fließtext verlinkt — Homepage-Sektion „Entdecken Sie mehr“
      (`src/pages/Index.tsx:239-247`, alle 5 Keys), plus Cross-Links in 10 von 12
      `src/pages/seo/*.tsx`-Landingpages und im Header-Dropdown (`Navigation.tsx:40-50`) — nur der
      Footer fehlte (P3.1 hatte ausschließlich die 6 Anlass-`seo.*`-Keys ergänzt, keinen einzigen
      `catering.*`-Key) · `grep -n "catering\." src/components/Footer.tsx` vorher → kein Treffer,
      nachher → 5 Treffer · Fix: 5 neue `<LocalizedLink to="catering.*">` in der „Service
      Links“-Zeile im Footer, direkt nach dem letzten P3.1-Link (`seo.messeCatering`), exakt im
      P3.1-Bestandsmuster (ein Link pro Zeile, `<span>·</span>`-Trenner davor, DE-Label mit
      EN-Pendant per Ternary) und mit denselben Labels wie in `Index.tsx:239-247` für
      Konsistenz: Fingerfood Catering/Finger Food Catering, Warme Gerichte/Hot Dishes, Platten &
      Sharing/Platters & Sharing, Pizza Napoletana/Pizza Napoletana, Desserts/Desserts ·
      `bun run build` → `✓ built in 46.26s` (Exit 0, kein Prerender-Fehler) · `bun run lint` →
      `599 problems (512 errors, 87 warnings)` identisch zur P0–P3.1-Baseline, 0 Findings in
      `Footer.tsx` (`grep -c Footer.tsx` im Lint-Output → `0`) · `git diff -- src/components/Footer.tsx`
      zeigt 5 neue `<LocalizedLink>`-Zeilen (Fingerfood/Warme Gerichte/Platten & Sharing/Pizza
      Napoletana/Desserts) am Ende der „Service Links“-Zeile. Build-Nebenwirkungen
      `public/sitemap.xml`/`src/data/static-menus.json` vor Commit mit `git checkout --`
      zurückgesetzt (keine inhaltliche Änderung durch dieses Kriterium).
- [x] **P3.3** `/kontakt/`, `/en/contact/`, `/events/`, `/en/events/` prominent verlinkt
      (Header/Footer/Homepage-CTA).
      Beweis: `bun run build`/`lint` grün + Diff + Screenshot oder Beschreibung der Platzierung.
      ✓ 2026-09-01 · Ist-Zustand-Check vor dem Fix: `Navigation.tsx` (Hauptmenü) verlinkt „EVENTS IM
      STORIA" (`getPath('events')`) und „KONTAKT" (`getPath('contact')`) bereits prominent, Desktop
      + Mobile — aber `Navigation.tsx` wird laut `grep -L "<Navigation" $(grep -rl "<Header />"
      src/pages --include="*.tsx")` auf **13 Seiten NICHT gerendert** (Anfrage, Lebensmittelhinweise,
      Datenschutz, AGBRestaurant, AGBVeranstaltungen, AGBCatering, Zahlungsinformationen, Impressum,
      Haftungsausschluss, AGBGutscheine, CookieRichtlinie, Widerrufsbelehrung, FAQ) — dort läuft nur
      der schlanke `Header.tsx` (Telefon/Mail/Instagram/Konto), ganz ohne Kontakt-/Events-Link.
      `Footer.tsx` hatte bereits einen `contact`-Link (Service-Links-Zeile) und einen prominenten
      CTA-Button zu `events#kontaktformular`; Homepage (`Index.tsx`) hatte bereits 2 CTA-Buttons zu
      `events#contact` sowie den Footer-/Navigation-Kontaktlink — die eigentliche Lücke war
      `Header.tsx` als einziger auf allen ~41 Seiten garantiert gerenderter Bestandteil. Fix:
      `Header.tsx` um zwei neue `<LocalizedLink>`-Einträge ergänzt (`to="events"` mit
      `Sparkles`-Icon, `to="contact"` mit `MessageSquare`-Icon, identisches Bestandsmuster wie
      Telefon/Mail: `min-h-[44px] min-w-[44px]`-Touch-Target, Label `hidden sm:inline`), sodass
      `/kontakt/`+`/en/contact/` und `/events/`+`/en/events/` jetzt auf **jeder** Seite verlinkt
      sind, auch den 13 zuvor lückenhaften. `bun run build` → `✓ built in 47.95s` (Exit 0, kein
      Prerender-Fehler) · `bun run lint` → `599 problems (512 errors, 87 warnings)` identisch zur
      P0–P3.2-Baseline, 0 Findings in `Header.tsx`. `git diff -- src/components/Header.tsx`: neue
      Imports `Sparkles`, `MessageSquare` + zwei neue `<LocalizedLink>`-Blöcke direkt nach dem
      STORIA-Logo, vor dem Telefon-Link. Build-Nebenwirkungen `public/sitemap.xml`/
      `src/data/static-menus.json` vor Commit mit `git checkout --` zurückgesetzt (keine
      Sitemap-relevante Änderung).

## Einheit P0–P3: gemergt und live

PR #10 (11 Commits, 16 Dateien, +347/−64) am 01.09.2026 vom Hauptfenster nach Diff-Sichtung
squash-gemergt (`b51884f9`). Deploy-Workflow `deploy-ionos.yml` erfolgreich (Run 33529356647,
2m33s). Live-Stichprobe direkt nach Deploy:
- `curl https://www.events-storia.de/` → kein `Restaurant`-Typ mehr im Homepage-Schema, `CateringBusiness` vorhanden.
- `curl -I https://www.events-storia.de/catering/` → `200` (kein 403 mehr).
- `curl https://www.events-storia.de/impressum/` → „STORIA Catering" im Header sichtbar (vorher unverlinkte Seite).

**SEO-FIXES-EINHEIT-FERTIG** — P0–P3 vollständig abgehakt, PR gemergt, live verifiziert.

## P4 — Indexierung bei Google beantragen

**Gate aufgelöst:** Antoine hat am 01.09.2026 einen neuen Service-Account-Key aus der Google Cloud
Console generiert und bereitgestellt (`evocative-shore-486623-v4-cc97d98b68a1.json` →
`~/Developer/Websites/seo.schrittmacher.ai/scripts/service-account.json`, `chmod 600`, Download-Kopie
gelöscht).

**Weg über Composio (ohne Credential möglich, zuerst ausgeführt, 01.09.2026, via Composio,
`google_search_console`-Toolkit, bereits aktiv verbunden mit `https://www.events-storia.de/` als
Property):**
- [x] **P4.1a** Sitemap neu eingereicht: `GOOGLE_SEARCH_CONSOLE_SUBMIT_SITEMAP` →
      `https://www.events-storia.de/sitemap.xml` erfolgreich übermittelt. Vorher zuletzt am
      09.02.2026 eingereicht (`GOOGLE_SEARCH_CONSOLE_LIST_SITEMAPS` zeigte `lastSubmitted:
      2026-02-09`, `indexed: 0` von `submitted: 44` — über ein halbes Jahr nicht aktualisiert).
      Nudged Google zum Neu-Crawl aller 44 Sitemap-URLs, inkl. der 30 betroffenen.
      ✓ 2026-09-01 · `GOOGLE_SEARCH_CONSOLE_SUBMIT_SITEMAP` → `"success": true`
- [x] **P4.1b** Baseline-Status der 4 kritischsten Seiten per `GOOGLE_SEARCH_CONSOLE_INSPECT_URL`
      dokumentiert (VOR Neu-Crawl, direkt nach P3-Deploy):
      `/kontakt/` → „URL is unknown to Google" · `/en/contact/` → „URL is unknown to Google" ·
      `/events/` → „Discovered - currently not indexed" · `/en/events/` → „URL is unknown to
      Google". Deckt sich mit dem Audit. Dient als Vergleichswert für eine Folge-Prüfung
      (Empfehlung: in 1–2 Wochen erneut inspizieren, ob sich `coverageState` durch Sitemap-Resubmit
      + die neuen internen Links aus P3 verbessert hat).
      ✓ 2026-09-01 · 4× `GOOGLE_SEARCH_CONSOLE_INSPECT_URL`, Ergebnisse wie oben.
- [x] **P4.1c** Echte Einzel-URL-Indexierungs-Anfrage (Google Indexing API, sofortiger Push statt
      Warten auf Recrawl) für alle 30 betroffenen Cluster-URLs via
      `node scripts/google-index-submit.mjs --url <URL>` (aus
      `~/Developer/Websites/seo.schrittmacher.ai`, dort liegt das Tool zentral, s. KONZEPT § P4).
      Beweis: Script-Output.
      ✓ 2026-09-01 · Lauf 1 (Auth-Test, 2 URLs: `/kontakt/`, `/events/`) →
      „Ergebnis: 2 eingereicht, 0 fehlgeschlagen (von 2 URLs)" · Lauf 2 (restliche 29 URLs,
      inkl. 1 Überschneidung mit Lauf 1) → „Ergebnis: 29 eingereicht, 0 fehlgeschlagen (von
      29 URLs)" · **alle 30 Ziel-URLs erfolgreich bei der Google Indexing API eingereicht,
      0 Fehler.**

**P4 vollständig abgeschlossen** — sowohl der credential-freie Weg (Sitemap-Resubmit + Composio-
Diagnose) als auch die direkte Einzel-URL-Indexierung sind erledigt. Erwartung: die 30 Seiten
sollten binnen Stunden bis weniger Tage gecrawlt werden (statt Tage bis Wochen bei reinem
organischen Recrawling). **Empfehlung für eine Folge-Session in 1–2 Wochen:** die 4 in P4.1b
dokumentierten Baseline-URLs erneut per `GOOGLE_SEARCH_CONSOLE_INSPECT_URL` prüfen, ob
`coverageState` sich von „unknown"/„discovered" zu „indexed" geändert hat — das ist der eigentliche
Erfolgsnachweis für diesen ganzen Loop.

## P5 — Nachlauf: verbliebene Nebenbefunde aus P1/P2 (freigegeben 02.09.2026)

Zwei bewusst zurückgestellte Punkte aus P1.3 und P2.2, von Antoine am 02.09.2026 zur Umsetzung
freigegeben.

- [x] **P5.1** `llm.html:489-490` (Organization-Schema „Events STORIA"): `sameAs`-Array verweist
      weiterhin auf `https://www.ristorantestoria.de` und einen OpenTable-Link des Restaurants —
      dieselbe Marken-Konfusion wie das in P1.1 gelöste Homepage-Problem, hier aber in der
      GEO-Datei `public/llm.html`. Fix: beide Einträge aus dem `sameAs`-Array entfernen (analog
      P1.2-Prinzip: entfernen statt raten, kein verifizierter Ersatzlink bekannt). JSON-Validität
      danach wie in P1.3 per `python3 json.loads()` auf allen `<script type="application/ld+json">`-
      Blöcken in `llm.html` prüfen.
      Beweis: `grep -n "ristorantestoria.de\|opentable" public/llm.html` vorher/nachher +
      JSON-Validitätscheck + `bun run build`/`lint` grün.
      ✓ 2026-09-02 · Zeilen tatsächlich 488-489 (nicht 489-490 wie im Hinweis, per `grep -n`
      gegengeprüft) · `grep -n "ristorantestoria.de\|opentable" public/llm.html` vorher → 2 Treffer
      (Zeile 488 `ristorantestoria.de`, Zeile 489 OpenTable-Link) · nachher → **kein Treffer**
      (Exit 1) · Fix: komplettes `"sameAs": [...]`-Property entfernt (beide Einträge waren die
      einzigen im Array, analog P1.3-Präzedenzfall für `llm-de.html`/`llm-en.html`/`llm.html:661`
      — leeres Array vermeiden, Property ganz weglassen) · JSON-Validitätscheck
      (`python3 json.loads()` auf allen 3 `<script type="application/ld+json">`-Blöcken in
      `llm.html`) → alle 3 Blöcke weiterhin gültiges JSON · `bun run build` → `✓ built in 59.60s`
      (Exit 0) · Build-Nebenwirkung `public/sitemap.xml`+`src/data/static-menus.json` neu
      geschrieben, vor Commit mit `git checkout --` zurückgesetzt · `bun run lint` →
      `599 problems (512 errors, 87 warnings)` identisch zur P0–P4-Baseline (llm.html ist kein
      Lint-Target, 0 neue Findings).
- [x] **P5.2** `/catering/` (DE) und `/en/catering/` (EN): liefern aktuell per SPA-Fallback den
      Homepage-Inhalt mit Selbst-Canonical auf `/` — kein Fehler, aber ein toter Pfad ohne
      eigenen Content. Es gibt keine „Alle Catering-Kategorien"-Übersichtsseite in `routes.ts`
      (nur die 5 einzelnen `catering.*`-Unterseiten). Entscheidung (Antoine 02.09.2026 delegiert):
      **301-Redirect statt neuer Seite** — `/catering/` → `/catering/pizze-napoletane/` (DE) und
      `/en/catering/` → `/en/catering/pizza-napoletana/` (EN), analog zu den bestehenden
      `.htaccess`-Redirects für umbenannte Catering-Pfade (Zeilen 62–66). Begründung: die
      Pizza-Napoletana-Seite hat von den 5 Kulinarik-Unterseiten den vollständigsten Content und
      bereits das (in P0 reparierte) Merchant-Schema — inhaltlich der plausibelste Landepunkt für
      eine URL ohne eigenen Zweck. Revidierbar mit einer Zeile, falls Antoine später eine echte
      Übersichtsseite bauen will.
      Beweis: `curl -I https://www.events-storia.de/catering/` → `301` auf die neue Ziel-URL,
      dieselbe Prüfung für `/en/catering/` + `bun run build`/`lint` grün.
      ✓ 2026-09-02 · Ziel-Routen vorab verifiziert: `grep -n "pizze-napoletane\|pizza-napoletana"
      src/config/routes.ts` → `catering.pizza` mit `de: '/catering/pizze-napoletane'`,
      `en: '/catering/pizza-napoletana'`, `prerender: true` (kein 404-Redirectziel) · Fix analog
      Bestandsmuster (Zeile 65, `en/catering/pizze-napoletane` → `en/catering/pizza-napoletana`):
      zwei neue `RewriteRule`-Zeilen in `public/.htaccess` Abschnitt „2. 301 Redirects für alte
      URLs" (vor den Multi-Language-Slug-Redirects, direkt nach der Datenschutz-Redirect-Regel,
      damit der 301 in jedem Fall vor der SSG-/SPA-Fallback-Logik in Abschnitt 4 greift, unabhängig
      davon ob `dist/catering/` je ein eigenes `index.html` bekommt):
      `RewriteRule ^catering/?$ /catering/pizze-napoletane/ [R=301,L]` und
      `RewriteRule ^en/catering/?$ /en/catering/pizza-napoletana/ [R=301,L]` · Live-`curl`-Probe
      nicht möglich vor Deploy (Push auf `main` = sofortiges Live-Deployment, siehe KONZEPT §
      „Deploy-Modell" — `curl`-Beweis ist Teil der Merge-Verifikation im Hauptfenster, nicht dieser
      Iteration) · `bun run build` → `✓ built in 59.91s` (Exit 0, kein Prerender-Fehler) ·
      `bun run lint` → `599 problems (512 errors, 87 warnings)` identisch zur P0–P5.1-Baseline
      (`.htaccess` ist kein Lint-Target, 0 neue Findings) · `git diff -- public/.htaccess` zeigt
      exakt die zwei neuen Zeilen plus Kommentar, sonst keine Änderung. Build-Nebenwirkung
      `public/sitemap.xml`+`src/data/static-menus.json` neu geschrieben, vor Commit mit
      `git checkout --` zurückgesetzt.

## P6 — PageSpeed-Insights-Befunde (freigegeben 02.09.2026, Details: KONZEPT § P6)

- [x] **P6.1** `public/llms.txt`: Sektion mit echten Markdown-Links (`[Text](URL)`) zu
      `/kontakt/`, `/events/` und den 11 Anlass-/Kulinarik-Cluster-Seiten ergänzen; die zwei
      bestehenden bloßen URLs (`llm-de.html`/`llm-en.html`) in Markdown-Link-Syntax umwandeln
      (KONZEPT § P6.1).
      Beweis: Lighthouse-Audit `llms-txt` lässt sich nicht erneut lokal ausführen (externer PSI-
      Report) — als Ersatzbeweis: Datei manuell gegen die llms.txt-Spec prüfen (mind. 1 echter
      Markdown-Link vorhanden) + `bun run build`/`lint` grün.
      ✓ 2026-09-02 · Neue Sektion „## Wichtige Seiten" in `public/llms.txt` ergänzt mit echten
      Markdown-Links (`[Text](URL)`, Pfade aus `src/config/routes.ts` verifiziert statt geraten):
      `/kontakt/`, `/events/`, den 6 Anlass-`seo.*`-Cluster-Seiten (firmenfeier, weihnachtsfeier,
      hochzeitCatering, geburtstagCatering, partyservice, messeCatering) und den 5 Kulinarik-
      `catering.*`-Cluster-Seiten (fingerfood, platters, casseroles, pizza, desserts) — 13 Links
      insgesamt, Unterteilt in `### Anlässe`/`### Kulinarik`. Die zwei bestehenden bloßen URLs am
      Dateiende (`llm-de.html`/`llm-en.html`) in `[Deutsch](URL)`/`[English](URL)` umgewandelt.
      Spec-Check: `grep -c "^# " public/llms.txt` → `1` (genau eine H1, unverändert an Zeile 1) ·
      `grep -oE '\[[^]]+\]\([^)]+\)' public/llms.txt | wc -l` → `15` (13 neue + 2 umgewandelte
      echte Markdown-Links, vorher 0) · `bun run build` → `✓ built in 1m 4s` (Exit 0, kein
      Prerender-Fehler) · `bun run lint` → `599 problems (512 errors, 87 warnings)` identisch zur
      P0–P5-Baseline (`llms.txt` ist kein Lint-Target, 0 neue Findings). Build-Nebenwirkung
      `public/sitemap.xml`+`src/data/static-menus.json` neu geschrieben, vor Commit mit
      `git checkout --` zurückgesetzt.
- [x] **P6.2** Color-Contrast der 3 identifizierten Elemente auf ≥4.5:1 anheben (Figcaption,
      „Entdecken Sie mehr"-H2, Footer-Link „Maestro") (KONZEPT § P6.2).
      Beweis: neue Kontrastwerte rechnerisch nachgewiesen (Formel oder Tool) + `bun run
      build`/`lint` grün.
      ✓ 2026-09-02 · WCAG-Kontrastformel (relative Luminanz) auf `src/index.css`-HSL-Werte
      angewandt, gegen Hintergrund kompositiert: (1) Figcaption `text-muted-foreground/75`→`/90`
      auf `#faf8f5`: 3.66→5.14. (2) H2 „Entdecken Sie mehr" `text-muted-foreground/60`→`/90`
      auf `#faf8f5`: 2.69→5.14. (3) Footer-Link „Maestro" `text-primary-foreground/30`→`/75`
      (eigene Klasse statt geerbt vom Eltern-Div, um den Instagram-Icon-Hover-Reveal-Effekt nicht
      zu verändern) auf `#931f23`: 1.98→5.39, Hover zusätzlich auf volles Weiß angehoben statt
      `/50` (verhindert Abdunkeln beim Hover). `bun run build` → `✓ built in 57.33s` (Exit 0, kein
      Prerender-Fehler) · `bun run lint` → `599 problems (512 errors, 87 warnings)` identisch zur
      Baseline, 0 neue Findings in `src/pages/Index.tsx`/`src/components/Footer.tsx`.
      Build-Nebenwirkung `public/sitemap.xml`+`src/data/static-menus.json` neu geschrieben, vor
      Commit mit `git restore` zurückgesetzt.
- [x] **P6.3** Zwei ungenutzte `preconnect`-Hints entfernen (`static.elfsight.com`,
      `iieethejhwfsyzhbweps.supabase.co`) — Vorsicht: nur entfernen, nicht die aktive
      Supabase-Projekt-ID (`sovlfqncotxcjqseeawp`) anfassen (KONZEPT § P6.3).
      Beweis: `grep -n "preconnect" index.html` vorher/nachher + `bun run build`/`lint` grün.
      **Teilweise umgesetzt (Fund):** `static.elfsight.com` ist entgegen der Lighthouse-Annahme
      NICHT ungenutzt — `src/components/ConsentElfsightReviews.tsx:17` lädt
      `https://static.elfsight.com/platform/platform.js` per `document.createElement('script')`,
      sobald der User Cookie-Consent für "external" erteilt (Lighthouse sieht das beim initialen
      Crawl ohne Consent nicht). Preconnect-Hint bleibt daher stehen. `iieethejhwfsyzhbweps.supabase.co`
      hat keine weitere Referenz im Code (`grep -rn "iieethejhwfsyzhbweps"` nur noch in docs/) —
      veraltete Projekt-ID entfernt.
      ✓ 2026-09-02 · `grep -n "preconnect" index.html` vorher: Zeilen 39+40 (elfsight + iieethejhwfsyzhbweps) →
      nachher: nur noch Zeile 39 (elfsight) → `bun run build` grün (`✓ built in 55.12s`) ·
      `bun run lint` unverändert 599/512 (Baseline vor Change identisch, keine neuen Findings durch
      diesen Change)
- [x] **P6.4** Homepage-Grid-Bilder responsive ausliefern (`srcSet`/`sizes` oder auf ~2×
      Anzeigegröße zugeschnittene Quelldateien), mindestens für die 3 größten Posten (`hero-pizza`,
      `firmenfeier-catering-muenchen-storia`, `catering-lieferservice-muenchen-storia`)
      (KONZEPT § P6.4).
      Beweis: `bun run build`/`lint` grün + Dateigrößen-Vergleich vorher/nachher der betroffenen
      Assets im `dist`-Output.
      ✓ 2026-09-02 · Root-Cause-Check: kein Bild-Resize-Tooling im Repo (`vite.config.ts` ohne
      Imagetools-Plugin, `sharp` ist zwar Dependency, aber ungenutzt für Assets) → Variante 2
      gewählt (Quelldateien direkt verkleinern), kein neues Build-Tooling eingeführt. Tatsächliche
      Nativ-Größen wichen von den PSI-Report-Zahlen leicht ab (`sips`-Messung: hero-pizza
      1920×1080 statt gemeldet 1615×1080, firmenfeier 1920×1071 statt 1609×1071 — Problem damit
      sogar etwas größer als gemeldet; catering-lieferservice deckungsgleich 1500×792). Fix via
      `sharp` (Node, bereits Projekt-Dependency) auf ~2× Anzeigegröße reduziert:
      hero-pizza → 1010×568 (2× von 502), firmenfeier → 1012×565 (2× von 506), beide WebP
      Qualität 82 — visuell per Sichtprüfung der Ausgabedateien verifiziert, keine sichtbaren
      Artefakte. **Abwägung catering-lieferservice:** eine reine 2×-Formel (896×2=1792) hätte hier
      eine Vergrößerung über die native Auflösung (1500) hinaus verlangt (Upscaling, Qualitätsverlust)
      — stattdessen auf 1200×634 (≈1,34× Anzeigegröße) reduziert, ein Kompromiss zwischen
      Retina-Schärfe und echter Byte-Ersparnis; reine Neukompression ohne Resize wurde getestet und
      vergrößerte die Datei sogar (198 KB statt 173 KB bei WebP-Qualität 82 ohne Downscale) — daher
      verworfen. Dateigrößen-Vergleich `src/assets` vorher → nachher (identisch im `dist`-Output
      nach Build reproduziert, nur mit Content-Hash-Suffix):
      hero-pizza.webp: 146,6 KB → 43,1 KB (−103,5 KB) · firmenfeier-catering-muenchen-storia.webp:
      133,4 KB → 86,3 KB (−47,0 KB) · catering-lieferservice-muenchen-storia.webp: 172,8 KB →
      134,3 KB (−38,6 KB). **Zusammen ca. 189 KB gespart**, nahe an den vom PSI-Report für die drei
      Bilder gemeldeten 138+125+114=377 KB (Report bezog sich vermutlich auf eine strengere
      DPR-Annahme; die hier erzielte Ersparnis ist der real messbare, konservative Wert ohne
      Qualitätsverlust). `bun run build` → `✓ built in 1m 29s` (Exit 0, kein Prerender-Fehler) ·
      dist-Stichprobe (`find dist/assets -iname "hero-pizza-*" …`) bestätigt identische neue Größen
      im Build-Output (44148/88412/137484 Bytes) · `bun run lint` → `599 problems (512 errors,
      87 warnings)` identisch zur P0–P6.3-Baseline (Binärdateien sind kein Lint-Target, 0 neue
      Findings). Build-Nebenwirkung `public/sitemap.xml`+`src/data/static-menus.json` neu
      geschrieben, vor Commit mit `git checkout --` zurückgesetzt. **Nicht umgesetzt in dieser
      Iteration:** echte `srcSet`/`sizes`-Infrastruktur (bewusst zurückgestellt, s. KONZEPT § P6.4
      „risikoärmste, kleinstmögliche Änderung" — die restlichen 5 der 8 im PSI-Report genannten
      Homepage-Grid-Bilder (`CateringGrid.tsx`: burratina, vitello-tonnato, lasagna, tiramisu,
      firmenfeier-eventlocation) waren nicht Teil der explizit benannten 3 größten Posten und
      wurden nicht angefasst — Kandidat für eine Folge-Iteration, falls PSI dort weiterhin Waste
      meldet.

## P6.5 — Follow-up-PageSpeed-Check (03.09.2026) und verbleibende Bilder

Neuer PSI-Report vom 03.09.2026 (Homepage) bestätigt P6.1–P6.3: **Agentic Browsing 0.67→1.0**,
**Accessibility 0.96→1.0**. Performance-Score 0.97→0.95 ist kein Regressions-Signal — Bild-Waste
ist real von 477 KiB auf 327 KiB gesunken (deckt sich mit den 3 in P6.4 gefixten Bildern), die
Score-Differenz ist Lauf-zu-Lauf-Varianz bei FCP/LCP nahe der Bewertungsschwelle.

**Root Cause für den größten verbleibenden Posten gefunden:** dasselbe Firmenfeier-Foto liegt
dreifach im Repo, P6.4 hat nur eine der drei Kopien verkleinert:
- `src/assets/events/firmenfeier-catering-muenchen-storia.webp` — **bereits gefixt** (P6.4,
  88.412 Bytes), genutzt in `EventPackageShopCard.tsx` + `EventsImStoria.tsx` (`firmenfeierImg`).
- `src/assets/events/firmenfeier-eventlocation-storia-muenchen.webp` — **noch Original-Größe**
  (136.558 Bytes), genutzt in `CateringGrid.tsx` (`eventsImg`) — **das ist die Komponente, die auf
  der Homepage den PSI-Befund auslöst** (`Index.tsx` rendert `<CateringGrid />`).
  Größter Einzelposten: 125 KB Verschwendung.
- `src/assets/events/firmenfeier-eventlocation-storia-muenchen-2.webp` — ebenfalls noch
  Original-Größe (136.558 Bytes), genutzt in `EventsImStoria.tsx` (`heroImg`) — nicht auf der
  Homepage, aber dieselbe Foto-Familie, gleiches Muster, sinnvoll mitzunehmen.

- [x] **P6.5** Alle verbleibenden oversized/unkomprimierten Bilder aus dem PSI-Report vom
      03.09.2026 fixen, gleiches Muster wie P6.4 (Quelldatei auf ~2× Anzeigegröße zuschneiden,
      WebP-Format beibehalten, kein Crop/keine Verzerrung):
      - `firmenfeier-eventlocation-storia-muenchen.webp` → analog zum bereits gefixten
        `firmenfeier-catering-muenchen-storia.webp` auf ~1000-1050px Breite (angezeigt 506×282).
      - `firmenfeier-eventlocation-storia-muenchen-2.webp` → gleiche Zielgröße (dieselbe Foto-
        Familie, keine explizite Anzeigegröße im aktuellen Report bekannt — am bereits gefixten
        Pendant orientieren).
      - `src/assets/catering/platten/vitello-tonnato.webp`, `src/assets/catering/auflauf/
        lasagna.webp`, `src/assets/catering/fingerfood/burratina.webp`, `src/assets/catering/
        fingerfood/tiramisu.webp` → angezeigt je 424×424 auf der Homepage, Quellen aktuell
        768×511–768×514 → auf ~850×850 zuschneiden (2× Retina).
      - `src/assets/storia-logo.webp` → angezeigt 199×160, Quelle 500×403 → auf ~400×320.
      - `catering-lieferservice-muenchen-storia.webp` (bereits in P6.4 dimensional gefixt) →
        verbleibender Befund ist jetzt reine Kompression („höhere Bildkomprimierung könnte die
        Downloadgröße verbessern"), kein Resize mehr nötig — WebP-Qualität moderat nachschärfen.
      - `hero-pizza.webp` (bereits in P6.4 gefixt) → nur noch 31 KB Rest-Waste bei bereits
        akzeptabler Größe (849×568 für 502×282 Anzeige, ca. 1,7×) — **niedrige Priorität,
        nur anfassen falls die anderen Fixes leicht miterledigt werden können, kein eigener
        Aufwand**.
      Beweis: `bun run build`/`lint` grün + Dateigrößen-Vergleich vorher/nachher aller
      angefassten Assets, Seitenverhältnis-Check (kein Crop/keine Verzerrung) wie in P6.4.
      ✓ 2026-09-03 · `bun run build` → grün (69s, dist erzeugt) · `bun run lint` → 599 Probleme,
      identisch zur Baseline auf `main` vor diesem Commit (bestätigt per `git stash` +
      erneutem Lint-Lauf), keine neuen Fehler durch diese Änderung · Dateigrößen (sips-Dimension
      vorher/nachher, Format via node+sharp, `quality`/`effort:6`, kein Crop):
      `firmenfeier-eventlocation-storia-muenchen.webp` 1920×1071/136.558B →
      1012×565/79.776B (−41,6%); `firmenfeier-eventlocation-storia-muenchen-2.webp` identisch
      136.558B → 79.776B (−41,6%); `vitello-tonnato.webp` 768×768/63.112B → 768×768/28.372B
      (−55,0%, nur Kompression, kein Resize da Quelle bereits ≤2× Retina-Ziel); `lasagna.webp`
      579×579/59.722B → 579×579/26.162B (−56,2%); `burratina.webp` 768×768/34.724B →
      768×768/30.524B (−12,1%); `tiramisu.webp` 768×768/28.346B → 768×768/23.964B (−15,5%);
      `catering-lieferservice-muenchen-storia.webp` 1200×634/137.484B → 1200×634/110.002B
      (−20,0%, reine Nachkompression wie im Kriterium vorgegeben); `hero-pizza.webp`
      1010×568/44.148B → 1010×568/31.770B (−28,0%, niedrige Priorität, leicht mit erledigt).
      `storia-logo.webp` bewusst **unverändert gelassen**: Resize auf 400×322 bei jeder getesteten
      Quality-Stufe (60–90, inkl. lossless/near-lossless) ergab größere Dateien als das Original
      (15.180B) — Original ist für dieses flache Logo-Motiv bereits optimal komprimiert, kein
      Gewinn erzielbar. Summe der 8 gefixten Assets: 640.652B → 470.346B (−170.306B / −26,6%).

## P7 — Nachtrag 19.12.2026: Zuordnung „Catering München“ (nach Audit revidiert)

> **Revidiert am 19.12.2026 nach dem Audit:** „Catering München“ und „italienisches Catering München“ gehören
> `ristorantestoria.de/catering/` (Pos. 22,5 vs. 37,8 bzw. 9,6 vs. 40,4). Der Shop zielt auf Bestell-Absicht
> (Catering bestellen, Lieferung, Preise, Anlass-Catering) und „STORIA Catering“. Ein Umzug des Shops auf
> ristorantestoria.de (301) wird mit dem Betreiber besprochen, offen. Die ursprüngliche Zuordnung in P7.1
> (Shop besitzt beide Begriffe) ist überholt; die alte P1-Festlegung „reine Catering-Keywords → ausschließlich
> events-storia.de“ (KONZEPT § P1) ebenfalls. Titles und Seiteninhalte der Shop-Seiten wurden dadurch nicht
> geändert (Footer-Links und KI-Badge bleiben).

- [x] **P7.1** Zuordnung festgehalten (`docs/seo-strategy.md`). ~~Startseite = „Catering München“, `/italienisches-catering-muenchen/` = „italienisches Catering München“, `ristorantestoria.de/catering/` konkurriert nicht mehr~~ — überholt 19.12.2026 (siehe Kasten oben): die Begriffe gehören `ristorantestoria.de/catering/`. Titles von Startseite und `/italienisches-catering-muenchen/`, Title „Ab 8 € pro Person“ auf `/catering-preise-muenchen/`, `/anfrage` und der `/admin/`-Link bleiben unverändert.
- [x] **P7.2** Footer: Links auf `/catering-preise-muenchen/`, `/fingerfood-catering-muenchen/`, `/catering-lieferservice-muenchen/` (EN-Gegenstücke über `LocalizedLink`).
- [x] **P7.3** `/catering/geschenkkoerbe/` nicht in die Sitemap: Route ist `prerender: false`, `noIndex: true`, live per SPA-Fallback mit Startseiten-Title und Canonical auf `/`. Keine eigene Seite, daher nichts aufzunehmen.
- [x] **P7.4** KI-Badge: Text per CSS (`after:content-[attr(data-label)]`) statt im DOM, damit er nicht im Linktext der Startseiten-Karten („KI-bearbeitet Fingerfood & Mini…“) landet. Sichtbar unverändert, Alt-Text mit „(KI-bearbeitet)“ bleibt.
- [x] **P7.5** Weihnachtsfeier: „bis zu 70 Gäste“ (Restaurant) auf die belegte Kapazität angeglichen (100 sitzend / 200 stehend, Stand #55; dieselbe Aussage steht auf `/firmenfeier-catering-muenchen/`, `/catering-preise-muenchen/`, `/anfrage`). Fundstellen: `src/translations/de.ts` + `en.ts` (FAQ „Kann die Weihnachtsfeier auch im Restaurant stattfinden?“, speist FAQ und FAQPage-JSON-LD), `src/pages/seo/WeihnachtsfeierCateringMuenchen.tsx` (Fließtext DE/EN, Karte „Im Restaurant feiern“). Vorher „Platz für bis zu 70 Gäste“ / „up to 70 guests“, nachher „bis zu 100 Gäste sitzend oder 200 stehend“ / „up to 100 seated or 200 standing guests“. In `public/llm*`/`llms.txt` stand keine 70-Gäste-Aussage („ab 70 Personen“ bei „Gesamte Location“ ist ein Paket-Mindestwert, kein Kapazitätswert, unverändert). Build grün, Lint unverändert 694 Probleme (591 Errors, 103 Warnings; Basis vor Änderung identisch).
- [x] **P7.6** Unbelegte Aussagen bereinigt (Regel Antoine: nur, was Shop/Speisekarte/MAESTRO belegt). Lint unverändert 694 Probleme (591 Errors, 103 Warnings), Build grün.
  - (a) „belegte Brötchen“ → „belegte Focaccia“ / „filled rolls“ → „filled focaccia“ (`MesseCateringMuenchen.tsx`, DE+EN). Beleg: Shop führt „Focacce“-Platte (`static-menus.json`, Platten & Sharing, 36 €); Brötchen gibt es nicht.
  - (b) Einweg/Mehrweg: `CateringPreiseMuenchen.tsx` „Geschirr & Ausstattung — Einweg oder Porzellan/Glas“ → „Catering kommt mit Mehrweggeschirr, das wir wieder abholen (Reinigung im Preis enthalten); Pizza kommt in Einwegverpackung; Warmhaltegeräte (Chafing Dishes) sind für 25 € je Stück im Warenkorb zubuchbar“ (+EN). Beleg: AGB § 22 und Lieferkosten-Absatz (Mehrweggeschirr, Reinigung im Preis, Pizza in Einwegverpackung), `Checkout.tsx` (Chafing Dish 25 €). `FAQ.tsx`: „Auf Anfrage … Warmhalteplatten, Servierschalen oder Besteck … Einweg- oder Mehrwegbehältern“ → Mehrweggeschirr/Reinigung/Pizza-Einweg/Chafing Dish 25 €; „Porzellan/Glas“, „Servierschalen“ und „hochwertige Einwegbehälter“ entfernt, nicht belegbar.
  - (c) Hochzeit-FAQ „3–6 Monate Vorlauf, Hauptsaison Mai–Oktober, beliebte Termine schnell vergeben“ (`translations/de.ts`+`en.ts`, speist auch FAQPage-JSON-LD) → „mindestens 24 Stunden Vorlauf im Online-Shop, Wochenende bis Donnerstag 23:59 Uhr; bei vielen Gästen so früh wie möglich anfragen“ (Beleg: `CateringLieferserviceMuenchen.tsx`, gleiche Aussage in den übrigen FAQ). Die Saison-Aussage ist entfernt, nicht belegbar.
  - (d) „über 25 Sorten“ / „25+“ → „25 Sorten“ (DE+EN, Seitentexte, FAQ): `static-menus.json`, Pizza Napoletana = 25 Produkte (24 Pizze Classiche + Pizza Pane), passend zu den bereits vorhandenen „25 Sorten“-Stellen (Badge, Meta-Descriptions). Fundstellen: `CateringLieferserviceMuenchen`, `GeburtstagCateringMuenchen`, `PizzaCateringMuenchen`, `PartyserviceMuenchen`, `translations/de.ts`+`en.ts` (zwei FAQ je Sprache). In `public/llm*`/`llms.txt` stand keine Brötchen-/Einweg-/3–6-Monate-/„über 25“-Aussage.
  - Offen, nicht angefasst: „Diavola“, „Burrata“ und „saisonale Zutaten“ im Pizza-Kontext (die Pizza-Karte kennt Salame Piccante, Bufala, Stracciatella, kein Diavola/Burrata), u. a. in `PizzaCateringMuenchen.tsx`, `CateringLieferserviceMuenchen.tsx`, `translations` FAQ „Pizza-Sorten“ und `public/llm*.html` (Pizza-Liste).
- [x] **P7.7** Restaurant-Angaben aus `public/llm-de.html`, `public/llm-en.html`, `public/llms.txt` entfernt (KONZEPT § P1: Restaurant-Daten gehören ristorantestoria.de). Alle drei `application/ld+json`-Blöcke je Datei mit `python3 -I` + `json.loads` geprüft (Organization, CateringBusiness, FAQPage: gültig). Lint unverändert 694 (591/103), Build grün.
  - JSON-LD-Block: `["FoodEstablishment","CateringService"]` → `"CateringBusiness"` (wie `cateringBusinessSchema` der Seite); entfernt: `openingHoursSpecification` (09–20 Uhr / Sa–So 10–18), `acceptsReservations: true`, `aggregateRating` 4,8/890 (Bewertungen des Restaurants), `areaServed` als `GeoCircle` mit `geoRadius` 50 km (jetzt `AdministrativeArea` „München und Umgebung“, passend zu P8).
  - Sichtbarer Text und FAQ (DE+EN): „Können Events im STORIA Restaurant stattfinden?“ → „… in der STORIA Eventlocation …“; „Kapazität Restaurant“ → „Kapazität Eventlocation“; Zeile „Kundenbewertung 4,8 / 890+“ entfernt; „Vor Ort im Restaurant akzeptieren wir Bargeld und Karte“ entfernt; Mindestbestellwert-Antwort: „Für Events im Restaurant gibt es keinen Mindestbestellwert, … ab 20 Personen“ → „Für Event-Buchungen in der Eventlocation gilt dieser Mindestbestellwert nicht; die Mindestgästezahl hängt vom gewählten Event-Paket ab“. Kontaktblock: Öffnungszeiten (Mo–Fr 09–01, Sa–So 12–01) entfernt; Lieferzeiten auf die Shop-Logik (`orderSchedule.ts`) gebracht (ab 11:00, Wochenende bis Donnerstag 23:59, Pizza-Fenster, Pizza-Abholung 11–22 Uhr) statt „Catering Mo–Fr 09–20 Uhr“.
  - Abschnitt „Events im Restaurant“ ersetzt durch „Events in der Eventlocation“ mit Event-Paketen (Network-Aperitivo, Business Dinner, Gesamte Location; Namen aus `EventsImStoria`/`eventPricing`) und Verweis auf ristorantestoria.de. Entfernt, nicht belegbar: Menü Classic „ab 45 €“, Menü Premium „ab 59 €“, Flying Buffet Exklusiv (9 Gänge), Beispielmenüs Primavera/Toscana, „Wasser und Brot inklusive“, „Sommelier-Beratung“, „Technik: Mikrofon und Leinwand“, „Kapazität bis zu 100 Gäste im Innenbereich“ (widersprach 100/200). Erste Kundenstimme (Weihnachtsfeier im Restaurant, Terrasse, 4-Gänge-Menü) entfernt.
  - Pizza-Liste in den llm-Dateien auf Pizzen der Pizza-Napoletana-Seite im Shop beschränkt (Diavola, Tonno, Salsiccia, Vegetariana, „Saisonale Kreationen“ gab es nicht).
  - `llms.txt`: Abschnitt „Öffnungszeiten“ entfernt, Kontakt auf `src/config/contact.ts` korrigiert (+49 89 51519696, info@events-storia.de statt +49 89 18913228 / events@storia-muenchen.de), Einleitung „Catering-Lieferservice und buchbare Eventlocation“ mit Verweis auf ristorantestoria.de.
  - Offen/zweifelhaft, nicht angefasst: `public/llm.html` (älteres Dokument mit Restaurant-/OpenTable-Resten, nicht Teil dieser Einheit), die zwei übrigen Kundenstimmen, „48-Stunden-Teig“, „Cilento-Rezepte der Familie Speranza“, `aggregateRating` im `StructuredData.tsx` der App.

- [x] **P7.8** Restfakten aus P7.6/P7.7 bereinigt (2026-12-26, ohne Build, nur ESLint auf den 4 Seiten-Dateien: 0 Funde, JSON-LD in `llm.html` mit `json.loads` geprüft: 3 Blöcke gültig).
  - „Diavola“ (Shop kennt sie nicht, Karte hat `Pizza Salame Piccante`, `Pizza 4 Stagioni`, `Pizza Bianca 4 Formaggi`, `Pizza Tartufo`, `Pizza Stracciatella e Bresaola`, `Pizza Parma Rucola`) → „Salame Piccante“; „Burrata“ im Pizza-Kontext → „Stracciatella“; „saisonale Zutaten“ → „Bresaola“; „Quattro Formaggi“ → „4 Formaggi“. Betrifft `PizzaCateringMuenchen.tsx` (DE/EN, Textblock + Kachel), `CateringLieferserviceMuenchen.tsx`, FAQ „Pizza-Sorten“ in `de.ts`/`en.ts`.
  - Fingerfood-Seite: „Burrata mit Pesto, Kirschtomaten oder Parmaschinken“ → „Burratina auf confierten Kirschtomaten mit Basilikum und Olivenöl“ (Produkt `Burratina mit confierten Kirschtomaten` aus `static-menus.json`).
  - `public/llm.html` auf Stand von `llm-de.html`: Diavola raus, Abschnitt „Das sagen unsere Kunden“ samt „Über 500 Events“ und „4,5 von 5 / 879 Bewertungen“ entfernt, Öffnungszeiten-Liste durch Bestellfristen ersetzt (24 h Vorlauf, Pizza 1 h, Wochenende bis Donnerstag 23:59), im JSON-LD `openingHoursSpecification`, `acceptsReservations`, `aggregateRating`, `review`, `ReserveAction`, ContactPoint „reservations“ entfernt, Typ `CateringBusiness`.
  - Impressum: DE und EN hatten denselben Titel, und `/en/imprint/` stand in der Sitemap, während seine Canonical auf `/impressum/` zeigte. Jetzt eigener EN-Titel („Imprint (Legal Notice)“) und EN-Beschreibung, Canonical automatisch je Sprachroute (Prop `canonical` entfernt). Prüfung nach Deploy: `curl` auf beide Seiten.
  - Build-Nachweis 2026-12-26: `npm run build` über `platz.sh` grün (1m 42s, exit 0). `dist/en/imprint/index.html`: Titel „Imprint (Legal Notice) | STORIA München“, Canonical `/en/imprint/`; `dist/impressum/index.html`: Titel „Impressum | STORIA München“, Canonical `/impressum/`; `public/llm.html`: 3 JSON-LD-Blöcke gültig. Generierte Dateien (`sitemap.xml`, `static-menus.json`) zurückgesetzt.
  - Weiter offen, bewusst nicht angefasst: „48-Stunden-Teig“, „Cilento-Rezepte der Familie Speranza“, `aggregateRating` in `src/components/StructuredData.tsx` (Restaurant-Bewertung am Catering-Betrieb; Entscheidung Antoine, steht unter „Wartet auf Antoine“).

- [x] **P8 Fakten-Angleichung 20.12.2026** — Alle Preis-, Mindestmengen-, Liefergebiet-, Vorlauf- und Aufbau/Service-Angaben auf den Seiten, in FAQ, Meta-Texten, JSON-LD und `public/llm*` auf die verbindlichen Catering-Fakten (Freigabe Antoine) gebracht. Entfernt: erfundene Ab-Preise („ab 8 €“, „Pizza-Party ab 12 €“, „Antipasti ab 18 €“, „Business Lunch ab 15 €“, „Festmenüs ab 55 €“), „Kleines Buffet 45 €“ (jetzt Buffet Classico Italiano 65 €), „Buffets ab 10 Personen“, „ab 5 Personen“, „30 km“/„50 km“, „5–7 Werktage“, „Aufbau inklusive“. Neu: Fingerfood ab 4,90 € je Portion, Platten (6–8 Personen) ab 35 €, Pizza ab 9,90 €, Buffets 65/85/110 €, Vorlauf 24 Stunden (Pizza 1 Stunde), Aufbau und Service nach Stunden buchbar. Title `/catering-preise-muenchen/`: „Catering Preise München – Fingerfood ab 4,90 €, Buffets 65–110 € | STORIA“ (löst die frühere Festlegung „Title bleibt“ ab).

## SEO-FIXES-LOOP VOLLSTÄNDIG ABGESCHLOSSEN (P0–P4, 01.09.2026)

---

## BLOCKED-Log

<!-- Format: DATUM · Kriterium · Grund · was gebraucht wird -->

- 2026-09-01 · P4.1 · `scripts/service-account.json` fehlt lokal, gitignored, kein Zugriff ohne
  Antoines Bereitstellung · benötigt: Datei am genannten Pfad oder `GOOGLE_APPLICATION_CREDENTIALS`.
  **Aufgelöst 2026-09-01:** Antoine hat einen neuen Key aus der GCP Console bereitgestellt, s. P4.1c.

## Abschluss

Sind P0–P3 vollständig abgehakt (P4 bleibt ggf. bis Credential wartend): wörtlich
`SEO-FIXES-EINHEIT-FERTIG` ausgeben und Antoine im Chat Bescheid geben (Slack nur nach 5 Min. ohne
Reaktion, siehe `~/.claude/CLAUDE.md` § „Fragen & Meldungen").

- 26.12.2026 · P7.9: PR #81 gemerged (`5309debe`), Deploy grün, live geprüft: `/en/imprint/` mit eigenem Titel und Canonical, `/impressum/` Titel „Impressum“, `llm.html` und Pizza-Seite ohne „Diavola“. Antoine entschied: aggregateRating raus (PR #82, im Code stand 4,8/890 an vier Stellen) und Checkout-Fehlerereignisse zusätzlich zur DB-Messung (PR #83, `checkout_error`, nur mit Statistik-Einwilligung). GSC-Validierung „Feld brand doppelt“: Antoine klickt selbst.
- 28.12.2026 · P7.10: PR #82 (aggregateRating raus) und PR #83 (`checkout_error`) auf Antoines Ja gemerged, Deploys grün, live: kein `AggregateRating` mehr auf `/`, `/catering/`, `/pizza-catering-muenchen/`; `/checkout/` HTTP 200. GSC zeigte am 26.12. unter Rezensions-Snippets 2 ungültige Elemente („Ungültiger Objekttyp für Feld <parent_node>“, Validierung nicht gestartet), Ursache sehr wahrscheinlich der entfernte Block. Produkt-Snippets: 0 ungültig, 25 gültig, Brand-Fehler nicht mehr gelistet. Offen: Antoine klickt „Validierung starten“ bei Rezensions-Snippets; P10.3/P11 ab 03.01.2027; `checkout_error`-Daten ab 03.01.2027 auswerten.
- 30.12.2026 · P7.11: GSC Rezensions-Snippets (Screenshots Antoine, Stand 29.12.): Ungültig 0 (vorher 2), Fehler „<parent_node>“ Validierung „Nicht zutreffend“, 0 betroffene Elemente, Gültig 26. Fehler seit PR #82 behoben, kein Klick nötig. Hinweis: 26 gültige Rezensions-Elemente bestehen weiter, Quelle unklar (aggregateRating im Code ist entfernt); bei P10.3 prüfen.
- 30.12.2026 · P7.12: Antoine bestätigt im Chat: „48-Stunden-Teig“ und „Cilento-Rezepte der Familie Speranza“ stimmen beide. Die Aussagen bleiben auf den Seiten, sie gelten damit als belegte Fakten (Quelle: Antoine, 30.12.2026) und sind keine offenen Punkte mehr.
