# LOOP — Shop-Umsatz events-storia.de

Bauplan: `docs/KONZEPT-SHOP-UMSATZ.md` (dort stehen die verifizierten Ursachen — vor jedem
Kriterium lesen). Weicht dieser Log vom Konzept ab, gilt das Konzept.

**Ziel:** mehr Käufe im Shop (Katalog `/catering/*` → Kasse `/checkout`), nachrangig mehr Aufrufe.
**Ø-Bestellwert 1.232 €** — ein gewonnener Checkout schlägt jede Ranking-Verbesserung.

**Deploy-Modell:** Push auf `main` = sofortiges Live-Deployment (SFTP, kein CI-Gate). Bündelung
„ein PR je Einheit" gilt strikt.

**Beweis-Standard:** `bun run build` + `bun run lint` (Baseline: 599 problems / 512 errors /
87 warnings — identisch = grün, neue Findings in berührten Dateien = rot). `bun` ggf. über
`export PATH="$HOME/.bun/bin:$PATH"`. Build schreibt `public/sitemap.xml` und
`src/data/static-menus.json` neu — vor dem Commit mit `git checkout --` zurücksetzen, außer das
Kriterium ändert die Sitemap-Logik selbst.

---

## P7 — Kauf-Messung verifizieren 🔒 GATE: blockiert P8

- [ ] **P7.1** Reale Bestellungen 17.06.–14.09.2026 aus Supabase zählen (Zugriff **nur** über
      Composio/Konnektoren, nie 1Password) und gegen GA4 `purchase` = 2 stellen.
      Beweis: Query-Ergebnis (Anzahl + Summe) im Wortlaut, daneben der GA4-Wert.
      ✓ 2026-12-20 · Tabelle `public.catering_orders` (events-storia-Supabase), Zeitraum
      `created_at >= 2026-06-17 AND < 2026-09-15`, nur lesend, nur Aggregate:
      **6 Bestellungen, 0 mit `is_test`**, davon (a) **3** `status=completed`,
      `payment_status=paid`, Stripe-Zahlung vorhanden, Summe **3.085,80 €** (26.06. bis 24.07.);
      (b) **2** `status=completed`, `payment_status=pending`, keine Stripe-Zahlung, Summe
      **735,80 €** (19.06. und 26.06.); (c) **1** `status=cancelled`, `pending`, **459,85 €**
      (22.07.). Ohne Storno: 5 Bestellungen, **3.821,60 €**. Vergleich: GA4 `purchase` = **2**
      (Wert aus `docs/KONZEPT-SHOP-UMSATZ.md`, nicht neu abgerufen). Monatsverlauf echter
      Bestellungen 2026: Feb 6, Mär 16, Apr 8, Mai 4, Jun 7, Jul 3, **Aug 0**, Sep 2, Okt 2,
      Nov 24, Dez 6 (bis 20.12.). Zugriffsweg: siehe BLOCKED-Log (Composio-Supabase-Verbindung
      hat keinen Zugriff auf das Projekt).
- [ ] **P7.2** Ergebnis bewerten und Weg festlegen — **Antoine berichten, bevor P8 startet**:
      (a) reale Conversion ähnlich schlecht → P8 wie geplant;
      (b) Käufe real deutlich höher → P8 wird Tracking-Fix (serverseitiges `purchase` aus dem
      Stripe-Webhook via Measurement Protocol), Schwerpunkt rückt zu P9/P10.
      Beweis: Entscheidung + Begründung hier eingetragen.
      ✓ _offen: Antoine berichten, bevor P8 startet_ · Einschätzung 2026-12-20: Fall (a) trifft im
      Kern zu. Real gab es im Zeitraum 3 bezahlte und 2 weitere abgeschlossene Bestellungen
      (GA4: 2), also ein kleiner Messfehler (1 bis 3 fehlende Käufe), aber keine „deutlich
      höheren" Käufe. Die Conversion ist auch real niedrig (Ø 5 Bestellungen in 3 Monaten, im
      August keine). Empfehlung: P8 wie geplant, zusätzlich als Nebenpunkt prüfen, warum GA4 nicht
      alle Käufe sieht und warum 2 Bestellungen als `completed` mit `payment_status=pending`
      und ohne Stripe-Zahlung stehen. Entscheidung Antoine: _P8 wie geplant starten_ (Karte, 2026-12-26, über Koordinations-Session). Nebenpunkte
      (GA4 sieht nicht alle Käufe; 2 Bestellungen `completed` ohne Zahlung) bleiben offen, siehe P8.1.

## P8 — Checkout-Abbruch (erst nach P7.2)

> **Messpunkt fällig ab 12.01.2027 (Antoine: wieder vorlegen):** Seit 28.12.2026 (#83) schreibt der Checkout
> `checkout_error` (nur mit Statistik-Einwilligung). Stand 02.01.2027: 0 Ereignisse (nur 2 `begin_checkout`), zu früh.
> Ab ~12.01. in GA4 (Property `516232242`) nach `checkout_error` je Fehlerart auswerten, bevor P8.2 den
> „größten Abbruchschritt“ festlegt. Hintergrund: 52 Nutzer `begin_checkout` (Okt–Dez) vs. 16 `purchase`.

- [x] **P8.1** Diagnose vor Therapie: vorhandene Schritt-Instrumentierung auswerten
      (`funnel_step_view` 25 Events/4 Nutzer, `funnel_step_complete` 14/4, `funnel_drop` 6/4,
      `funnel_prefilled` 5/4) — welcher Schritt verliert die meisten Nutzer?
      Beweis: GA4-Auswertung je Schritt, benannter größter Abbruchpunkt.
      ✓ 2026-12-26 (GA4 `properties/516232242`, 20.09.–25.12.2026, Nutzer):
      `add_to_cart` 48 (59 Sitzungen) → `begin_checkout` 49 (85 Sitzungen) → `purchase` 14.
      Von 49 Nutzern, die den Checkout öffnen, kaufen 14 (29 %), 35 steigen aus. Desktop: 30 →
      8 (27 %), mobil: 19 → 6 (32 %), also kein Geräteproblem. `begin_checkout` feuert bei jedem
      Laden der Checkout-Seite mit Artikeln (`Checkout.tsx:334`), nicht erst nach Kontaktdaten.
      `funnel_*`-Events (Jahr 2026): `funnel_step_view` 124/19 Nutzer, `funnel_step_complete`
      57/11, `funnel_drop` 27/14, `funnel_prefilled` 22/15. **Quelle gefunden (2026-12-26):** das
      sind Events des alten mehrstufigen **Anfrage-Funnels** (`FunnelShell`, `src/pages/anfrage/funnel/`,
      am 29.06.2026 entfernt, siehe Kommentar in `src/pages/anfrage/FunnelSlot.tsx`). Sie messen
      **nicht** den Shop-Checkout und sind für P8 unbrauchbar. Der Shop-Checkout (`Checkout.tsx`)
      hat keine Schritt-Instrumentierung, nur `begin_checkout` und `purchase`.
      Auffällig: GA4 `purchase` 14 vs. rund 34 echte Bestellungen seit 20.09. (Sep 2, Okt 2,
      Nov 24, Dez ca. 6): GA4 sieht etwa 40 %. Folge: die 29 % sind nach oben verzerrt, der echte
      Abbruch ist kleiner.
      **Ergebnis:** größter messbarer Abbruchpunkt ist **Checkout geöffnet → Bestellung** (35 von
      49 Nutzern). Eine feinere Aussage (welches Feld, welcher Schritt) ist mit den vorhandenen
      Daten nicht möglich. Konsequenz für P8.2: zuerst die Messlücke schließen (Feld-/Fehler-Events
      im Checkout, serverseitiges `purchase`), dann nach 14 Tagen Daten den einen Abbruch beheben.
      Kein Blind-Umbau.
- [ ] **P8.2** Den **einen** größten Abbruchschritt beheben. Kein Blind-Umbau des Checkouts.
      Beweis: Diff + Build/Lint grün + Beschreibung, was der Nutzer jetzt anders erlebt.
      ✓ _ausstehend_
- [x] **P8.3** Nebenbefund `remove_from_cart` (19 von 28 Warenkorb-Nutzern entfernen wieder etwas)
      prüfen: Preis-/Mengen-/Mindestbestellwert-Überraschung im Warenkorb?
      Beweis: Fund dokumentiert, Fix oder begründete Zurückstellung.
      ✓ 2026-12-26 zurückgestellt, kein Fehler gefunden. `remove_from_cart` feuert bei jedem
      Entfernen und auch beim Herunterzählen der Menge auf 0 (`CartContext.tsx:194`, über
      `updateQuantity`). GA4 20.09.–25.12.: 79 Entfernen-Events (17 Nutzer) gegen 322
      `add_to_cart` (48 Nutzer), also normales Korb-Zusammenstellen (jedes „+“ ist ein Add-Event).
      Ein Hinweis auf Preis- oder Mindestbestellwert-Überraschung ergibt sich daraus nicht;
      dafür bräuchte es den Grund beim Entfernen (nicht erfasst). Mit P8.2 mitmessen.
- [x] **P8.4** Kontaktformular: `form_start` 46 Nutzer → `generate_lead` 6 = 87 % Abbruch.
      Ursache suchen (Pflichtfelder, Validierung, Turnstile/Captcha, Fehlermeldungen).
      Beweis: Fund + Fix oder begründete Zurückstellung.
      ✓ 2026-12-26 **Messartefakt, kein Abbruchproblem.** (1) `form_start` ist das automatische
      GA4-Ereignis („Erweiterte Messung“) und zählt jede erste Formular-Interaktion auf jeder
      Seite, nicht nur das Kontaktformular. (2) Das Kontaktformular ist das MAESTRO-Widget (Shadow
      DOM, `EventContactForm.tsx`); `generate_lead` kommt nur über `MaestroInquiryBridge.tsx` bei
      `MAESTRO_INQUIRY_SUBMITTED`. (3) Echte Anfragen in `event_inquiries` seit 20.09.2026:
      **50** (49 `website`, 1 `reisegruppen`; Sep 14, Okt 16, Nov 13, Dez 7), GA4 `generate_lead`
      im selben Zeitraum: **2**. GA4 sieht also nur etwa 4 % der Anfragen. (4) **Hauptursache für
      die Untererfassung:** `gtag.js` lädt erst nach Einwilligung „Statistik“ (`GoogleAnalytics.tsx`,
      Consent Mode v2, Default denied); alle anderen Besucher sind in GA4 unsichtbar. Das erklärt
      auch den Kauf-Messfehler (14 von rund 34). Folge für alle Conversion-Zahlen in diesem Loop:
      GA4-Quoten sind Quoten der Einwilligenden und nicht auf alle Besucher übertragbar. Ein Fix
      am Formular ist nicht angezeigt. Echte Wirkungsmessung läuft künftig über die Datenbank
      (Bestellungen, `event_inquiries`) statt über GA4.

## P9 — Prerender-Race beheben

- [x] **P9.1** `usePrerenderReady` (`src/hooks/usePrerenderReady.ts`) feuert nicht mehr nach festem
      100-ms-Timeout, sondern erst wenn die Daten der jeweiligen Seite geladen sind. Muster aus
      `~/Developer/Websites/ristorantestoria.de/prerender.js` übernehmen (KONZEPT § P9) —
      Daten **vor** dem Render holen, je Call try/catch mit Fallback, harter `process.exit()`.
      Beweis: Diff + Build grün.
      ✓ 2026-12-20 (Entscheidung an Claude delegiert) · PR #55 (86f75198, 12.12.2026) hat den festen 100-ms-Timeout
      ersetzt: der Hook wartet jetzt auf ein gerendertes `<h1>` plus Helmet-Canonical (`data-rh`)
      passend zum Pfad, danach 400 ms Beruhigung, Fallback nach 20 s. Das Muster „Daten **vor**
      dem Render holen, je Call try/catch, harter `process.exit()`" aus ristorantestoria.de ist
      **nicht** übernommen. Die Wirkung ist belegt (P9.2 bis P9.4 unten). **Entscheidung: kein
      Umbau.** Begründung: Die Katalogdaten der Shop-Seiten (`src/pages/catering/*`) kommen aus der
      Build-Momentaufnahme `src/data/static-menus.json` (`scripts/fetch-menu-data.ts`,
      `src/hooks/useCateringMenus.ts`); in den Katalogseiten gibt es kein `supabase.from` und
      kein `useQuery`, also keine Live-Abrufe während des Renderns. Der Befund „Fallback-Titel"
      kam vom Render-Zeitpunkt
      (lazy Route noch nicht geladen), und genau den schließt der Hook jetzt. `npm run
      verify:prerender` (aus #55) prüft `dist` nach jedem Build. Wiedervorlage: sobald Inhalte
      beim Prerender aus dem Admin live nachgeladen werden sollen, dann Muster aus
      ristorantestoria.de nachziehen.
- [x] **P9.2** **Blast-Radius-Prüfung — der eigentliche Beweis.** Nach dem Build alle 44
      Sitemap-URLs gegen den `index.html`-Fallback-Titel prüfen. Erwartung: 0 Treffer.
      ```bash
      FALLBACK="STORIA Catering &amp; Events – Italienisches Catering München | Fingerfood, Pizza, Buffets"
      for u in $(curl -s https://www.events-storia.de/sitemap.xml | grep -oE "<loc>[^<]*</loc>" | sed 's/<[^>]*>//g'); do
        t=$(curl -s --max-time 12 "$u" | grep -oE "<title>[^<]*</title>" | head -1 | sed 's/<[^>]*>//g')
        [ "$t" = "$FALLBACK" ] && echo "FALLBACK: $u"
      done
      ```
      Ausgangswert 15.09.2026: **12 von 44** betroffen (`/en/`, `/events/`, `/en/events/`,
      `/catering/buffet-platten/` + EN, `/catering/pizze-napoletane/` + EN, `/faq-catering-muenchen/`
      + EN, `/firmenfeier-catering-muenchen/` + EN, `/pizza-catering-muenchen/`).
      Beweis: Befehlsausgabe vorher/nachher.
      ✓ 2026-12-20 · Live-Abruf aller URLs der ausgelieferten Sitemap (jetzt **46** statt 44, je
      `curl` mit User-Agent, 6 parallel): **0 von 46** tragen den Fallback-Titel (vorher 12 von 44).
      Kein Titel leer, alle 46 abgerufen. Fallback-Titel auf `main` (`index.html`) unverändert
      `STORIA Catering & Events – Italienisches Catering München | Fingerfood, Pizza, Buffets`,
      Vergleich nach `&amp;`-Dekodierung. Nebenbefunde (kein Teil von P9): (1) `/impressum/` und
      `/en/imprint/` haben denselben Titel `Impressum | STORIA München`, und `/en/imprint/` steht
      in der Sitemap, obwohl sein Canonical auf `/impressum/` zeigt. (2) 20 von 46 Titeln sind
      länger als 60 Zeichen (längster: `/en/corporate-event-catering-munich/`, 81).
- [x] **P9.3** Startseite trägt wieder ihr vollständiges Schema (aktuell nur ein `WebPage`-Block —
      CateringBusiness/Organization/FAQ aus P0/P1 kommen im HTML nicht an).
      Beweis: JSON-LD-Typen der ausgelieferten Startseite vorher/nachher.
      ✓ 2026-12-20 · Ausgelieferte Startseite `https://www.events-storia.de/`: 3 JSON-LD-Blöcke,
      alle gültiges JSON. Enthalten: `WebPage`, `CateringBusiness`, `Organization`, `FAQPage`
      (5 `Question`), `OfferCatalog`, `AggregateRating`, `PostalAddress` u. a. Vorher: nur
      ein `WebPage`-Block.
- [x] **P9.4** `/catering/pizze-napoletane/` liefert wieder 25 Produkte mit Merchant-Feldern aus
      (`brand` genau einmal je `@id`, `hasMerchantReturnPolicy`/`shippingDetails`/`validFrom` in
      `offers` — die P0.2/P0.3-Fixes sind im Code, kommen aber nicht ins HTML).
      Danach in GSC die Validierung für „Feld `brand` doppelt" (25 Elemente) starten.
      Beweis: Produkt-`@id`-Zählung im ausgelieferten HTML + GSC-Validierung angestoßen.
      ✓ _HTML-Teil 2026-12-20, GSC-Validierung offen_ · Ausgelieferte Seite
      `/catering/pizze-napoletane/`: 27 JSON-LD-Blöcke, alle gültiges JSON, **25** `Product` mit
      **25** verschiedenen `@id`; 25 mit `brand` (je Produkt ein `Brand`, keine `@id` doppelt),
      25 mit `hasMerchantReturnPolicy`, 25 mit `shippingDetails`, 25 mit `validFrom` bzw.
      `priceValidUntil`. Offen: in der Search Console die Validierung für „Feld `brand` doppelt"
      starten. Der GSC-Konnektor war in dieser Session nicht erreichbar, das macht Antoine
      oder eine Session mit GSC-Zugriff.
      ✓ 2027-01-02 · GSC-Validierung **nicht nötig**: Antoines Screenshots (Stand 31.12.2026) zeigen
      „Produkt-Snippets“ **0 ungültig, 25 gültig** („in den letzten 90 Tagen keine Probleme“) und
      „Händlereinträge“ ohne Fehler. URL-Prüfung 24.12.: Rich Results PASS, 0 Issues. Auffällig: im
      Produkt-Snippets-Verlauf fehlen die 25 gültigen Elemente etwa 01.12.–22.12. (Crawl-Lücke;
      Hypothese: Prerender-Race vor #55 vom 12.12., Ursache nicht bewiesen).

## P10 — Crawl-Discovery erzwingen

> **Basislinie 02.01.2027 (GSC-URL-Prüfung):** „URL is unknown to Google“ für `/pizza-catering-muenchen/`,
> `/firmenfeier-catering-muenchen/`, `/catering/buffet-fingerfood/`, `/catering/geschenkkoerbe/` (Sitemap „Valid“,
> 46 URLs). `/catering/geschenkkoerbe/` ist absichtlich `noindex` mit Canonical auf ristorantestoria.de.
> **Antoine hat am 02.01.2027 vier Seiten in der GSC zur Indexierung eingereicht.** Mitte Januar prüfen, ob sie indexiert sind.

- [x] **P10.1** Interne Verlinkung **aus den tatsächlich gecrawlten Seiten** auf die 33 nie
      gecrawlten URLs. Gecrawlt werden real nur: `/`, `/en/`,
      `/en/catering-delivery-service-munich/`, `/en/party-service-munich/`,
      `/catering-lieferservice-muenchen/`, `/en/trade-fair-catering-munich/`. Nur Links von dort
      haben eine Chance, Discovery-Budget zu erzeugen.
      Beweis: Diff + Build/Lint grün.
      ✓ 2026-12-20 · Kein Code nötig, die Links stehen seit #77 (Footer) im HTML. Live-Abruf der
      8 gecrawlten bzw. impressionsstarken Seiten (`/`, `/en/`, `/catering-lieferservice-muenchen/`,
      `/en/party-service-munich/`, `/en/catering-delivery-service-munich/`,
      `/en/trade-fair-catering-munich/`, `/en/catering-prices-munich/`, `/catering-preise-muenchen/`),
      alle `href` gegen die 46 Sitemap-URLs: **46 von 46 verlinkt, 0 unverlinkt**, keine Seite
      nur von der Startseite aus. Einschränkung: Die Links sind Footer-Links (seitenweit),
      keine redaktionellen Links im Fließtext; ob Google sie höher gewichtet, zeigt erst P10.3.
- [x] **P10.2** `scripts/submit-indexnow.ts` scharf schalten (deckt Bing/Yandex ab, **nicht**
      Google) — vorhanden, bisher ungenutzt.
      Beweis: Script-Ausgabe.
      ✓ 2026-12-26 nach Deploy von PR #80 (Run 51887562987 success, live: robots.txt mit
      Anthropic-AI-Block, neue Titles, alle 10 URLs HTTP 200). Entscheidung 20.12.2026: IndexNow +
      Google-Skript für 10 Seiten (italienisches-catering, weihnachtsfeier, partyservice,
      buero-catering, fingerfood-catering, firmenfeier, geburtstag, pizza-catering, messe-catering,
      faq-catering). IndexNow: 10 URLs, Antwort 200 OK. Google-Indexing-Skript: „10 eingereicht,
      0 fehlgeschlagen“. Hinweis: ein erster Aufruf mit falsch gequoteten Pfaden schickte eine
      einzelne kaputte URL an IndexNow (202), wirkungslos. Die Indexing API ist offiziell nur für
      Stellenanzeigen/Livestreams vorgesehen, der Effekt für Google ist nicht garantiert; belastbar
      ist nur P10.3 (Re-Check ab 03.01.2027).
      **Vermerk 02.01.2027 (Einheit SEO-Januar): IndexNow vorbereitet, Ausführung nach Deploy.**
      Nicht ausgeführt, weil die Seiten noch nicht live sind. Nach dem Deploy (Push auf `main`, Live-Check HTTP 200):
      `npx tsx scripts/submit-indexnow.ts /buero-catering-muenchen/ /en/office-catering-munich/ /partyservice-muenchen/ /en/party-service-munich/`
      Die Pfade stehen mit Schluss-Slash (kanonische Form), das Skript hängt nur die Domain davor. Geänderte URLs:
      Büro-Catering DE + EN (neuer Kleingruppen-Block mit Tabelle und FAQ), Partyservice DE + EN (Title mit „Buffet“).
      Optional zusätzlich (unverändert, aber laut GSC „URL ist Google nicht bekannt“ bzw. „gefunden, nicht indexiert“):
      `/pizza-catering-muenchen/ /firmenfeier-catering-muenchen/ /catering/buffet-fingerfood/`.
      Bewusst nicht enthalten: `/gutschein/`, `/catering/geschenkkoerbe/` und alle Bestell-/Danke-Seiten (Entscheidungen 20.11. und 17.12.2026).
      Die vier in der GSC als „URL ist Google nicht bekannt“ gemeldeten Seiten `/pizza-catering-muenchen/`,
      `/firmenfeier-catering-muenchen/`, `/catering/buffet-fingerfood/` sind bereits in der Sitemap und vorgerendert;
      am Code fehlt nichts. `/catering/geschenkkoerbe/` ist bewusst `noIndex` mit Canonical auf
      `ristorantestoria.de/geschenkkoerbe-muenchen/` (Entscheidung Antoine 20.11.2026, `docs/seo-strategy.md`) und
      gehört deshalb nicht in die Sitemap und nicht in IndexNow. „Unbekannt“ ist dort der erwartete Zustand.
- [ ] **P10.3** Nach 14 Tagen erneut prüfen, ob sich „Zuletzt gecrawlt" der 33 URLs von
      `1970-01-01` bewegt hat. **Das ist der einzige belastbare Erfolgsnachweis für P10.**
      Beweis: GSC-Export oder `GOOGLE_SEARCH_CONSOLE_INSPECT_URL` für 4 Stichproben.
      ✓ _ausstehend_ · **Ausgangslage 2026-12-20** (URL-Inspektion, Property
      `https://www.events-storia.de/`, Sitemap 17.12. geladen: 46 eingereicht, 0 indexiert):
      „URL ist Google nicht bekannt": `/italienisches-catering-muenchen/`,
      `/weihnachtsfeier-catering-muenchen/`, `/partyservice-muenchen/`, `/buero-catering-muenchen/`,
      `/fingerfood-catering-muenchen/`, `/catering/geschenkkoerbe/`.
      „Gefunden – zurzeit nicht indexiert": `/firmenfeier-catering-muenchen/`,
      `/geburtstag-catering-muenchen/`, `/pizza-catering-muenchen/`, `/messe-catering-muenchen/`,
      `/faq-catering-muenchen/`, `/catering/buffet-fingerfood/`, `/gutschein/`.
      „Gecrawlt – zurzeit nicht indexiert" (letzter Crawl 31.08.2026):
      `/catering/buffet-platten/`. Prüftermin: ab 03.01.2027, gleiche 14 URLs.

## P11 — CTR auf Kauf-Suchanfragen (erst nach P9)

- [x] **P11.1** Title/Description der Transaktions-Landingpages auf Kaufabsicht ausrichten
      (Preis ab, Lieferzeit, Mindestbestellwert). Betroffene Suchanfragen mit Kaufabsicht,
      zusammen ~370 Impressionen bei **0 Klicks**: „cater food delivery" (97, Pos. 8,7),
      „lieferservice catering münchen" (63, Pos. 9,0), „catering liefern münchen" (22, Pos. 10,4),
      „party pizza bestellen münchen" (18, Pos. 11,4), „catering online bestellen münchen" (11).
      Titel-Limit < 60 Zeichen beachten.
      Beweis: Diff + Build/Lint grün.
      ✓ 2026-12-26 · Startseite und `/italienisches-catering-muenchen/` waren schon in #79 auf
      Bestell-Absicht umgestellt. Neu (`src/translations/de.ts`, `en.ts`, je Title + Description):
      `/catering-lieferservice-muenchen/` „Lieferservice Catering München – online bestellen |
      STORIA" (58 Zeichen, vorher 64), Description mit Vorlauf „Catering ab 24 h, Pizza ab 1 h"
      (Beleg: `CateringLieferserviceMuenchen.tsx`, FAQ). `/pizza-catering-muenchen/` „Pizza Catering
      München bestellen – 25 Sorten | STORIA" (53, vorher 74). EN: „Catering Delivery Munich –
      Order Online | STORIA" (48) und „Order Pizza Catering Munich – 25 Varieties | STORIA" (51).
      `/catering-preise-muenchen/` bleibt (Preis „ab 4,90 €" steht schon im Title).
      `bun run build` grün (3m 30s), die vier neuen Titles im prerenderten `dist/*/index.html`
      geprüft (OK), `bun run lint` 698 Probleme, keine Funde in den berührten Dateien.
      Messung: Impressionen/Klicks der fünf Suchanfragen ab 03.01.2027 erneut ziehen.

## P12 — GEO ausbauen (erst nach P9)

- [x] **P12.1** llms.txt-/llm-*.html-Struktur auf die Shop-Katalogseiten ausdehnen (Preise,
      Mindestbestellwert, Liefergebiet, Vorlaufzeit als Fakten). Begründung: „AI Assistant" ist
      mit 58 % die **beste Warenkorb-Rate aller Kanäle**, GEO-Impressionen +43 % (428 → 613).
      Beweis: Diff + llms.txt-Spec-Check (mind. 1 echter Markdown-Link, genau 1 H1).
      ✓ 2026-12-20 · `public/llms.txt` um den Abschnitt „Catering: Preise und Bestellbedingungen (Online-Shop)“
      ergänzt, nur aus dem Stand nach PR #78 (`CateringPreiseMuenchen.tsx` Preistabelle,
      `CateringLieferserviceMuenchen.tsx` Lieferbedingungen, `translations/de.ts` FAQ Mengen,
      `static-menus.json`): Preise (Fingerfood ab 4,90 € je Portion, Pizza ab 9,90 €, Platten für 6–8 Personen ab 35 €,
      Ofengerichte ab 72 €, Desserts ab 5,50 €, Buffets 65/85/110 € pro Person, Endpreise inkl. MwSt.), Mengen (viele
      Fingerfood-Portionen/Desserts ab 4 Personen, Platten/Ofengerichte für 6–8), Mindestbestellwert (je einfache Strecke
      bis 1 km 50 €, bis 8 km 150 €, darüber 200 €, Selbstabholung keiner), Liefergebiet München und Umgebung mit
      Lieferkosten (bis 1 km kostenlos, 1–8 km 50 € je Fahrt, darüber +1,20 € je km), Vorlauf (Catering 24 Stunden,
      Pizza 1 Stunde, Wochenende bis Donnerstag 23:59 Uhr), Aufbau/Service nicht inklusive, nach Stunden buchbar. Pizza
      „25 Sorten“. Zusätzliche Markdown-Links auf `/catering-preise-muenchen/` und `/catering-lieferservice-muenchen/`.
      Spec-Check: `grep -c '^# ' public/llms.txt` = 1; 17 Markdown-Links `[Text](URL)`; alle URLs absolut
      `https://www.events-storia.de/...` und in `src/config/routes.ts` vorhanden (außer den beiden `llm-*.html`-Dateien in `public/`).
      Die `llm-de/en.html` enthalten dieselben Fakten schon (Faktenblock, FAQ-JSON-LD), daher nicht erweitert.
      Build grün, Lint unverändert 694 Probleme (591 Errors, 103 Warnings). Geändert: `public/llms.txt`.
      Vorher: Abschnitt „Catering“ nur mit fünf Kategorienamen, keine Preise/Mindestbestellwert/Liefergebiet/Vorlauf.
- [x] **P12.2** robots.txt-Inkonsistenz klären: `Anthropic-AI: Disallow: /` bei gleichzeitig
      erlaubtem `ClaudeBot`. Entscheidung dokumentieren (Antoine fragen, wenn unklar).
      ✓ 2026-12-20 · Entscheidung Antoine (Karte): `Anthropic-AI` wird wie `ClaudeBot` erlaubt
      (GEO-Kanal „AI Assistant" hat die beste Warenkorb-Rate). `public/robots.txt`: Eintrag aus
      dem Block „AI TRAINING BOTS - BLOCKIERT" entfernt und im Block „AI ASSISTANTS" mit
      `Allow: /llm-de.html`, `Allow: /llm-en.html`, `Allow: /` ergänzt. Unverändert gesperrt:
      `Google-Extended`, `CCBot`, `Amazonbot`, `Bytespider`, `cohere-ai`, `Ai2Bot`. Wirkung live
      erst nach Deploy prüfbar: `curl -s https://www.events-storia.de/robots.txt | grep -A3 Anthropic-AI`.

---

## Januar-SEO (PR #88, gemerged 02.01.2027, live)

- ✓ Büro-Catering-Seite (DE+EN) neu gestaltet: Produktkarten mit Foto und Preis aus der Shop-Karte,
  Buffets (65/85/110 € p. P.), Event-Pakete aus `packages` (69/75/99 €), Link „bequem online“ → Shop.
  Beweis live 02.01.2027: je 1 H1, Link im HTML, Preise im HTML; Build grün, Lint unverändert 699 (die Baseline „599“ oben ist veraltet), `tsc` grün,
  `verify-prerender` nur Altfehler `/en/imprint`.
- ✓ Links „bequem online“ auch auf Italienisches- und Pizza-Catering (Antoine: „Ja auch Links rein“).
- ✓ Partyservice-Title mit „Buffet“ (GSC: „buffet catering münchen“ Pos. 6,0, 0 Klicks; Titel stand seit 12.03.).
- ✓ Preise aus dem Shop: Fingerfood „ab 4,90 €“ → „ab 4,50 €“ (Feld `price`; Spiedino Frutta) in Text, FAQ, llms.txt, llm-de/en.html.
  Meta-Title/-Description mit „4,90“ bewusst unverändert (Messfenster 20.–26.12.). Pizza ab 9,90 €, Platten ab 35 €, Ofengerichte ab 72 €, Desserts ab 5,50 € stimmen.
- ✓ `llms.txt` (events-storia): Event-Pakete mit Preisen/Gästezahlen (Network-Aperitivo 10–45, Business Dinner ab 10), neue Seiten verlinkt.
  `llm-de/en.html`: Stand Januar 2027. ristorantestoria.de `llms*.txt` geprüft: aktuell.
- ✓ IndexNow 02.01.2027: 10 URLs, Antwort 200. GSC „Indexierung beantragen“: Antoine hat vier Seiten eingereicht.
- ✓ Bewusst NICHT umgesetzt (Entscheidungen 20.11./17.12./19.12.2026 bei ristorantestoria.de):
  Valentinstag-, Gutschein- und Geschenkkorb-Seiten, Title-Ausrichtung auf „Catering München“.
- ✓ Event-Pakete `visible_on_website = false`: kein Handlungsbedarf. Der Flag gilt nur für Reisegruppen-Pakete und den
  KI-Katalogauszug (`catalog-snippet.ts`); `/events` und die Büro-Seite laden Event-Pakete ohne diesen Filter (`useEventPackages.ts`).
- ✓ Shop-Umzug: Entscheidungsvorlage `docs/ENTSCHEIDUNG-SHOP-UMZUG.md` (Empfehlung Variante C). Entscheidung liegt beim Betreiber/Antoine.
- ⏳ Arancini-Migration (`20270102120000_fix_arancini_price_display.sql`) liegt im Repo, **muss in Lovable ausgeführt werden**:
  Text in `docs/lovable-prompt-arancini-price-display.md`. Live-Daten zeigten am 02.01. noch `price_display` „4,50“ (Shop zeigt 7,50 €).
- ⏳ Firmenfeier-Seite ohne Header-Foto: neu gestaltet auf Branch `feat/firmenfeier-seite` (PR offen, nicht gemerged). Ursache: keine der 12 SEO-Landingpages
  (Phase 1, 12.03.2026) hatte je Fotos eingebunden, obwohl `src/assets/events/firmenfeier-*.webp` existiert; `verify-prerender` prüft nur Title/Schema, nicht das Aussehen.
- Offen, nur Antoine: echte Buffet-Fotos oder Gerichteliste (Buffetkarten zeigen KI-bearbeitete Stimmungsbilder).

### Messpunkte (Antoine 02.01.2027: „merken und Mitte Januar wieder vorlegen“)

1. **ab 12.01.2027** GA4 `checkout_error` je Fehlerart auswerten (P8). Stand heute: 0.
2. **Mitte Januar (ca. 15.01.)** GSC: Titles aus #79/#80 (20.–26.12.) und neuer Partyservice-Title vergleichen (Klicks, Impressionen, Position; „buffet catering münchen“).
3. **Mitte Januar** GSC-URL-Prüfung der vier eingereichten Seiten (indexiert?), Firmenfeier-Seite nach Relaunch.
4. Danach „ab 4,90 €“ in den Meta-Texten und Schema-Beschreibungen auf „ab 4,50 €“ nachziehen (CateringPreise, Geburtstag, de.ts/en.ts Zeilen mit title/description).
5. **Ende Januar** Shop-Umzug: Besucher von ristorantestoria.de im Shop und Käufe auswerten (Vorlage siehe oben).

## BLOCKED-Log

<!-- DATUM · Kriterium · Grund · was gebraucht wird -->

- 2026-12-20 · P7.1 · Die Composio-Supabase-Verbindung `events-storia-maestro-v1` sieht nur die
  Projekte „Setation" und „Ristorante Storia" (beide inaktiv), nicht das events-storia-Projekt
  (`sovlfqncotxcjqseeawp`); `SUPABASE_RUN_READ_ONLY_QUERY`, `SUPABASE_BETA_RUN_SQL_QUERY`
  (`read_only=true`) und `SUPABASE_GET_PROJECT` liefern 403. Die Zahlen kamen deshalb über den
  Lovable-Konnektor (`query_database`, nur SELECT, nur Aggregate), nachdem Antoine am 20.12.2026
  im Chat auf beide Konnektoren hingewiesen hat. Das weicht von „Datenbanken immer über Composio"
  ab. Dauerhaft gebraucht: Composio-Supabase-Verbindung mit Zugriff auf das events-storia-Projekt.

## Abschluss

P7–P9 vollständig → wörtlich `SHOP-UMSATZ-EINHEIT-FERTIG`. Zusätzlich P10–P12 → wörtlich
`SHOP-UMSATZ-LOOP VOLLSTÄNDIG ABGESCHLOSSEN`.
