-- Abhol- und Lieferzeiten beginnen täglich (auch sonntags) frühestens um 11:00 Uhr (Inhaber 04.12.2026).
-- Die Code-Untergrenze (giftPricing.ts, EARLIEST_HANDOVER_MINUTES) greift auch ohne diese Migration; sie bringt nur die
-- gespeicherten Einstellungen und die Anzeigetexte auf denselben Stand. Idempotent.

-- Abholzeiten: Öffnung je Wochentag auf 11:00 setzen, wo sie früher lag (Mo-Fr 09:00) oder bisher 12:00 war (Sa/So).
UPDATE public.gift_settings
   SET pickup_hours = (
     SELECT COALESCE(jsonb_object_agg(
              d.key,
              CASE WHEN d.value ? 'open' AND (d.value->>'open') <> '11:00' AND (d.value->>'open') <= '12:00'
                   THEN jsonb_set(d.value, '{open}', '"11:00"')
                   ELSE d.value END), '{}'::jsonb)
       FROM jsonb_each(pickup_hours) AS d
   )
 WHERE id = 1 AND pickup_hours <> '{}'::jsonb;

-- Lieferfenster "Vormittag": nur noch 11-13 Uhr (vorher 9-13 Uhr). Schlüssel bleibt, damit bestehende Bestellungen gültig sind.
UPDATE public.gift_settings
   SET delivery_windows = replace(replace(delivery_windows::text, 'Vormittag (9-13 Uhr)', 'Vormittag (11-13 Uhr)'), 'Morning (9am-1pm)', 'Morning (11am-1pm)')::jsonb
 WHERE id = 1;

ALTER TABLE public.gift_settings
  ALTER COLUMN delivery_windows SET DEFAULT '[{"key":"vormittag","label_de":"Vormittag (11-13 Uhr)","label_en":"Morning (11am-1pm)"},{"key":"nachmittag","label_de":"Nachmittag (13-18 Uhr)","label_en":"Afternoon (1pm-6pm)"}]'::jsonb;
