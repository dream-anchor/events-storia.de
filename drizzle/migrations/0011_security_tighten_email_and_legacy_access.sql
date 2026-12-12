-- 1) Backup table: lock down completely (service role only)
ALTER TABLE public.backup_email_delivery_logs_20260704 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.backup_email_delivery_logs_20260704 FROM anon, authenticated;

-- 2) v2_event_emails: admin/staff ALL policies already cover SELECT
DROP POLICY IF EXISTS "Authenticated users can read v2_event_emails" ON public.v2_event_emails;

-- 3) Email tables: full access only for admin/staff
DROP POLICY IF EXISTS "auth all event_email_filters" ON public.event_email_filters;
CREATE POLICY "Admins and staff manage event_email_filters" ON public.event_email_filters
  FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)));

DROP POLICY IF EXISTS "auth all email_classification_feedback" ON public.email_classification_feedback;
CREATE POLICY "Admins and staff manage email_classification_feedback" ON public.email_classification_feedback
  FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)));

DROP POLICY IF EXISTS "auth all event_email_links" ON public.event_email_links;
CREATE POLICY "Admins and staff manage event_email_links" ON public.event_email_links
  FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)));

DROP POLICY IF EXISTS "auth all sender_blocklist" ON public.email_sender_blocklist;
CREATE POLICY "Admins and staff manage sender_blocklist" ON public.email_sender_blocklist
  FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)));

-- 4) Read-only tables: only admin/staff may read
DROP POLICY IF EXISTS "auth read imap_sync_state" ON public.imap_sync_state;
CREATE POLICY "Admins and staff read imap_sync_state" ON public.imap_sync_state
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)));

DROP POLICY IF EXISTS "auth read email_attachments" ON public.email_attachments;
CREATE POLICY "Admins and staff read email_attachments" ON public.email_attachments
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)));

DROP POLICY IF EXISTS "Authenticated users can read email_messages" ON public._legacy_email_messages;
CREATE POLICY "Admins and staff read legacy_email_messages" ON public._legacy_email_messages
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)));

DROP POLICY IF EXISTS "admin_select_responses" ON public._legacy_offer_customer_responses;
CREATE POLICY "Admins and staff read legacy_offer_customer_responses" ON public._legacy_offer_customer_responses
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role)));

-- 5) Remove open inserts on retired tables and the funnel leads table
DROP POLICY IF EXISTS "anon_insert_response" ON public._legacy_offer_customer_responses;
DROP POLICY IF EXISTS "Anyone can insert inquiries" ON public._legacy_event_inquiries;
DROP POLICY IF EXISTS "Anyone can insert orders" ON public._legacy_catering_orders;
DROP POLICY IF EXISTS "Anon insert group_inquiries" ON public._legacy_group_inquiries;
DROP POLICY IF EXISTS "Anyone can insert leads_funnel" ON public.leads_funnel;

-- 6) Storage: reads only for admin/staff
DROP POLICY IF EXISTS "auth read email-attachments" ON storage.objects;
CREATE POLICY "Admins and staff read email-attachments" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'email-attachments' AND ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role))));

DROP POLICY IF EXISTS "Anyone can view photo-album files" ON storage.objects;
CREATE POLICY "Admins and staff read photo-album" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'photo-album' AND ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role))));

DROP POLICY IF EXISTS "Authenticated can read group-inquiry-uploads" ON storage.objects;
CREATE POLICY "Admins and staff read group-inquiry-uploads" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'group-inquiry-uploads' AND ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'staff'::public.app_role))));