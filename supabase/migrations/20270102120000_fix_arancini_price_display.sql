-- Fingerfood "Arancini Siciliani": price_display "4,50" widerspricht price 7,50.
-- Der Shop zeigt price; price_display ist nur Ersatzanzeige und würde bei fehlendem price 4,50 € anzeigen.
-- Fix: Ersatzanzeige entfernen, price (7,50 €) bleibt maßgeblich. Idempotent, nur dieser Datensatz.
UPDATE public.menu_items
SET price_display = NULL
WHERE name = 'Arancini Siciliani'
  AND price = 7.50
  AND price_display = '4,50';
