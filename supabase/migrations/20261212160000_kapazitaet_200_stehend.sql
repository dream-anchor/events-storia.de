-- Kapazität STORIA vereinheitlicht: 100 sitzend / 200 stehend (Entscheidung 12.12.2026).
-- Am 12.12.2026 bereits direkt in der Produktions-DB angewandt; idempotent.
UPDATE public.email_templates
SET content = replace(content, 'bis zu 180 Personen stehend', 'bis zu 200 Personen stehend'),
    content_en = replace(replace(content_en, '180 people standing', '200 people standing'), '180 guests standing', '200 guests standing')
WHERE content LIKE '%180 Personen stehend%' OR content_en LIKE '%180 % standing%';

UPDATE public.packages
SET description = replace(description, 'max. 180 Personen stehend', 'max. 200 Personen stehend'),
    description_en = replace(description_en, 'max. 180 guests standing', 'max. 200 guests standing')
WHERE description LIKE '%180 Personen stehend%' OR description_en LIKE '%180 guests standing%';
