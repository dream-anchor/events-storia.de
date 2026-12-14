-- =============================================================================
-- MAESTRO-Outbox: personenbezogene Freitexte von Gutscheinkaeufen nach 30 Tagen entfernen
--
-- Begruendung (Entscheidung Antoine 14.12.2026, Datensparsamkeit, DSGVO Art. 5 Abs. 1 lit. c und e):
-- Seit PR #60 uebergibt der Shop Gutscheinkaeufe ueber public.maestro_handoff_outbox an MAESTRO. Die Nutzlast
-- (Spalten payload UND raw_body, raw_body ist der eingefrorene Text derselben Nutzlast) traegt unter `voucher`
-- personenbezogene Freitexte der Kaeufer:
--   recipientName  Name der beschenkten Person
--   fromName       Name des Schenkenden (Von-Name)
--   dedication     Widmung / Nachricht
--   occasion       Anlass
-- Nach erfolgreicher Zustellung braucht der Shop sie nicht mehr: MAESTRO hat sie, der Gutschein ist ausgestellt.
-- Deshalb werden diese vier Felder 30 Tage NACH ERFOLGREICHER ZUSTELLUNG (sent_at) aus der Outbox entfernt.
--
-- Was bleibt: delivery_event_id, source_order_id, status, alle Zeitstempel, payload_hash, Betrag, Bestellnummer,
-- Kaeufername/-adresse und alle uebrigen Felder der Nutzlast, ausserdem voucher.design (Motiv, kein Personenbezug).
-- Nicht angefasst werden Zeilen, die noch nicht zugestellt sind (pending, processing, retry, failed, conflict):
-- sie werden fuer die Zustellung bzw. manuelle Nacharbeit noch gebraucht.
--
-- Technik:
--  - Die Felder werden per `jsonb - text[]` aus payload->'voucher' entfernt; raw_body wird aus der bereinigten
--    Nutzlast neu geschrieben, damit auch der Text keinen Klartext behaelt (Format = jsonb::text, nicht mehr die
--    stableStringify-Form; eine zugestellte Zeile wird nie erneut gesendet, claim_maestro_handoffs und
--    retry-maestro-handoff schliessen status='sent' aus).
--  - payload_hash bleibt unveraendert: er ist der Nachweis, was zugestellt wurde, und die Idempotenz beim
--    erneuten Einreihen haengt an ihm (enqueueMaestroHandoff vergleicht ihn). Er ist ein Hash ueber den ganzen
--    Body und gibt die Freitexte nicht her.
--  - Idempotent: eine Zeile ohne die vier Felder faellt aus dem WHERE; der zweite Lauf aendert nichts (0 Zeilen).
--  - Der AFTER-UPDATE-Trigger tg_maestro_handoff_conflict_notify reagiert nur auf status='conflict'; das
--    Bereinigen aendert den Status nie und loest ihn daher nicht aus.
--  - Ablauf wie die uebrigen reinen SQL-Jobs im Repo (gift-sweep-holds): SECURITY-DEFINER-Funktion + pg_cron,
--    kein Secret, kein HTTP-Aufruf.
--
-- Pruefen nach dem Ausspielen (read-only):
--   -- Zeilen, die laenger als 30 Tage zugestellt und noch nicht bereinigt sind (muss nach dem ersten Lauf 0 sein):
--   SELECT count(*) FROM public.maestro_handoff_outbox
--    WHERE status = 'sent' AND sent_at < now() - interval '30 days'
--      AND payload->'voucher' ?| ARRAY['recipientName','dedication','fromName','occasion'];
--   -- letzter Lauf des Jobs:
--   SELECT status, return_message, start_time FROM cron.job_run_details
--    WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'maestro-outbox-bereinigung')
--    ORDER BY start_time DESC LIMIT 3;
-- =============================================================================

CREATE OR REPLACE FUNCTION public.scrub_maestro_handoff_outbox(p_retention_days integer DEFAULT 30)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  -- Eine einzige Stelle fuer die Feldliste. Neue Freitext-Felder in MaestroVoucher
  -- (supabase/functions/_shared/maestroHandoff.ts) hier ergaenzen.
  c_felder constant text[] := ARRAY['recipientName', 'dedication', 'fromName', 'occasion'];
  v_anzahl integer;
BEGIN
  -- Schutz: eine Frist unter einem Tag (oder NULL) wuerde frisch zugestellte Zeilen sofort leeren.
  IF p_retention_days IS NULL OR p_retention_days < 1 THEN
    RAISE EXCEPTION 'scrub_maestro_handoff_outbox: p_retention_days muss >= 1 sein (war: %)', p_retention_days;
  END IF;

  UPDATE public.maestro_handoff_outbox o
     SET payload  = jsonb_set(o.payload, '{voucher}', (o.payload -> 'voucher') - c_felder),
         raw_body = jsonb_set(o.payload, '{voucher}', (o.payload -> 'voucher') - c_felder)::text
   WHERE o.status = 'sent'
     AND o.sent_at IS NOT NULL
     AND o.sent_at < now() - make_interval(days => p_retention_days)
     AND jsonb_typeof(o.payload -> 'voucher') = 'object'
     AND (o.payload -> 'voucher') ?| c_felder;

  GET DIAGNOSTICS v_anzahl = ROW_COUNT;
  RETURN v_anzahl;
END
$fn$;

COMMENT ON FUNCTION public.scrub_maestro_handoff_outbox(integer) IS
  'Entfernt recipientName, fromName, dedication, occasion aus payload.voucher und raw_body zugestellter (status=sent) '
  'Outbox-Zeilen, deren Zustellung (sent_at) laenger als p_retention_days (Vorgabe 30) zurueckliegt. Idempotent, gibt die '
  'Zahl bereinigter Zeilen zurueck. Taeglich per pg_cron (maestro-outbox-bereinigung). Datensparsamkeit, DSGVO Art. 5 Abs. 1 lit. c/e.';

REVOKE ALL ON FUNCTION public.scrub_maestro_handoff_outbox(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scrub_maestro_handoff_outbox(integer) TO service_role;

-- ─── Taeglicher Job (03:30 UTC) ──────────────────────────────────────────
-- Muster wie gift-sweep-holds (20261120100100_gift_baskets_rpcs.sql): vorhandenen Job gleichen Namens erst
-- entfernen, dann neu anlegen, damit die Migration mehrfach anwendbar bleibt. Der Cron-Teil steht bewusst am
-- Ende; die SQL-Tests (supabase/tests/run-outbox-sql-tests.mjs) fuehren ihn gegen einen Stub aus.
CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
DECLARE j bigint;
BEGIN
  FOR j IN SELECT jobid FROM cron.job WHERE jobname = 'maestro-outbox-bereinigung' LOOP
    PERFORM cron.unschedule(j);
  END LOOP;
END $$;

SELECT cron.schedule('maestro-outbox-bereinigung', '30 3 * * *', $cron$ SELECT public.scrub_maestro_handoff_outbox(); $cron$);
