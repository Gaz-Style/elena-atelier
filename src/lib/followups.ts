import { createClient } from '@supabase/supabase-js';

const getSupabaseAdmin = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

export type FollowUpFunnel = 'curso' | 'arreglo' | 'novia';
export type FollowUpChannel = 'whatsapp' | 'email';

export interface FollowUpPayload {
  kind?: 'crm_followup' | 'admin_reminder';
  chat_id?: string | null;
  lead_id?: string | null;
  phone_number?: string | null;
  email?: string | null;
  full_name?: string | null;
  funnel_type: FollowUpFunnel;
  step: number;
  channel: FollowUpChannel;
  scheduled_for: string; // ISO UTC
  last_customer_interaction: string; // ISO UTC (enforces Meta 24h WhatsApp window)
  course_id?: string;
  course_name?: string;
  modalidad?: 1 | 2;
  price?: number;
  checkout_url?: string;
  is_gift?: boolean;
  context_summary?: string;
}

/**
 * Adjusts a target UTC date so that in America/Santiago it falls strictly within 09:30–20:15.
 * Never sends automated messages late at night or early morning.
 */
export function clampToChileBusinessHours(targetUtc: Date, maxUtc?: Date): Date | null {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(targetUtc);

  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  const hour = get('hour');
  const minute = get('minute');
  const minsOfDay = hour * 60 + minute;

  let adjusted = new Date(targetUtc.getTime());

  // Before 09:30 -> move to 09:45 same day
  if (minsOfDay < 9 * 60 + 30) {
    const diffMins = 9 * 60 + 45 - minsOfDay;
    adjusted = new Date(targetUtc.getTime() + diffMins * 60000);
  }
  // After 20:15 -> move to 09:45 next day
  else if (minsOfDay > 20 * 60 + 15) {
    const minsUntilMidnight = 24 * 60 - minsOfDay;
    adjusted = new Date(targetUtc.getTime() + (minsUntilMidnight + 9 * 60 + 45) * 60000);
  }

  // If WhatsApp 24h ceiling is specified and clamping pushed past it, try 19:45 before ceiling or skip
  if (maxUtc && adjusted.getTime() > maxUtc.getTime()) {
    const fallback = new Date(maxUtc.getTime() - 20 * 60000);
    if (fallback.getTime() <= Date.now() + 10 * 60000) return null;
    // Check fallback hour in Santiago
    const fbHour = Number(
      new Intl.DateTimeFormat('en-US', { timeZone: 'America/Santiago', hour: '2-digit', hour12: false }).format(fallback)
    );
    if (fbHour < 9 || fbHour > 20) return null;
    return fallback;
  }

  return adjusted;
}

/**
 * Cancels all pending scheduled follow-ups for a chat, lead, or phone number.
 * Called immediately whenever the client replies, pays, books an appointment, or opts out.
 */
export async function cancelPendingFollowUps(params: {
  chatId?: string | null;
  leadId?: string | null;
  phoneNumber?: string | null;
  reason?: string;
}) {
  const { chatId, leadId, phoneNumber, reason = 'cancelled_by_activity' } = params;
  if (!chatId && !leadId && !phoneNumber) return 0;

  try {
    const supabase = getSupabaseAdmin();
    const { data: pendingTasks } = await supabase
      .from('ai_agent_tasks')
      .select('id, payload')
      .eq('agent_role', 'marketing_seo')
      .eq('status', 'pending')
      .limit(200);

    if (!pendingTasks || pendingTasks.length === 0) return 0;

    const cleanPhone = phoneNumber ? phoneNumber.replace(/\D/g, '').slice(-9) : '';
    const idsToCancel = pendingTasks
      .filter((t: any) => {
        const p = t.payload || {};
        if (p.kind !== 'crm_followup') return false;
        if (chatId && p.chat_id === chatId) return true;
        if (leadId && p.lead_id === leadId) return true;
        if (cleanPhone && p.phone_number && String(p.phone_number).replace(/\D/g, '').slice(-9) === cleanPhone) return true;
        return false;
      })
      .map((t: any) => t.id);

    if (idsToCancel.length === 0) return 0;

    await supabase
      .from('ai_agent_tasks')
      .update({
        status: 'completed',
        result: { outcome: 'cancelled', reason },
        error_log: `cancelled:${reason}`,
        processed_at: new Date().toISOString(),
      })
      .in('id', idsToCancel);

    return idsToCancel.length;
  } catch (err) {
    console.error('[FollowUps] Error cancelling pending follow-ups:', err);
    return 0;
  }
}

/**
 * Schedules the omnichannel follow-up cadence for a Course prospect:
 * - Step 1: WhatsApp T+2.5h (inside Meta 24h window, business hours)
 * - Step 2: WhatsApp T+20h (inside Meta 24h window, business hours)
 * - Step 3: Luxury Email T+48h (if email captured)
 * - Step 4: Luxury Email T+7d (if email captured)
 */
export async function scheduleCourseFollowUpSequence(params: {
  chatId?: string | null;
  leadId?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  fullName?: string | null;
  courseId?: string;
  courseName?: string;
  modalidad?: 1 | 2;
  price?: number;
  checkoutUrl?: string;
  isGift?: boolean;
  contextSummary?: string;
}) {
  try {
    const supabase = getSupabaseAdmin();
    const now = new Date();
    const lastInteractionIso = now.toISOString();
    const waWindowMax = new Date(now.getTime() + 23 * 60 * 60 * 1000); // 23h safety cap inside Meta's 24h window

    // Cancel any previous pending sequence for this client to avoid duplicate touches
    await cancelPendingFollowUps({
      chatId: params.chatId,
      leadId: params.leadId,
      phoneNumber: params.phoneNumber,
      reason: 'superseded_by_new_course_sequence',
    });

    const rows: Array<{ agent_role: string; status: string; error_log: string; payload: FollowUpPayload }> = [];

    const basePayload = {
      kind: 'crm_followup' as const,
      chat_id: params.chatId || null,
      lead_id: params.leadId || null,
      phone_number: params.phoneNumber || null,
      email: params.email || null,
      full_name: params.fullName || null,
      funnel_type: 'curso' as const,
      last_customer_interaction: lastInteractionIso,
      course_id: params.courseId || 'iniciacion',
      course_name: params.courseName || 'Iniciación a la Costura',
      modalidad: params.modalidad || 1,
      price: params.price || (params.modalidad === 2 ? 110000 : 70000),
      checkout_url: params.checkoutUrl,
      is_gift: !!params.isGift,
      context_summary: params.contextSummary || '',
    };

    // Step 1: WhatsApp T+2.5h
    if (params.phoneNumber) {
      const t1 = clampToChileBusinessHours(new Date(now.getTime() + 150 * 60000), waWindowMax);
      if (t1) {
        rows.push({
          agent_role: 'marketing_seo',
          status: 'pending',
          error_log: `curso_step1_whatsapp:${t1.toISOString()}`,
          payload: { ...basePayload, step: 1, channel: 'whatsapp', scheduled_for: t1.toISOString() },
        });
      }

      // Step 2: WhatsApp T+20h (only if distinct by at least 4h from step 1)
      const t2 = clampToChileBusinessHours(new Date(now.getTime() + 20 * 60 * 60000), waWindowMax);
      if (t2 && (!t1 || t2.getTime() - t1.getTime() >= 4 * 60 * 60000)) {
        rows.push({
          agent_role: 'marketing_seo',
          status: 'pending',
          error_log: `curso_step2_whatsapp:${t2.toISOString()}`,
          payload: { ...basePayload, step: 2, channel: 'whatsapp', scheduled_for: t2.toISOString() },
        });
      }
    }

    // Step 3 (T+48h) & Step 4 (T+7d): Luxury Email (no 24h Meta restriction, $0 cost)
    if (params.email && params.email.includes('@')) {
      const t3 = clampToChileBusinessHours(new Date(now.getTime() + 48 * 60 * 60000));
      const t4 = clampToChileBusinessHours(new Date(now.getTime() + 7 * 24 * 60 * 60000));
      if (t3) {
        rows.push({
          agent_role: 'marketing_seo',
          status: 'pending',
          error_log: `curso_step3_email:${t3.toISOString()}`,
          payload: { ...basePayload, step: 3, channel: 'email', scheduled_for: t3.toISOString() },
        });
      }
      if (t4) {
        rows.push({
          agent_role: 'marketing_seo',
          status: 'pending',
          error_log: `curso_step4_email:${t4.toISOString()}`,
          payload: { ...basePayload, step: 4, channel: 'email', scheduled_for: t4.toISOString() },
        });
      }
    }

    if (rows.length > 0) {
      const { error: insErr } = await supabase.from('ai_agent_tasks').insert(rows);
      if (insErr) console.error('[FollowUps] Insert error (course):', insErr);
    }

    return rows.length;
  } catch (err) {
    console.error('[FollowUps] Error scheduling course follow-up sequence:', err);
    return 0;
  }
}

/**
 * Schedules a gentle 2-touch WhatsApp follow-up for Repair / Bridal prospects who inquired
 * about a price or sent a photo but did not book an appointment yet.
 */
export async function scheduleRepairFollowUpSequence(params: {
  chatId?: string | null;
  phoneNumber?: string | null;
  fullName?: string | null;
  funnelType?: 'arreglo' | 'novia';
  contextSummary?: string;
}) {
  if (!params.phoneNumber) return 0;

  try {
    const supabase = getSupabaseAdmin();
    const now = new Date();
    const waWindowMax = new Date(now.getTime() + 23 * 60 * 60 * 1000);

    await cancelPendingFollowUps({
      chatId: params.chatId,
      phoneNumber: params.phoneNumber,
      reason: 'superseded_by_new_repair_sequence',
    });

    const rows: Array<{ agent_role: string; status: string; error_log: string; payload: FollowUpPayload }> = [];
    const basePayload = {
      kind: 'crm_followup' as const,
      chat_id: params.chatId || null,
      lead_id: null,
      phone_number: params.phoneNumber,
      email: null,
      full_name: params.fullName || null,
      funnel_type: params.funnelType || ('arreglo' as const),
      last_customer_interaction: now.toISOString(),
      context_summary: (params.contextSummary || '').slice(0, 220),
    };

    const t1 = clampToChileBusinessHours(new Date(now.getTime() + 3 * 60 * 60000), waWindowMax);
    if (t1) {
      rows.push({
        agent_role: 'marketing_seo',
        status: 'pending',
        error_log: `repair_step1_whatsapp:${t1.toISOString()}`,
        payload: { ...basePayload, step: 1, channel: 'whatsapp', scheduled_for: t1.toISOString() },
      });
    }

    const t2 = clampToChileBusinessHours(new Date(now.getTime() + 20 * 60 * 60000), waWindowMax);
    if (t2 && (!t1 || t2.getTime() - t1.getTime() >= 4 * 60 * 60000)) {
      rows.push({
        agent_role: 'marketing_seo',
        status: 'pending',
        error_log: `repair_step2_whatsapp:${t2.toISOString()}`,
        payload: { ...basePayload, step: 2, channel: 'whatsapp', scheduled_for: t2.toISOString() },
      });
    }

    if (rows.length > 0) {
      const { error: insErr } = await supabase.from('ai_agent_tasks').insert(rows);
      if (insErr) console.error('[FollowUps] Insert error (repair):', insErr);
    }
    return rows.length;
  } catch (err) {
    console.error('[FollowUps] Error scheduling repair follow-up sequence:', err);
    return 0;
  }
}
