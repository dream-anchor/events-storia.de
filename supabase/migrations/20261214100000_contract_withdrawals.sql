-- Elektronische Widerrufsfunktion nach § 356a BGB (gilt seit 19.06.2026, Umsetzung von Art. 11a RL 2011/83/EU
-- i. d. F. der RL (EU) 2023/2673): Speicherung jeder über die Schaltfläche „Vertrag widerrufen“ abgegebenen
-- Widerrufserklärung (Gutscheine, Geschenkkörbe).
--
-- Schreiben NUR über die Edge Function submit-contract-withdrawal (Service Role). Anonyme Nutzer haben weder
-- Lese- noch Schreibrecht; Admin/Staff dürfen lesen und den Bearbeitungsstand pflegen. Kein DELETE-Recht:
-- Löschen ausschließlich als Soft-Delete über deleted_at (Nachweis des Eingangs, § 356a Abs. 4/5 BGB).

CREATE SEQUENCE IF NOT EXISTS public.contract_withdrawal_number_seq START 1;

CREATE TABLE IF NOT EXISTS public.contract_withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Eingangsnummer für Kunde und Betrieb (z. B. WR-26-00001)
  reference_number text NOT NULL UNIQUE
    DEFAULT ('WR-' || to_char(now() AT TIME ZONE 'Europe/Berlin', 'YY') || '-' || lpad(nextval('public.contract_withdrawal_number_seq')::text, 5, '0')),
  -- Vertragsart laut Angabe des Verbrauchers
  contract_type text NOT NULL CHECK (contract_type IN ('voucher', 'gift_basket', 'other')),
  -- § 356a Abs. 2 BGB: Name des Verbrauchers
  customer_name text NOT NULL CHECK (char_length(customer_name) BETWEEN 2 AND 200),
  -- § 356a Abs. 2 BGB: Angaben zur Identifizierung des Vertrags (Bestellnummer, Gutscheincode o. Ä.)
  contract_reference text NOT NULL CHECK (char_length(contract_reference) BETWEEN 2 AND 200),
  -- § 356a Abs. 2 BGB: ggf. widerrufener Teil des Vertrags (leer = ganzer Vertrag)
  partial_scope text CHECK (partial_scope IS NULL OR char_length(partial_scope) <= 1000),
  -- § 356a Abs. 2 BGB: elektronisches Kommunikationsmittel für die Eingangsbestätigung
  confirmation_email text NOT NULL CHECK (char_length(confirmation_email) BETWEEN 5 AND 254),
  -- Freiwillige Zusatzangaben (nie Pflicht)
  order_date date,
  -- Inhalt der Widerrufserklärung im Wortlaut, wie in der Eingangsbestätigung versandt (§ 356a Abs. 4 BGB)
  statement_text text NOT NULL,
  -- Zeitpunkt des Eingangs (Server-Zeit, maßgeblich für Rechtzeitigkeit § 356a Abs. 5 BGB)
  received_at timestamptz NOT NULL DEFAULT now(),
  language text NOT NULL DEFAULT 'de' CHECK (language IN ('de', 'en')),
  -- Missbrauchsschutz: nur SHA-256 der IP, nie die Roh-IP
  ip_hash text,
  -- Automatische Zuordnung (nur intern, nie an den Client zurückgegeben)
  matched_voucher_id uuid REFERENCES public.vouchers(id) ON DELETE SET NULL,
  matched_gift_order_id uuid REFERENCES public.gift_orders(id) ON DELETE SET NULL,
  -- Versandnachweise
  confirmation_sent_at timestamptz,
  confirmation_error text,
  operator_notified_at timestamptz,
  -- Bearbeitung durch den Betrieb
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'in_review', 'processed', 'rejected')),
  internal_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS contract_withdrawals_received_idx ON public.contract_withdrawals (received_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS contract_withdrawals_ip_idx ON public.contract_withdrawals (ip_hash, received_at DESC);
CREATE INDEX IF NOT EXISTS contract_withdrawals_email_idx ON public.contract_withdrawals (lower(confirmation_email), received_at DESC);

CREATE OR REPLACE FUNCTION public.contract_withdrawals_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS contract_withdrawals_updated_at ON public.contract_withdrawals;
CREATE TRIGGER contract_withdrawals_updated_at
  BEFORE UPDATE ON public.contract_withdrawals
  FOR EACH ROW EXECUTE FUNCTION public.contract_withdrawals_touch_updated_at();

-- ── RLS + GRANTs ───────────────────────────────────────────────────────────
ALTER TABLE public.contract_withdrawals ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.contract_withdrawals FROM anon;
REVOKE ALL ON public.contract_withdrawals FROM authenticated;
-- Authentifizierte (nur Admin/Staff per Policy): lesen + Bearbeitungsstand pflegen. Kein INSERT, kein DELETE.
GRANT SELECT, UPDATE ON public.contract_withdrawals TO authenticated;
GRANT ALL ON public.contract_withdrawals TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.contract_withdrawal_number_seq TO service_role;

DROP POLICY IF EXISTS "contract_withdrawals admin staff read" ON public.contract_withdrawals;
CREATE POLICY "contract_withdrawals admin staff read" ON public.contract_withdrawals FOR SELECT
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'staff'));

DROP POLICY IF EXISTS "contract_withdrawals admin staff update" ON public.contract_withdrawals;
CREATE POLICY "contract_withdrawals admin staff update" ON public.contract_withdrawals FOR UPDATE
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'staff'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'staff'));

COMMENT ON TABLE public.contract_withdrawals IS
  'Widerrufserklärungen über die elektronische Widerrufsfunktion (§ 356a BGB). Insert nur via Edge Function submit-contract-withdrawal (Service Role). Soft-Delete über deleted_at.';
