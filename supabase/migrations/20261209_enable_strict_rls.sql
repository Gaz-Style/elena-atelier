-- Strict RLS hardening for Elena Atelier (project tdzotbtoaserlrynhxum)
-- Ensures all public tables have RLS enabled and removes public/anon access from private business tables.
-- Note: Backend Server Actions / API Routes / Webhooks use SUPABASE_SERVICE_ROLE_KEY (bypasses RLS).
-- Admin UI uses Supabase Auth (role = authenticated).

-- 1. Enable RLS on all 13 tables that currently have RLS disabled
ALTER TABLE public.catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_whatsapp_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fixed_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_notifications ENABLE ROW LEVEL SECURITY;

-- 2. Drop legacy anon / public permissive policies on private tables
DROP POLICY IF EXISTS "Permitir todo a anon" ON public.chart_of_accounts;
DROP POLICY IF EXISTS "Permitir todo a anon" ON public.expenses;
DROP POLICY IF EXISTS "Permitir todo a anon" ON public.fixed_costs;
DROP POLICY IF EXISTS "Permitir todo a anon" ON public.journal_entries;
DROP POLICY IF EXISTS "Permitir todo a anon" ON public.journal_items;

DROP POLICY IF EXISTS "Admin CRUD customers" ON public.customers;
DROP POLICY IF EXISTS "Allow admin all" ON public.customers;
DROP POLICY IF EXISTS "Allow public insert" ON public.customers;

DROP POLICY IF EXISTS "Admin puede ver logs de sesiones" ON public.admin_sessions_log;
DROP POLICY IF EXISTS "Permitir insertar logs de sesión" ON public.admin_sessions_log;

DROP POLICY IF EXISTS "Admin CRUD agendamientos" ON public.agendamientos;
DROP POLICY IF EXISTS "Permitir inserts en agendamientos" ON public.agendamientos;
DROP POLICY IF EXISTS "Permitir select en agendamientos" ON public.agendamientos;
DROP POLICY IF EXISTS "Permitir update en agendamientos" ON public.agendamientos;

DROP POLICY IF EXISTS "Admin CRUD atelier_config" ON public.atelier_config;
DROP POLICY IF EXISTS "Permitir todo a todos" ON public.atelier_config;

DROP POLICY IF EXISTS "Admin CRUD atelier_operators" ON public.atelier_operators;
DROP POLICY IF EXISTS "Permitir todo a todos en operators" ON public.atelier_operators;

DROP POLICY IF EXISTS "Allow public select budgets" ON public.budgets;
DROP POLICY IF EXISTS "Allow service role insert budgets" ON public.budgets;

DROP POLICY IF EXISTS "Allow insert access for cash_movements" ON public.cash_movements;
DROP POLICY IF EXISTS "Allow read access to all authenticated users for cash_movements" ON public.cash_movements;
DROP POLICY IF EXISTS "Allow update access for cash_movements" ON public.cash_movements;

DROP POLICY IF EXISTS "Allow insert access for cash_registers" ON public.cash_registers;
DROP POLICY IF EXISTS "Allow read access to all authenticated users for cash_registers" ON public.cash_registers;
DROP POLICY IF EXISTS "Allow update access for cash_registers" ON public.cash_registers;

DROP POLICY IF EXISTS "Service role can manage course_leads" ON public.course_leads;
DROP POLICY IF EXISTS "Allow all operations on crm_email_threads" ON public.crm_email_threads;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.erp_inventory;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.erp_order_bom;
DROP POLICY IF EXISTS "Allow all operations on marketing_campaigns" ON public.marketing_campaigns;
DROP POLICY IF EXISTS "Allow all operations on marketing_tasks" ON public.marketing_tasks;
DROP POLICY IF EXISTS "Allow full access for all authenticated users" ON public.planner_tasks;

DROP POLICY IF EXISTS "Admin CRUD sales_ledger" ON public.sales_ledger;
DROP POLICY IF EXISTS "Enable insert access for all users" ON public.sales_ledger;
DROP POLICY IF EXISTS "Enable read access for all authenticated users" ON public.sales_ledger;
DROP POLICY IF EXISTS "Enable update access for all users" ON public.sales_ledger;

DROP POLICY IF EXISTS "Admin CRUD system_logs" ON public.system_logs;
DROP POLICY IF EXISTS "Enable insert access for all users" ON public.system_logs;
DROP POLICY IF EXISTS "Enable read access for all authenticated users" ON public.system_logs;

-- 3. Create strict authenticated-only policies on private tables
CREATE POLICY "Authenticated access" ON public.admin_sessions_log FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.agendamientos FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.analytic_accounts FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.atelier_config FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.atelier_operators FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.budgets FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.cash_movements FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.cash_registers FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.chart_of_accounts FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.company_settings FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.course_leads FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.crm_email_threads FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.crm_whatsapp_chats FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.crm_whatsapp_messages FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.customers FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.erp_inventory FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.erp_order_bom FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.expenses FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.fixed_costs FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.journal_entries FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.journal_items FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.marketing_campaigns FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.marketing_tasks FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.planner_tasks FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.providers FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.purchase_ledger FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.sales_ledger FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.system_logs FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access" ON public.system_notifications FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

-- 4. Catalog: public read-only, authenticated write
DROP POLICY IF EXISTS "Public read catalog" ON public.catalog;
DROP POLICY IF EXISTS "Authenticated manage catalog" ON public.catalog;
CREATE POLICY "Public read catalog" ON public.catalog FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Authenticated manage catalog" ON public.catalog FOR ALL TO authenticated USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
