-- Abholung des Geschenkkorbs: täglich 11:00 bis 22:00 Uhr durchgehend, keine Mittagspause (Inhaber 05.12.2026).
-- Vorher: Öffnung bis 01:00 Uhr (über Mitternacht). Idempotent: setzt je Wochentag, an dem Abholung möglich ist, 11:00-22:00.
UPDATE public.gift_settings
   SET pickup_hours = (
     SELECT COALESCE(jsonb_object_agg(d.key, jsonb_build_object('open', '11:00', 'close', '22:00')), '{}'::jsonb)
       FROM jsonb_each(pickup_hours) AS d
   )
 WHERE id = 1 AND pickup_hours <> '{}'::jsonb;
