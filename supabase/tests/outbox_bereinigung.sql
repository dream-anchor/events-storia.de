-- SQL-Tests der Outbox-Bereinigung (Migration 20261214120000_maestro_outbox_bereinigung.sql). Lauf gegen eine Wegwerf-/Branch-DB (NIE Produktion):
--   psql "$TEST_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/outbox_bereinigung.sql
-- oder komplett (Stub-Schema + Migrationen + dieser Test) ohne Datenbank: node supabase/tests/run-outbox-sql-tests.mjs
-- Alles in einer Transaktion mit ROLLBACK am Ende. Jede Prüfung wirft bei Abweichung, der Lauf bricht dann ab.
BEGIN;

-- ─── Hilfen ──────────────────────────────────────────────────────────────
CREATE FUNCTION pg_temp.zeile(p_id text, p_status text, p_sent_vor interval, p_payload jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.maestro_handoff_outbox
    (delivery_event_id, source_order_id, payload, raw_body, payload_hash, status, sent_at, created_at, last_attempt_at)
  VALUES
    (p_id, 'GS-' || p_id, p_payload, p_payload::text, 'hash-' || p_id, p_status,
     CASE WHEN p_sent_vor IS NULL THEN NULL ELSE now() - p_sent_vor END,
     now() - interval '60 days',
     now() - interval '59 days')
$$;

CREATE FUNCTION pg_temp.gutschein(p_id text, p_voucher jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'deliveryEventId', p_id, 'sourceSystem', 'events-storia-v1', 'sourceOrderId', 'GS-' || p_id, 'orderNumber', 'GS-' || p_id,
    'customerName', 'Kaeufer ' || p_id, 'customerEmail', p_id || '@example.invalid', 'amountTotalCents', 5000,
    'orderKind', 'voucher', 'paymentStatus', 'paid',
    'lines', jsonb_build_array(jsonb_build_object('name', 'Gutschein 50,00 EUR', 'qty', 1, 'unitCents', 5000)),
    'transaction', jsonb_build_object('provider', 'stripe', 'providerTransactionId', 'pi_' || p_id, 'amountCents', 5000),
    'voucher', p_voucher)
$$;

CREATE FUNCTION pg_temp.pruefe(p_ok boolean, p_text text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'TEST FEHLGESCHLAGEN: %', p_text; END IF;
END $$;

-- ─── Fixture ─────────────────────────────────────────────────────────────
-- voller Freitext, wie ihn baueVoucher() erzeugt
SELECT pg_temp.zeile('alt_voll', 'sent', interval '31 days', pg_temp.gutschein('alt_voll',
  '{"design":"festlich","occasion":"Geburtstag","recipientName":"Erika Mustermann","dedication":"Alles Gute, Oma!","fromName":"Max Muster"}'));
SELECT pg_temp.zeile('alt_teil', 'sent', interval '45 days', pg_temp.gutschein('alt_teil',
  '{"design":"schlicht","dedication":"Nur eine Widmung"}'));
SELECT pg_temp.zeile('alt_ohne', 'sent', interval '40 days', pg_temp.gutschein('alt_ohne', '{"design":"schlicht"}'));
SELECT pg_temp.zeile('alt_leer', 'sent', interval '40 days', pg_temp.gutschein('alt_leer', '{}'));
SELECT pg_temp.zeile('jung', 'sent', interval '29 days', pg_temp.gutschein('jung',
  '{"design":"festlich","occasion":"Hochzeit","recipientName":"Jung Paar","dedication":"Noch frisch","fromName":"Gast"}'));
-- Erstattung auf dem Gutscheinweg: kein voucher-Objekt
SELECT pg_temp.zeile('refund_alt', 'sent', interval '35 days',
  pg_temp.gutschein('refund_alt', '{}') - 'voucher');
-- andere Bestellart mit Freitext: nicht Gegenstand dieser Bereinigung
SELECT pg_temp.zeile('catering_alt', 'sent', interval '35 days', jsonb_build_object(
  'deliveryEventId', 'catering_alt', 'orderKind', 'catering', 'customerName', 'Cat Kunde', 'message', 'Bitte ohne Zwiebeln', 'occasion', 'Firmenfeier'));
-- nicht zugestellt: unangetastet, egal wie alt
SELECT pg_temp.zeile('x_pending',    'pending',    NULL, pg_temp.gutschein('x_pending',    '{"recipientName":"P","dedication":"P","fromName":"P","occasion":"P"}'));
SELECT pg_temp.zeile('x_processing', 'processing', NULL, pg_temp.gutschein('x_processing', '{"recipientName":"P","dedication":"P","fromName":"P","occasion":"P"}'));
SELECT pg_temp.zeile('x_retry',      'retry',      NULL, pg_temp.gutschein('x_retry',      '{"recipientName":"P","dedication":"P","fromName":"P","occasion":"P"}'));
SELECT pg_temp.zeile('x_failed',     'failed',     NULL, pg_temp.gutschein('x_failed',     '{"recipientName":"P","dedication":"P","fromName":"P","occasion":"P"}'));
SELECT pg_temp.zeile('x_conflict',   'conflict',   NULL, pg_temp.gutschein('x_conflict',   '{"recipientName":"P","dedication":"P","fromName":"P","occasion":"P"}'));
-- defensiv: nicht 'sent', aber mit altem sent_at (darf nie bereinigt werden)
SELECT pg_temp.zeile('x_failed_sent_at', 'failed', interval '90 days', pg_temp.gutschein('x_failed_sent_at', '{"recipientName":"P","dedication":"P","fromName":"P","occasion":"P"}'));

CREATE TEMP TABLE vorher AS SELECT * FROM public.maestro_handoff_outbox;

-- ─── Lauf 1 ──────────────────────────────────────────────────────────────
CREATE TEMP TABLE lauf1 AS SELECT public.scrub_maestro_handoff_outbox() AS n;
SELECT pg_temp.pruefe((SELECT n FROM lauf1) = 2, 'Lauf 1 muss genau alt_voll und alt_teil bereinigen, war: ' || (SELECT n FROM lauf1));

-- alt_voll: vier Felder weg, Motiv bleibt, payload UND raw_body ohne Klartext
SELECT pg_temp.pruefe(
  (SELECT payload -> 'voucher' FROM public.maestro_handoff_outbox WHERE delivery_event_id = 'alt_voll') = '{"design":"festlich"}'::jsonb,
  'alt_voll: voucher darf nur noch design enthalten');
SELECT pg_temp.pruefe(
  (SELECT raw_body !~* 'Erika|Mustermann|Oma|Max Muster|Geburtstag|recipientName|dedication|fromName|occasion'
     FROM public.maestro_handoff_outbox WHERE delivery_event_id = 'alt_voll'),
  'alt_voll: raw_body enthält noch Freitext oder Feldnamen');
SELECT pg_temp.pruefe(
  (SELECT raw_body::jsonb = payload FROM public.maestro_handoff_outbox WHERE delivery_event_id = 'alt_voll'),
  'alt_voll: raw_body und payload müssen dieselbe Nutzlast tragen');
-- alles außerhalb von voucher unverändert (Betrag, Bestellnummer, Käufer, Transaktion, Positionen)
SELECT pg_temp.pruefe(
  (SELECT n.payload - 'voucher' = v.payload - 'voucher'
     FROM public.maestro_handoff_outbox n JOIN vorher v USING (id) WHERE n.delivery_event_id = 'alt_voll'),
  'alt_voll: Nutzlast außerhalb von voucher wurde verändert');
-- technische Spalten unverändert, inkl. Zeitstempel und Hash
SELECT pg_temp.pruefe(
  (SELECT (n.status, n.sent_at, n.created_at, n.last_attempt_at, n.payload_hash, n.delivery_event_id, n.source_order_id, n.attempt_count)
        IS NOT DISTINCT FROM
          (v.status, v.sent_at, v.created_at, v.last_attempt_at, v.payload_hash, v.delivery_event_id, v.source_order_id, v.attempt_count)
     FROM public.maestro_handoff_outbox n JOIN vorher v USING (id) WHERE n.delivery_event_id = 'alt_voll'),
  'alt_voll: technische Spalten (Status, Zeitstempel, Hash, Ids) wurden verändert');

-- alt_teil: auch eine Teilmenge der Felder wird entfernt
SELECT pg_temp.pruefe(
  (SELECT payload -> 'voucher' FROM public.maestro_handoff_outbox WHERE delivery_event_id = 'alt_teil') = '{"design":"schlicht"}'::jsonb,
  'alt_teil: dedication muss entfernt sein, design bleibt');

-- Alles andere: bitgleich wie vorher
SELECT pg_temp.pruefe(
  (SELECT count(*) = 0 FROM (
     SELECT n.* FROM public.maestro_handoff_outbox n JOIN vorher v USING (id)
      WHERE n.delivery_event_id NOT IN ('alt_voll', 'alt_teil')
        AND (n.payload IS DISTINCT FROM v.payload OR n.raw_body IS DISTINCT FROM v.raw_body OR n.status IS DISTINCT FROM v.status)
   ) abweichend),
  'unzuzustellende/junge/fremde Zeilen wurden verändert: ' ||
  COALESCE((SELECT string_agg(n.delivery_event_id, ', ')
     FROM public.maestro_handoff_outbox n JOIN vorher v USING (id)
      WHERE n.delivery_event_id NOT IN ('alt_voll', 'alt_teil')
        AND (n.payload IS DISTINCT FROM v.payload OR n.raw_body IS DISTINCT FROM v.raw_body OR n.status IS DISTINCT FROM v.status)), ''));

-- gezielt die Grenzfälle benennen, damit ein Fehlschlag lesbar bleibt
SELECT pg_temp.pruefe((SELECT payload -> 'voucher' ->> 'recipientName' FROM public.maestro_handoff_outbox WHERE delivery_event_id = 'jung') = 'Jung Paar',
  '29 Tage nach Zustellung darf noch nichts entfernt sein');
SELECT pg_temp.pruefe((SELECT payload ->> 'message' FROM public.maestro_handoff_outbox WHERE delivery_event_id = 'catering_alt') = 'Bitte ohne Zwiebeln',
  'Nicht-Gutschein-Zeilen dürfen nicht bereinigt werden');
SELECT pg_temp.pruefe((SELECT count(*) = 6 FROM public.maestro_handoff_outbox
   WHERE delivery_event_id LIKE 'x\_%' AND payload -> 'voucher' ->> 'dedication' = 'P'),
  'nicht zugestellte Zeilen (pending/processing/retry/failed/conflict) müssen unangetastet bleiben');

-- Der Konflikt-Alarm darf durch das Bereinigen nie ausgelöst werden (Status ändert sich nicht)
SELECT pg_temp.pruefe((SELECT count(*) = 0 FROM public.stub_system_reports), 'Bereinigung hat einen Konflikt-Alarm ausgelöst');

-- ─── Lauf 2: idempotent ──────────────────────────────────────────────────
CREATE TEMP TABLE zwischen AS SELECT * FROM public.maestro_handoff_outbox;
CREATE TEMP TABLE lauf2 AS SELECT public.scrub_maestro_handoff_outbox() AS n;
SELECT pg_temp.pruefe((SELECT n FROM lauf2) = 0, 'Lauf 2 muss 0 Zeilen ändern, war: ' || (SELECT n FROM lauf2));
SELECT pg_temp.pruefe(
  (SELECT count(*) = 0 FROM public.maestro_handoff_outbox n JOIN zwischen z USING (id)
    WHERE n.payload IS DISTINCT FROM z.payload OR n.raw_body IS DISTINCT FROM z.raw_body),
  'Lauf 2 hat Zeilen verändert');

-- ─── Frist ist einstellbar, aber nie unter einem Tag ─────────────────────
SELECT pg_temp.pruefe(public.scrub_maestro_handoff_outbox(28) = 1, 'Frist 28 Tage muss jetzt "jung" (29 Tage) erfassen');
SELECT pg_temp.pruefe((SELECT payload -> 'voucher' FROM public.maestro_handoff_outbox WHERE delivery_event_id = 'jung') = '{"design":"festlich"}'::jsonb,
  'jung: nach Frist 28 Tage bereinigt');
DO $$
BEGIN
  BEGIN PERFORM public.scrub_maestro_handoff_outbox(0); RAISE EXCEPTION 'KEIN_FEHLER';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM = 'KEIN_FEHLER' THEN RAISE EXCEPTION 'Frist 0 muss abgelehnt werden'; END IF; END;
  BEGIN PERFORM public.scrub_maestro_handoff_outbox(NULL); RAISE EXCEPTION 'KEIN_FEHLER';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM = 'KEIN_FEHLER' THEN RAISE EXCEPTION 'Frist NULL muss abgelehnt werden'; END IF; END;
END $$;

-- ─── Rechte: nur service_role (und der Cron-Besitzer) ────────────────────
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM public.scrub_maestro_handoff_outbox(); RAISE EXCEPTION 'KEIN_FEHLER';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
            WHEN OTHERS THEN IF SQLERRM = 'KEIN_FEHLER' THEN RAISE EXCEPTION 'anon darf die Bereinigung nicht ausführen'; ELSE RAISE; END IF; END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM public.scrub_maestro_handoff_outbox(); RAISE EXCEPTION 'KEIN_FEHLER';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
            WHEN OTHERS THEN IF SQLERRM = 'KEIN_FEHLER' THEN RAISE EXCEPTION 'authenticated darf die Bereinigung nicht ausführen'; ELSE RAISE; END IF; END;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT public.scrub_maestro_handoff_outbox();  -- darf laufen
RESET ROLE;

-- ─── Job: genau einer, täglich, ruft die Funktion auf (auch nach 2. Anwendung der Migration) ───
SELECT pg_temp.pruefe((SELECT count(*) = 1 FROM cron.job WHERE jobname = 'maestro-outbox-bereinigung'),
  'es muss genau ein Job maestro-outbox-bereinigung geben');
SELECT pg_temp.pruefe((SELECT schedule = '30 3 * * *' AND command LIKE '%public.scrub_maestro_handoff_outbox()%'
                         FROM cron.job WHERE jobname = 'maestro-outbox-bereinigung'),
  'Job muss täglich 03:30 UTC die Funktion aufrufen');

ROLLBACK;
