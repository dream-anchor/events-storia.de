-- Geschenkkorb: Rechnungsmail an Kunden (nur online bezahlte Bestellungen).
-- invoice_email_sent_at  = Idempotenz-Marker (Rechnungsmail je Bestellung höchstens einmal)
-- invoice_email_attempts = Zähler der automatischen Fehlversuche (Sweep hört nach 3 auf, dann ein Betreiber-Hinweis)
-- Expand-only, kein Backfill: Altbestand wird über den Stichtag im Code geschützt, nicht über diese Spalten.
ALTER TABLE public.gift_orders ADD COLUMN IF NOT EXISTS invoice_email_sent_at timestamptz NULL;
ALTER TABLE public.gift_orders ADD COLUMN IF NOT EXISTS invoice_email_attempts integer NOT NULL DEFAULT 0;
