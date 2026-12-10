-- Add authenticated-only RLS policies to the 13 tables that had RLS enabled with 0 policies.
-- This unblocks admin server actions (/admin/ai-agents, /admin/crm, body_measurements, notification_logs, etc.)
-- while keeping public/anon access strictly blocked.

DROP POLICY IF EXISTS "Authenticated access" ON public.ai_agent_tasks;
DROP POLICY IF EXISTS "Authenticated access" ON public.ai_knowledge_base;
DROP POLICY IF EXISTS "Authenticated access" ON public.bill_of_materials;
DROP POLICY IF EXISTS "Authenticated access" ON public.body_measurements;
DROP POLICY IF EXISTS "Authenticated access" ON public.bot_knowledge_base;
DROP POLICY IF EXISTS "Authenticated access" ON public.client_measurements;
DROP POLICY IF EXISTS "Authenticated access" ON public.crm_chat_messages;
DROP POLICY IF EXISTS "Authenticated access" ON public.hrm_garment_assignments;
DROP POLICY IF EXISTS "Authenticated access" ON public.notification_logs;
DROP POLICY IF EXISTS "Authenticated access" ON public.production_bundles;
DROP POLICY IF EXISTS "Authenticated access" ON public.production_events;
DROP POLICY IF EXISTS "Authenticated access" ON public.styles;
DROP POLICY IF EXISTS "Authenticated access" ON public.variants;

CREATE POLICY "Authenticated access" ON public.ai_agent_tasks FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.ai_knowledge_base FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.bill_of_materials FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.body_measurements FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.bot_knowledge_base FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.client_measurements FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.crm_chat_messages FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.hrm_garment_assignments FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.notification_logs FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.production_bundles FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.production_events FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.styles FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.variants FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
