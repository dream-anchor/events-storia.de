-- =============================================================================
-- Geschenkkorb: Statuswechsel auch fuer MAESTRO (Dienst-Weg), eine gemeinsame Kernfunktion
--
-- Anlass (19.12.2026): Der Betrieb bedient Geschenkkorb-Bestellungen kuenftig in MAESTRO. Eine Vor-Ort-Bestellung wurde
-- abgeholt und bezahlt, im Shop aber nie auf "uebergeben" gesetzt; um 22 Uhr lief die Reservierung ab und der Kunde bekam
-- eine falsche Ablauf-Mail. MAESTRO setzt den Status jetzt ueber die Edge Function maestro-gift-status (HMAC-signiert).
--
-- Aufbau (eine Wahrheit fuer Uebergaenge und Nebenwirkungen):
--   gift_set_status_core(order_id, status)        NEU   Kernfunktion = der bisherige Rumpf von gift_admin_set_status OHNE Rollenpruefung.
--                                                       Nur service_role; weder anon noch authenticated duerfen sie direkt rufen.
--   gift_admin_set_status(order_id, status)       NEU DEFINIERT  Rollenpruefung (admin/staff) + Aufruf des Kerns. Signatur, Rueckgabe
--                                                       und Grants unveraendert, Admin-Oberflaeche aendert sich nicht.
--   gift_service_set_status(order_number, status) NEU   Fuer MAESTRO: sucht per Bestellnummer, ruft den Kern, ist idempotent
--                                                       (steht die Bestellung schon im Zielstatus: unveraendert, kein Fehler) und
--                                                       meldet Fehler als jsonb statt als Ausnahme. Nur service_role.
--
-- Expand-only: neue Funktionen, gift_admin_set_status verhaelt sich nach aussen identisch (gleiche Fehlermeldungen).
-- Basis: 20261123100000_gift_stock_hold_window.sql (gift_admin_set_status, vollstaendige letzte Fassung).
-- ROLLBACK: gift_admin_set_status mit dem Rumpf aus 20261123100000 neu anlegen, dann
--   DROP FUNCTION public.gift_service_set_status(text, text); DROP FUNCTION public.gift_set_status_core(uuid, text);
-- =============================================================================

-- ── 1) Kern: Uebergaenge und Nebenwirkungen (unveraendert aus 20261123100000, ohne Rollenpruefung) ──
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

REVOKE ALL ON FUNCTION public.gift_set_status_core(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gift_set_status_core(uuid, text) TO service_role;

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
