# Entscheidungsvorlage: Shop von events-storia.de auf ristorantestoria.de umziehen?

Stand 02.01.2027 · Für: Antoine Monot, danach Betreiber (Familie Speranza) · Es wurde nichts geändert.

## Kurzfassung

Empfehlung: **Variante C (Mittelweg)**. Catering-Inhalte und Bestell-Einstiege wandern als Landingpages auf
ristorantestoria.de (dort wird „italienisches Catering München“ schon gefunden), der Checkout bleibt auf
events-storia.de. Ein vollständiger Umzug (B) bringt den größten Suchvorteil, ist aber technisch und rechtlich
der teuerste Schritt und sollte erst nach den Betreiberfragen unten entschieden werden.

## Zahlen (GSC, 04.10.2026 bis 01.01.2027)

| | ristorantestoria.de | events-storia.de |
|---|---|---|
| Klicks | 7.542 | 143 |
| Impressionen | rund 231.000 | rund 11.000 |
| Durchschnittsposition | 9,8 | 18,6 |
| „italienisches catering münchen“ | Position 8,8 | Position 42,4 |

Die Restaurant-Domain hat etwa 50-mal mehr Klicks. Käufe: Okt 1, Nov 5, Dez 9 (GA4, nur mit Einwilligung gezählt).

## Varianten

| | A: Status quo | B: Vollumzug (301) | C: Mittelweg (empfohlen) |
|---|---|---|---|
| Idee | Aufteilung wie dokumentiert (Entscheidungen 20.11., 17.12., 19.12.) | events-storia.de leitet per 301 auf ristorantestoria.de um, Shop läuft dort | Catering-Landingpages auf ristorantestoria.de, Checkout bleibt auf events-storia.de |
| Suchvorteil | keiner | hoch, aber mit Übergangsverlust | mittel bis hoch bei den Catering-Begriffen |
| Aufwand | keiner | sehr hoch | mittel |
| Risiko | niedrig | hoch | niedrig bis mittel |

## Was bei Variante B betroffen wäre (im Code geprüft)

- **Domain im Code:** 112 Dateien, rund 666 Erwähnungen von `events-storia.de`.
- **Stripe:** Rückkehr-URLs (Erfolg/Abbruch) und Webhooks müssten umgestellt und getestet werden.
- **E-Mail:** Absender und Adressen laufen über `info@events-storia.de`; die Mail-Domain bliebe, Mail-Links und Einstellungen müssten angepasst werden.
- **Datenbank:** Zwei getrennte Supabase-Projekte (Shop `sovlfqncotxcjqseeawp`, Restaurant `iieethejhwfsyzhbweps`). Ein gemeinsamer Betrieb heißt entweder Projekte zusammenführen oder zwei Backends hinter einer Domain.
- **Rechtstexte:** AGB, Widerruf, Lieferbedingungen liegen nur auf dem Shop; auf der Restaurant-Domain müssten sie ergänzt werden.
- **Google:** Händler-/Produktdaten (25 Produkte, Merchant-Listings), Search-Console-Adressänderung, Sitemaps, Canonicals, hreflang, Bing/IndexNow.
- **Tracking:** GA4-Property und Consent-Einstellungen je Domain; Messreihen würden brechen.

## Fragen an den Betreiber (nur er kann sie beantworten)

1. Tritt die gleiche Firma auf beiden Domains auf (Impressum, Verantwortlicher, Haftung)?
2. Soll die Marke „STORIA Catering“ bestehen bleiben oder in „STORIA“ aufgehen?
3. Darf der Shop unter der Restaurant-Domain laufen (Vertrag mit Betreiber, Wirkung auf Restaurantgäste)?
4. Wer haftet für Bestellungen und Lieferungen, wer stellt Rechnungen?

## Empfohlenes Vorgehen

1. Ende Januar messen: Wie viele Besucher von ristorantestoria.de kommen im Shop an und kaufen? Zahlen dazu vorlegen.
2. Betreiberfragen klären.
3. Bei positivem Ergebnis Variante C umsetzen, Variante B erst danach prüfen.
