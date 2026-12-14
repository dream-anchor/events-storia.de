-- Stub für die SQL-Tests der Outbox-Bereinigung (outbox_bereinigung.sql) in PGlite. NUR Wegwerf-DB, NIE Supabase/Produktion.
-- Bildet nach, was die Outbox-Migrationen außerhalb ihres Schemas brauchen: Rollen, pg_cron (protokolliert nur die Aufrufe),
-- report_system_error_internal (protokolliert Meldungen, damit der Test sieht, ob der Konflikt-Trigger anschlägt).
-- Runner: supabase/tests/run-outbox-sql-tests.mjs
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA cron;
CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(p_name text, p_schedule text, p_command text) RETURNS bigint LANGUAGE sql
  AS $$ INSERT INTO cron.job (jobname, schedule, command) VALUES (p_name, p_schedule, p_command) RETURNING jobid $$;
CREATE FUNCTION cron.unschedule(p_jobid bigint) RETURNS boolean LANGUAGE sql
  AS $$ DELETE FROM cron.job WHERE jobid = p_jobid RETURNING true $$;
CREATE TABLE public.stub_system_reports (id bigserial PRIMARY KEY, source text, message text);
CREATE FUNCTION public.report_system_error_internal(p_app text, p_source text, p_severity text, p_message text, p_hash text, p_context jsonb, p_a text, p_b text)
  RETURNS void LANGUAGE sql AS $$ INSERT INTO public.stub_system_reports (source, message) VALUES (p_source, p_message) $$;
