-- SQL-Tests: Statuswechsel fuer MAESTRO (gift_service_set_status) und gemeinsame Kernfunktion (gift_set_status_core).
-- Lauf (PGlite, keine echte DB): node supabase/tests/run-gift-sql-tests.mjs
-- Voraussetzung: Migrationen 20261120100000-200, 20261121120000, 20261123100000 und 20261219120000 angewendet. Alles in einer Transaktion, ROLLBACK am Ende.
BEGIN;

DO $$
DECLARE
  v_basket uuid; v_var uuid; o1 uuid; o2 uuid; o3 uuid; o4 uuid; n1 text; n2 text; n3 text; n4 text; r jsonb; caught boolean;
BEGIN
  INSERT INTO gift_baskets (slug, size_key, name_de, name_en, price_cents, active) VALUES ('t-svc','klein','T','T',9900,true) RETURNING id INTO v_basket;
  INSERT INTO gift_basket_variants (basket_id, key, label_de, label_en, stock_qty, stock_unlimited) VALUES (v_basket,'s1','S1','S1',10,false) RETURNING id INTO v_var;

  -- Vor-Ort-Bestellung, bestaetigt (reserved), Bestand reserviert
  INSERT INTO gift_orders (customer_name,customer_email,handover,handover_date,items_total_cents,total_cents,payment_method,status)
    VALUES ('a','a@x.de','pickup',current_date,9900,9900,'on_site','reserved') RETURNING id, order_number INTO o1, n1;
  PERFORM gift_reserve_stock(o1, jsonb_build_array(jsonb_build_object('variant_id',v_var,'qty',1)), now() + interval '35 minutes');

  -- 1) unbekannte Bestellnummer: Fehler als jsonb, keine Ausnahme
  r := gift_service_set_status('GK-00-99999', 'handed_over');
  ASSERT r->>'error' = 'order_not_found' AND (r->>'ok')::boolean = false, 'unbekannte Nummer';

  -- 2) unbekannter Zielstatus: ungueltiger Uebergang, Bestellung bleibt
  r := gift_service_set_status(n1, 'bogus');
  ASSERT r->>'error' = 'invalid_transition' AND r->>'status' = 'reserved', 'unbekannter Zielstatus';

  -- 3) reserved -> ready (Vor-Ort): Bestand sofort belegt
  r := gift_service_set_status(n1, 'ready');
  ASSERT (r->>'ok')::boolean AND r->>'status' = 'ready' AND r->>'paymentMethod' = 'on_site' AND (r->>'paid')::boolean = false, 'bereit, noch nicht bezahlt';
  ASSERT (SELECT status FROM gift_orders WHERE id = o1) = 'ready';

  -- 4) ready -> handed_over (Vor-Ort): bezahlt, Bestand abgebucht
  r := gift_service_set_status(n1, 'handed_over');
  ASSERT (r->>'ok')::boolean AND r->>'status' = 'handed_over' AND (r->>'paid')::boolean AND NOT (r->>'unchanged')::boolean, 'uebergeben + bezahlt';
  ASSERT (SELECT paid_at IS NOT NULL AND handed_over_at IS NOT NULL FROM gift_orders WHERE id = o1), 'paid_at und handed_over_at gesetzt';
  ASSERT (SELECT status FROM gift_stock_holds WHERE order_id = o1) = 'consumed', 'Bestand abgebucht';

  -- 5) Wiederholung: Zielstatus schon erreicht = unveraendert, kein Fehler, keine zweite Buchung
  r := gift_service_set_status(n1, 'handed_over');
  ASSERT (r->>'ok')::boolean AND (r->>'unchanged')::boolean AND r->>'status' = 'handed_over', 'Wiederholung idempotent';

  -- 6) uebergeben -> storniert: nicht erlaubt, aktueller Status wird gemeldet
  r := gift_service_set_status(n1, 'cancelled');
  ASSERT r->>'error' = 'invalid_transition' AND r->>'status' = 'handed_over', 'Storno nach Uebergabe gesperrt';

  -- 7) reserved -> cancelled: Hold freigegeben
  INSERT INTO gift_orders (customer_name,customer_email,handover,handover_date,items_total_cents,total_cents,payment_method,status)
    VALUES ('b','b@x.de','pickup',current_date,9900,9900,'on_site','reserved') RETURNING id, order_number INTO o2, n2;
  PERFORM gift_reserve_stock(o2, jsonb_build_array(jsonb_build_object('variant_id',v_var,'qty',1)), now() + interval '35 minutes');
  r := gift_service_set_status(n2, 'cancelled');
  ASSERT (r->>'ok')::boolean AND r->>'status' = 'cancelled', 'storniert';
  ASSERT (SELECT status FROM gift_stock_holds WHERE order_id = o2) = 'released', 'Hold freigegeben';
  ASSERT (SELECT cancelled_at IS NOT NULL FROM gift_orders WHERE id = o2);

  -- 8) online bezahlt (paid): uebergeben ohne Bestandsabgang und ohne neues paid_at
  INSERT INTO gift_orders (customer_name,customer_email,handover,handover_date,items_total_cents,total_cents,payment_method,status,paid_at)
    VALUES ('c','c@x.de','pickup',current_date,9900,9900,'online','paid', now() - interval '1 day') RETURNING id, order_number INTO o3, n3;
  r := gift_service_set_status(n3, 'handed_over');
  ASSERT (r->>'ok')::boolean AND r->>'paymentMethod' = 'online' AND (r->>'paid')::boolean, 'online bezahlt, uebergeben';

  -- 9) wartende Bestellung (pending): nur Storno erlaubt
  INSERT INTO gift_orders (customer_name,customer_email,handover,handover_date,items_total_cents,total_cents,status)
    VALUES ('d','d@x.de','pickup',current_date,9900,9900,'pending') RETURNING id, order_number INTO o4, n4;
  r := gift_service_set_status(n4, 'ready');
  ASSERT r->>'error' = 'invalid_transition' AND r->>'status' = 'pending', 'pending darf nicht auf bereit';

  -- 10) Admin-Weg unveraendert: gleiche Fassung des Kerns, gleiche Fehlermeldung
  r := gift_admin_set_status(o4, 'cancelled');
  ASSERT r->>'status' = 'cancelled', 'Admin-Weg storniert';
  caught := false;
  BEGIN
    PERFORM gift_admin_set_status(o4, 'ready');
  EXCEPTION WHEN OTHERS THEN caught := (SQLERRM LIKE 'invalid_transition cancelled -> ready');
  END;
  ASSERT caught, 'Admin-Weg meldet invalid_transition wie bisher';

  -- 11) Sperre vor der Idempotenzpruefung: der Dienst-Weg haelt die Zeilensperre bis zum Ende der Transaktion (Wiederholung wartet, sieht den neuen Status)
  ASSERT position('FOR UPDATE' IN upper(pg_get_functiondef('public.gift_service_set_status(text,text)'::regprocedure))) > 0
     AND position('FOR UPDATE' IN upper(pg_get_functiondef('public.gift_service_set_status(text,text)'::regprocedure)))
       < position('UNCHANGED' IN upper(pg_get_functiondef('public.gift_service_set_status(text,text)'::regprocedure))), 'Zeile wird vor der Idempotenzpruefung gesperrt';

  -- 12) Abgelaufene Vor-Ort-Bestellung (Antoine 19.12.2026): expired -> handed_over, Bestand genau einmal abgebucht, paid_at gesetzt
  DECLARE
    o5 uuid; n5 text; o6 uuid; n6 text; v_before int; v_after int;
  BEGIN
    INSERT INTO gift_orders (customer_name,customer_email,handover,handover_date,items_total_cents,total_cents,payment_method,status)
      VALUES ('e','e@x.de','pickup',current_date,9900,9900,'on_site','reserved') RETURNING id, order_number INTO o5, n5;
    PERFORM gift_reserve_stock(o5, jsonb_build_array(jsonb_build_object('variant_id',v_var,'qty',2)), now() + interval '35 minutes');
    PERFORM gift_release_stock(o5);   -- Ablauf wie im Betrieb: Hold freigegeben, Status expired
    UPDATE gift_orders SET status = 'expired' WHERE id = o5;
    SELECT stock_qty INTO v_before FROM gift_basket_variants WHERE id = v_var;
    r := gift_service_set_status(n5, 'handed_over');
    ASSERT (r->>'ok')::boolean AND r->>'status' = 'handed_over' AND (r->>'paid')::boolean AND r->>'paymentMethod' = 'on_site', 'expired on_site -> uebergeben + bezahlt';
    SELECT stock_qty INTO v_after FROM gift_basket_variants WHERE id = v_var;
    ASSERT v_before - v_after = 2, 'Bestand genau einmal abgebucht (2 Stueck)';
    ASSERT (SELECT status FROM gift_stock_holds WHERE order_id = o5) = 'consumed', 'Hold verbraucht';
    ASSERT (SELECT paid_at IS NOT NULL AND handed_over_at IS NOT NULL FROM gift_orders WHERE id = o5), 'paid_at und handed_over_at';
    r := gift_service_set_status(n5, 'handed_over');
    ASSERT (r->>'unchanged')::boolean, 'Wiederholung unveraendert';
    SELECT stock_qty INTO v_after FROM gift_basket_variants WHERE id = v_var;
    ASSERT v_before - v_after = 2, 'kein zweiter Abzug';
    INSERT INTO gift_orders (customer_name,customer_email,handover,handover_date,items_total_cents,total_cents,payment_method,status)
      VALUES ('f','f@x.de','pickup',current_date,9900,9900,'online','expired') RETURNING id, order_number INTO o6, n6;
    r := gift_service_set_status(n6, 'handed_over');
    ASSERT r->>'error' = 'invalid_transition' AND r->>'status' = 'expired', 'online expired bleibt gesperrt';
    UPDATE gift_orders SET payment_method = 'on_site' WHERE id = o6;
    r := gift_service_set_status(n6, 'ready');
    ASSERT r->>'error' = 'invalid_transition', 'expired -> ready bleibt gesperrt';
    r := gift_service_set_status(n6, 'cancelled');
    ASSERT r->>'error' = 'invalid_transition', 'expired -> cancelled bleibt gesperrt';
  END;

  RAISE NOTICE 'gift_status_service.sql: alle Assertions gruen';
END $$;

ROLLBACK;
