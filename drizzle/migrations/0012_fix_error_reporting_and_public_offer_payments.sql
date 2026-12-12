CREATE OR REPLACE FUNCTION public.report_system_error_internal(p_project project_key, p_source text, p_severity text, p_message text, p_payload_hash text, p_payload jsonb, p_url text DEFAULT NULL::text, p_user_agent text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, count integer, was_new boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_existing_id uuid;
  v_count integer;
BEGIN
  SELECT se.id, se.count INTO v_existing_id, v_count
  FROM public.system_errors se
  WHERE se.project = p_project
    AND se.payload_hash = p_payload_hash
    AND se.resolved_at IS NULL
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.system_errors se
    SET count = se.count + 1,
        last_seen = now(),
        payload = COALESCE(p_payload, se.payload),
        url = COALESCE(p_url, se.url),
        user_agent = COALESCE(p_user_agent, se.user_agent)
    WHERE se.id = v_existing_id
    RETURNING se.id, se.count INTO v_existing_id, v_count;

    RETURN QUERY SELECT v_existing_id, v_count, false;
  ELSE
    INSERT INTO public.system_errors (
      project, source, severity, message, payload_hash, payload, url, user_agent
    ) VALUES (
      p_project, p_source, p_severity, p_message, p_payload_hash, p_payload, p_url, p_user_agent
    )
    RETURNING system_errors.id, system_errors.count INTO v_existing_id, v_count;

    RETURN QUERY SELECT v_existing_id, v_count, true;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_offer_payments(p_inquiry_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'payment_type', p.payment_type::text,
      'amount_cents', p.amount_cents,
      'status', p.status::text,
      'due_date', p.due_date,
      'due_days_before_event', p.due_days_before_event,
      'paid_at', p.paid_at,
      'paid_via', p.paid_via,
      'stripe_payment_link_url', p.stripe_payment_link_url
    ) ORDER BY p.created_at), '[]'::jsonb)
  FROM public.v2_payments p
  WHERE p.event_id = p_inquiry_id
    AND p.status::text NOT IN ('cancelled', 'refunded', 'draft');
$function$;

REVOKE EXECUTE ON FUNCTION public.get_public_offer_payments(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_offer_payments(uuid) TO anon, authenticated, service_role;