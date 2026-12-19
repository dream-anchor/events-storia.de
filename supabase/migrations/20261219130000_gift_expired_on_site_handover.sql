-- =============================================================================
-- Geschenkkorb: abgelaufene Vor-Ort-Bestellung darf auf "uebergeben + bezahlt" (Antoine 19.12.2026, "Ja, auch nach Ablauf")
--
-- Anlass: GK-26-00013 (Zahlung vor Ort) wurde abgeholt und bezahlt, die Reservierung lief um 22 Uhr trotzdem ab (Status expired).
-- Nach den bisherigen Regeln liess sich eine abgelaufene Bestellung nicht mehr uebergeben, weder im Admin noch aus MAESTRO.
--
-- Was: gift_set_status_core (die eine Wahrheit fuer Admin und MAESTRO) erlaubt zusaetzlich expired -> handed_over, aber NUR bei
-- payment_method = 'on_site'. Online (Stripe) bleibt gesperrt: dort ist eine abgelaufene Bestellung nie bezahlt worden.
-- Nebenwirkungen unveraendert aus dem handed_over-Zweig: gift_consume_stock (bucht den Bestand ab; ein beim Ablauf freigegebener Hold
-- ('released') wird wie bisher beruecksichtigt: es wird nur abgebucht, was nach Abzug fremder aktiver Holds frei ist, sonst oversold;
-- ein schon 'consumed' Hold wird nicht erneut abgebucht), paid_at, handed_over_at. Die Rueckgabe oversold warnt wie im Admin.
--
-- Basis: 20261219120000_gift_status_service.sql (gift_set_status_core), Rest unveraendert.
-- Expand-only: reine Erweiterung der erlaubten Uebergaenge. ROLLBACK: Funktion aus 20261219120000 erneut einspielen.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.gift_set_status_core(p_order_id uuid, p_status text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o public.gift_orders%ROWTYPE;
  v_consume jsonb;
  v_oversold boolean := false;
  v_conflict boolean := false;
BEGIN
  SELECT * INTO o FROM public.gift_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;

  IF NOT (
       (o.status = 'paid'     AND p_status IN ('ready','handed_over','cancelled'))
    OR (o.status = 'reserved' AND p_status IN ('ready','handed_over','cancelled'))
    OR (o.status = 'ready'    AND p_status IN ('handed_over','cancelled'))
    OR (o.status IN ('pending','awaiting_confirmation') AND p_status = 'cancelled')
    -- 20261219130000: abgelaufene Vor-Ort-Reservierung, die trotzdem abgeholt und bezahlt wurde (Antoine 19.12.2026). Online nie.
    OR (o.status = 'expired'  AND o.payment_method = 'on_site' AND p_status = 'handed_over')
  ) THEN
    RAISE EXCEPTION 'invalid_transition % -> %', o.status, p_status;
  END IF;

  IF p_status = 'handed_over' THEN
    IF o.payment_method = 'on_site' THEN
      v_consume := public.gift_consume_stock(o.id);  -- Zahlung + Bestandsabgang bei Uebergabe
      v_oversold := COALESCE((v_consume->>'oversold')::boolean, false);
      UPDATE public.gift_orders SET paid_at = COALESCE(paid_at, now()) WHERE id = o.id;
    END IF;
    UPDATE public.gift_orders SET handed_over_at = now() WHERE id = o.id;
  ELSIF p_status = 'cancelled' THEN
    PERFORM public.gift_release_stock(o.id);     -- verbrauchten Bestand NICHT automatisch zurueck (Entscheidung 8)
    UPDATE public.gift_orders SET cancelled_at = now() WHERE id = o.id;
  ELSIF p_status = 'ready' AND o.payment_method = 'on_site' THEN
    v_conflict := public.gift_activate_order_holds(o.id);   -- 'Bereit' belegt den Bestand sofort, auch vor D-2
  END IF;

  UPDATE public.gift_orders SET status = p_status WHERE id = o.id;
  RETURN jsonb_build_object('status', p_status, 'oversold', v_oversold, 'conflict', v_conflict);
END $$;

-- Zur Sicherheit erneut mit search_path = public, pg_temp (falls 20261219120000 schon vor der Haertung eingespielt wurde).
-- Rumpf unveraendert aus 20261219120000. Bewusst so gelassen: wird dieselbe Statusaenderung wiederholt (idempotent, `unchanged`),
-- meldet der Shop kein zweites Mal Ueberverkauf; die Hinweise oversold/conflict gelten nur beim ersten, wirksamen Aufruf.
-- Basis: 20261219120000_gift_status_service.sql (gift_admin_set_status, gift_service_set_status)
-- ── 2) Admin-Weg: nur noch Rollenpruefung + Kern (Verhalten nach aussen unveraendert) ──
-- Basis: sql 20261123100000 (gift_admin_set_status)
CREATE OR REPLACE FUNCTION public.gift_admin_set_status(p_order_id uuid, p_status text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'staff')) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  RETURN public.gift_set_status_core(p_order_id, p_status);
END $$;

REVOKE ALL ON FUNCTION public.gift_admin_set_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gift_admin_set_status(uuid, text) TO authenticated;

-- ── 3) Dienst-Weg fuer MAESTRO (Edge Function maestro-gift-status, service_role) ──
CREATE OR REPLACE FUNCTION public.gift_service_set_status(p_order_number text, p_status text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o public.gift_orders%ROWTYPE;
  v_res jsonb;
BEGIN
  -- Zeile ZUERST sperren: ein gleichzeitiger Wiederholungsaufruf wartet hier und sieht danach den neuen Status (-> unveraendert statt 409).
  -- Die Kernfunktion sperrt dieselbe Zeile erneut; in derselben Transaktion ist das ein No-op (kein Doppel-Lock-Problem).
  SELECT * INTO o FROM public.gift_orders WHERE order_number = p_order_number FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'order_not_found');
  END IF;

  -- Wiederholung (z. B. nach Zeitueberschreitung bei MAESTRO): Zielstatus schon erreicht = Erfolg ohne Nebenwirkung.
  IF o.status = p_status THEN
    RETURN jsonb_build_object('ok', true, 'unchanged', true, 'status', o.status, 'oversold', false, 'conflict', false,
                              'paymentMethod', o.payment_method, 'paid', o.paid_at IS NOT NULL);
  END IF;

  BEGIN
    v_res := public.gift_set_status_core(o.id, p_status);
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'invalid_transition%' THEN
      SELECT * INTO o FROM public.gift_orders WHERE id = o.id;
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_transition', 'status', o.status);
    ELSIF SQLERRM = 'order_not_found' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'order_not_found');
    END IF;
    RAISE;
  END;

  SELECT * INTO o FROM public.gift_orders WHERE id = o.id;
  RETURN jsonb_build_object('ok', true, 'unchanged', false, 'status', o.status,
                            'oversold', COALESCE((v_res->>'oversold')::boolean, false),
                            'conflict', COALESCE((v_res->>'conflict')::boolean, false),
                            'paymentMethod', o.payment_method, 'paid', o.paid_at IS NOT NULL);
END $$;

REVOKE ALL ON FUNCTION public.gift_service_set_status(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gift_service_set_status(text, text) TO service_role;
