# Rechnungen für Geschenkkörbe per Mail

## Ziel

- Vor Ort bezahlt (`payment_method = 'on_site'`): keine Rechnung, keine Rechnungsmail.
- Online bezahlt (`payment_method = 'online'`): immer LexOffice-Rechnung und genau eine Mail mit PDF an `customer_email`.
- Bestehende Bestellungen werden nie automatisch angeschrieben. In diesem Auftrag wird keine einzige Mail verschickt, auch kein Test.

## Ist-Stand (im Code und in der Datenbank geprüft, Stand 04ed5498)

1. Bestätigt: `create-lexoffice-invoice` erzeugt mit `?finalize=true` nur die Rechnung, es wird keine Mail verschickt. Der Kommentar (L597) und die Rückmeldung `"... created and email sent to customer"` (L671) sind falsch.
2. Bestätigt: `ensureGiftInvoice` in `_shared/giftInvoice.ts` prüft `payment_method` nicht; `isPaid: true` und `paymentMethod: "stripe"` stehen fest in L54–55.
3. Bestätigt: Schritt 3c in `gift-expire-reservations` (L155–158) filtert nur auf Status, `is_test`, `paid_at` älter als 10 Minuten und `invoice_attempts < 3`, nicht auf `payment_method`.
4. Bestätigt: `send-invoice-email` arbeitet nur mit Veranstaltungen. Der PDF-Abruf (`fetchInvoicePdf`, L285–311, 5 Versuche, erst `/document`, dann `/files`) und `pdfToBase64` sind lokal in dieser Datei und wiederverwendbar. BCC ist dort die Absenderadresse des Mandanten.

Zusätzliche Befunde:

- GK-26-00013 (vor Ort bezahlt, heute 19:11 UTC übergeben) hat keine Rechnung; der Zähler `invoice_attempts` steht dort bereits auf 3, der Sweep fasst sie deshalb nicht mehr an. Warum der Zähler auf 3 steht, habe ich nicht ermittelt. Jede weitere Vor-Ort-Bestellung ist bis zum Ausrollen von Teil D ungeschützt.
- GK-26-00014 bis GK-26-00018 (online) haben je eine Rechnung, sonst gibt es keine bezahlten Bestellungen.
- `gift_orders` speichert keine Rechnungsnummer, nur die LexOffice-ID. Die Nummer wird beim Versand aus LexOffice gelesen.
- Abweichung zur Vorgabe „Logo wie bei den übrigen Geschenkkorb-Mails“: Die bestehenden Geschenkkorb-Mails (`_shared/giftMail.ts`, `wrap`) haben weder ein Logo noch eine Grußformel. Sie beginnen mit „Guten Tag <Name>,“ und enden mit der Firmenzeile. Siehe offene Punkte.

## Änderungen

### A. Migration (additiv)

`supabase/migrations/<zeitstempel>_gift_orders_invoice_email_sent_at.sql`:

```sql
ALTER TABLE public.gift_orders ADD COLUMN IF NOT EXISTS invoice_email_sent_at timestamptz NULL;
```

Kein Backfill: Bei GK-26-00014 bis -00018 bleibt die Spalte leer, damit der spätere Nachversand von Hand möglich ist. Der Schutz des Altbestands läuft über den Stichtag (siehe unten), nicht über diese Spalte.

### B. Neue Function `send-gift-invoice-email`

Neue Dateien:

- `supabase/functions/_shared/lexofficePdf.ts`: `fetchInvoicePdf` und `pdfToBase64`, wörtlich aus `send-invoice-email` übernommen. `send-invoice-email` importiert sie danach von dort (gleiches Verhalten, nur verschoben).
- `supabase/functions/_shared/giftInvoiceMail.ts`: gesamte Versandlogik, genutzt von der neuen Function, vom Webhook und vom Sweep (direkter Aufruf, kein zusätzlicher HTTP-Sprung).
  - `giftInvoiceMailBlocker(order)`: reine Prüffunktion, liefert die deutsche Abbruchmeldung oder `null`.
  - `sendGiftInvoiceMail(supabase, orderId, { dryRun, pdfAttempts })`.
  - `GIFT_INVOICE_MAIL_AUTO_FROM`: Stichtag für die Automatik.
- `supabase/functions/send-gift-invoice-email/index.ts` und Block in `supabase/config.toml` mit `verify_jwt = false` (Prüfung im Code).

Zugriff: nur Service-Role-Schlüssel im `Authorization`-Header oder ein angemeldeter Nutzer mit Rolle `admin` (`has_role`). Alles andere: 401 bzw. 403. Eingabe mit Zod geprüft: `order_id` (uuid) oder `order_number`, `dry_run` (boolean, Standard false).

Abbruch mit deutscher Meldung (HTTP 409, nichts wird gesendet), wenn:

- `payment_method <> 'online'`: „Vor Ort bezahlte Bestellungen erhalten keine Rechnung per Mail.“
- `is_test = true`: „Testbestellung – es wird keine Rechnung verschickt.“
- `lexoffice_invoice_id` fehlt oder beginnt mit `pending`: „Für diese Bestellung liegt noch keine fertige Rechnung vor.“
- `invoice_email_sent_at` gesetzt: „Die Rechnung wurde bereits am … verschickt.“

Ablauf: Bestellung laden, Prüfungen, Rechnungsnummer (`voucherNumber`) und PDF aus LexOffice holen, bei `dry_run` hier enden und Empfänger, BCC, Betreff, Rechnungsnummer und PDF-Größe zurückgeben. Sonst Versand über `sendEmailWithFallback` an `customer_email`, Anhang `STORIA_Rechnung_<Nr>.pdf`, BCC und Antwortadresse info@events-storia.de (wie `send-invoice-email`), Absender wie die übrigen Geschenkkorb-Mails. Fehlermeldungen der Anbieter werden auf Deutsch ausgegeben.

Mailtext (Deutsch, „Sie“):

- Betreff: „Ihre Rechnung zur Geschenkkorb-Bestellung <Bestellnummer>“
- „Guten Tag <Name>, vielen Dank für Ihre Bestellung bei STORIA. Anbei erhalten Sie die Rechnung <Rechnungsnummer> zu Ihrer Bestellung <Bestellnummer> als PDF.“
- „Viele Grüße / Ihr STORIA-Team“, darunter die bestehende Firmenzeile.
- STORIA-Logo im Kopf (dieselbe Bilddatei wie in den Veranstaltungs-Mails).

### Idempotenz (nie doppelt senden)

Gleiches Muster wie die bestehenden Geschenkkorb-Mails:

1. PDF und Rechnungsnummer werden zuerst geholt (kein Marker, solange nichts versandfertig ist).
2. Dann bedingtes Setzen: `UPDATE gift_orders SET invoice_email_sent_at = now() WHERE id = … AND invoice_email_sent_at IS NULL`. Trifft das keine Zeile, hat ein paralleler Aufruf gewonnen, es wird nichts gesendet.
3. Versand. Schlägt er fehl, wird der Marker wieder auf NULL gesetzt, damit ein späterer Versuch möglich ist.

Stürzt die Function genau zwischen Schritt 2 und 3 ab, bleibt der Marker gesetzt und die Mail ungesendet. Das ist bewusst die sichere Seite: lieber eine fehlende als eine doppelte Mail.

### C. Automatik für neue Bestellungen und Schutz des Altbestands

- `handle-stripe-webhook`: nur wenn `ensureGiftInvoice` `created` liefert, direkt danach `sendGiftInvoiceMail` in eigenem try/catch, mit 2 kurzen PDF-Versuchen (das PDF ist kurz nach dem Erzeugen oft noch nicht abrufbar). Fehlschlag wird nur geloggt, die Rechnung bleibt, der Webhook antwortet wie bisher.
- `gift-expire-reservations`: in Schritt 3c nach `created` ebenfalls ein Versuch; dazu ein neuer Schritt 3d „invoice-mail-retry“ mit dieser Auswahl:
  - `payment_method = 'online'`, `is_test = false`
  - `lexoffice_invoice_id` vorhanden und nicht `pending…`
  - `invoice_email_sent_at IS NULL`
  - `paid_at >= GIFT_INVOICE_MAIL_AUTO_FROM`
  - `paid_at` höchstens 7 Tage alt, höchstens 25 je Lauf

Schutz des Altbestands: `GIFT_INVOICE_MAIL_AUTO_FROM` ist eine feste Konstante im Code, die ich unmittelbar vor dem Ausrollen auf den aktuellen Zeitpunkt (UTC) setze. Beide Automatik-Wege (Webhook und Sweep) prüfen sie zusätzlich in `sendGiftInvoiceMail` selbst, nicht nur in der Abfrage. Die letzte bestehende Zahlung (GK-26-00018, 21.12. 15:46 UTC) liegt davor, also wird keine der fünf Bestellungen automatisch angeschrieben. Der Aufruf von Hand über `send-gift-invoice-email` prüft den Stichtag nicht, damit der spätere Einzel-Nachversand funktioniert.

### D. Vor-Ort-Bestellungen nie fakturieren

- `ensureGiftInvoice`: als erste Zeile Abbruch bei `payment_method <> 'online'` mit neuem Ergebnis `not_online`, vor jedem Anspruch und vor jedem LexOffice-Aufruf. Der Typ `GiftInvoiceOrder` bekommt `payment_method`.
- Sweep 3c: zusätzlich `.eq("payment_method", "online")`.
- Webhook: `not_online` wird nur geloggt (kein Alarm).

### E. Texte in `create-lexoffice-invoice`

- Kommentar L597: „finalize=true stellt die Rechnung fest; LexOffice verschickt dabei keine Mail“.
- Rückmeldung L671: `Lexoffice ${documentType} created` (ohne „email sent“). Vor der Änderung prüfe ich, dass kein Aufrufer diesen Text auswertet.

## Tests

In `supabase/functions/_shared/` (bestehende Deno-Tests daneben):

- `ensureGiftInvoice` liefert bei `on_site` `not_online` und ruft weder Datenbank-Anspruch noch LexOffice auf.
- `giftInvoiceMailBlocker`: je ein Fall für `on_site`, Testbestellung, fehlende Rechnung, `pending:`-Anspruch, bereits gesendet, und der erlaubte Fall.
- Automatik: `paid_at` vor dem Stichtag wird abgelehnt, danach zugelassen.

Geprüft wird ausschließlich mit diesen Tests und einem `dry_run`-Aufruf (sendet nichts). Kein echter Versand.

## Ausrollen (erst nach Ihrer Freigabe)

1. Migration A.
2. Stichtag setzen, dann deployen: `send-gift-invoice-email` (neu), `handle-stripe-webhook`, `gift-expire-reservations`, `create-lexoffice-invoice`, `send-invoice-email` (nur wegen des verschobenen PDF-Abrufs).
3. Kontrolle: `dry_run` für eine bestehende Online-Bestellung, Abfrage, dass `invoice_email_sent_at` bei allen Bestellungen leer ist.

Nicht angefasst: `/admin`, Gutscheine, Veranstaltungs-Rechnungen (außer dem reinen Verschieben des PDF-Abrufs).

## Offene Punkte (mit meiner Annahme, falls Sie nichts anderes sagen)

1. Sprache: Ihre feste Regel lautet „alle Kunden-Mails zweisprachig, Deutsch oben, Englisch darunter“. Die bestehenden Geschenkkorb-Mails sind dagegen einsprachig in der Bestellsprache. Sie schreiben jetzt „Mailtext Deutsch“. Annahme: nur Deutsch, wie gewünscht.
2. Logo und Grußformel: Die bestehenden Geschenkkorb-Mails haben beides nicht. Annahme: die Rechnungsmail bekommt Logo und „Viele Grüße“; die übrigen Geschenkkorb-Mails bleiben unverändert.
3. Dateiname des Anhangs: Annahme `STORIA_Rechnung_<Rechnungsnummer>.pdf` (LexOffice-Nummer, nicht die Bestellnummer).

## Optionale Idee

Eine zweite Spalte `invoice_email_attempts` (Zähler). Damit könnte der Sweep nach 3 Fehlversuchen aufhören und den Betrieb einmal alarmieren. Ohne sie versucht der Sweep es 7 Tage lang alle 10 Minuten weiter und schreibt Fehlschläge nur ins Protokoll.
