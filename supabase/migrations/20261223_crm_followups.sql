-- Automated Omnichannel Follow-Up Queue (WhatsApp <24h + Luxury Email >24h)
CREATE TABLE IF NOT EXISTS public.crm_followups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_id UUID REFERENCES public.crm_whatsapp_chats(id) ON DELETE CASCADE,
    lead_id UUID REFERENCES public.course_leads(id) ON DELETE SET NULL,
    phone_number TEXT,
    email TEXT,
    full_name TEXT,
    funnel_type TEXT NOT NULL CHECK (funnel_type IN ('curso', 'arreglo', 'novia')),
    step INTEGER NOT NULL DEFAULT 1,
    channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'email')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'cancelled', 'converted', 'failed')),
    scheduled_for TIMESTAMPTZ NOT NULL,
    sent_at TIMESTAMPTZ,
    metadata JSONB DEFAULT '{}'::jsonb,
    error_log TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_followups_due
    ON public.crm_followups (status, scheduled_for)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_crm_followups_chat
    ON public.crm_followups (chat_id, status);

CREATE INDEX IF NOT EXISTS idx_crm_followups_lead
    ON public.crm_followups (lead_id, status);

ALTER TABLE public.crm_followups ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'crm_followups' AND policyname = 'authenticated_all_crm_followups'
    ) THEN
        CREATE POLICY authenticated_all_crm_followups
            ON public.crm_followups
            FOR ALL
            TO authenticated
            USING (true)
            WITH CHECK (true);
    END IF;
END $$;
