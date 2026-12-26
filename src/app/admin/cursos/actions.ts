'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export type ClassSessionStatus = 'pending' | 'scheduled' | 'attended' | 'missed' | 'rescheduled';

export interface CourseClassSession {
  number: number;
  date: string; // 'YYYY-MM-DD' or ''
  block: string; // '10:00–12:00' | ... | ''
  status: ClassSessionStatus;
  notes?: string;
}

export interface CourseEnrollmentMeta {
  modalidad: 1 | 2;
  companion_name?: string;
  total_amount: number;
  paid_amount: number;
  payment_method?: string;
  payment_ref?: string;
  enrolled_at?: string;
  expires_at?: string;
  preferred_block?: string;
  brings_own_machine?: boolean;
  teacher_notes?: string;
  sessions: CourseClassSession[];
}

export interface CourseLeadRecord {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  course_id: string | null;
  course_name: string | null;
  current_level: string | null;
  message: string | null;
  status: string | null;
  source: string | null;
  created_at: string;
  updated_at: string | null;
  enrollment: CourseEnrollmentMeta;
}

function buildDefaultEnrollment(row: {
  course_id?: string | null;
  course_name?: string | null;
  message?: string | null;
  status?: string | null;
  created_at?: string | null;
}): CourseEnrollmentMeta {
  const combined = `${row.course_name || ''} ${row.message || ''}`.toLowerCase();
  const isAsesoria = row.course_id === 'asesoria' || /asesor[ií]a/.test(combined);
  const isDuo = /d[uú]o|pack\s*2|2\s*estudiant|110\.?000/.test(combined);
  const modalidad: 1 | 2 = !isAsesoria && isDuo ? 2 : 1;
  const totalAmount = isAsesoria ? 70000 : modalidad === 2 ? 110000 : 70000;
  const isPaid = row.status === 'pagado' || row.status === 'enrolled';
  const sessionCount = isAsesoria ? 1 : 3;

  const enrolledDate = row.created_at ? new Date(row.created_at) : new Date();
  const expiresDate = new Date(enrolledDate.getTime() + 180 * 24 * 60 * 60 * 1000);

  const blockMatch = (row.message || '').match(/(10:00|12:00|14:00|16:00|18:00)[\s–-]+(12:00|14:00|16:00|18:00|20:00)/);
  const preferredBlock = blockMatch ? `${blockMatch[1]}–${blockMatch[2]}` : '';

  const sessions: CourseClassSession[] = Array.from({ length: sessionCount }, (_, idx) => ({
    number: idx + 1,
    date: '',
    block: '',
    status: 'pending',
    notes: '',
  }));

  return {
    modalidad,
    companion_name: '',
    total_amount: totalAmount,
    paid_amount: isPaid ? totalAmount : 0,
    payment_method: isPaid ? 'Webpay / POS' : '',
    payment_ref: '',
    enrolled_at: enrolledDate.toISOString(),
    expires_at: expiresDate.toISOString(),
    preferred_block: preferredBlock,
    brings_own_machine: false,
    teacher_notes: '',
    sessions,
  };
}

function extractEnrollment(rawTranscript: any, row: any): CourseEnrollmentMeta {
  const fallback = buildDefaultEnrollment(row);
  if (rawTranscript && typeof rawTranscript === 'object' && !Array.isArray(rawTranscript) && rawTranscript.enrollment) {
    const e = rawTranscript.enrollment;
    return {
      ...fallback,
      ...e,
      modalidad: e.modalidad === 2 ? 2 : 1,
      total_amount: Number(e.total_amount ?? fallback.total_amount),
      paid_amount: Number(e.paid_amount ?? fallback.paid_amount),
      sessions:
        Array.isArray(e.sessions) && e.sessions.length > 0
          ? e.sessions.map((s: any, idx: number) => ({
              number: Number(s.number || idx + 1),
              date: String(s.date || ''),
              block: String(s.block || ''),
              status: (s.status || 'pending') as ClassSessionStatus,
              notes: String(s.notes || ''),
            }))
          : fallback.sessions,
    };
  }
  return fallback;
}

function packChatTranscript(existingRaw: any, enrollment: CourseEnrollmentMeta) {
  const history = Array.isArray(existingRaw)
    ? existingRaw
    : existingRaw && Array.isArray(existingRaw.history)
      ? existingRaw.history
      : [];
  return { enrollment, history };
}

export async function getCourseLeadsAction() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('course_leads')
    .select('id, full_name, email, phone, course_id, course_name, current_level, message, status, source, chat_transcript, created_at, updated_at')
    .order('updated_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching course_leads:', error);
    return { leads: [] as CourseLeadRecord[], error: error.message };
  }

  const leads: CourseLeadRecord[] = (data || []).map((row: any) => ({
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    course_id: row.course_id,
    course_name: row.course_name,
    current_level: row.current_level,
    message: row.message,
    status: row.status,
    source: row.source,
    created_at: row.created_at,
    updated_at: row.updated_at,
    enrollment: extractEnrollment(row.chat_transcript, row),
  }));

  return { leads };
}

export async function updateCourseLeadStatusAction(id: string, status: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from('course_leads')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);

  if (error) {
    return { success: false, error: error.message };
  }
  revalidatePath('/admin/cursos');
  return { success: true };
}

export async function saveCourseEnrollmentAction(input: {
  id: string;
  full_name?: string;
  phone?: string;
  email?: string;
  course_name?: string;
  status?: string;
  enrollment: CourseEnrollmentMeta;
}) {
  const supabase = await createClient();
  const { data: existing, error: fetchErr } = await supabase
    .from('course_leads')
    .select('chat_transcript')
    .eq('id', input.id)
    .single();

  if (fetchErr) {
    return { success: false, error: fetchErr.message };
  }

  const packed = packChatTranscript(existing?.chat_transcript, input.enrollment);
  const updateFields: Record<string, any> = {
    chat_transcript: packed,
    updated_at: new Date().toISOString(),
  };
  if (input.full_name !== undefined) updateFields.full_name = input.full_name.trim();
  if (input.phone !== undefined) updateFields.phone = input.phone.trim();
  if (input.email !== undefined) updateFields.email = input.email.trim();
  if (input.course_name !== undefined) updateFields.course_name = input.course_name.trim();
  if (input.status !== undefined) updateFields.status = input.status;

  const { error } = await supabase
    .from('course_leads')
    .update(updateFields)
    .eq('id', input.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath('/admin/cursos');
  return { success: true };
}

export async function createManualCourseLeadAction(input: {
  full_name: string;
  phone: string;
  email?: string;
  course_name: string;
  current_level?: string;
  message?: string;
  enrollImmediately?: boolean;
  modalidad?: 1 | 2;
  companion_name?: string;
  total_amount?: number;
  paid_amount?: number;
  payment_method?: string;
  preferred_block?: string;
  brings_own_machine?: boolean;
  teacher_notes?: string;
}) {
  const supabase = await createClient();
  const topic = input.course_name.trim() || 'Iniciación a la Costura';
  const courseId = /asesor[ií]a/i.test(topic)
    ? 'asesoria'
    : /iniciaci[oó]n/i.test(topic)
      ? 'iniciacion'
      : topic
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 40) || 'curso_general';

  const now = new Date();
  const expires = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000);
  const modalidad: 1 | 2 = input.modalidad === 2 ? 2 : 1;
  const totalAmount = Number(input.total_amount ?? (modalidad === 2 ? 110000 : 70000));
  const paidAmount = Number(input.paid_amount ?? (input.enrollImmediately ? totalAmount : 0));
  const sessionCount = courseId === 'asesoria' ? 1 : 3;

  const enrollment: CourseEnrollmentMeta = {
    modalidad,
    companion_name: input.companion_name?.trim() || '',
    total_amount: totalAmount,
    paid_amount: paidAmount,
    payment_method: input.payment_method?.trim() || (input.enrollImmediately ? 'Presencial Atelier' : ''),
    payment_ref: '',
    enrolled_at: now.toISOString(),
    expires_at: expires.toISOString(),
    preferred_block: input.preferred_block || '',
    brings_own_machine: Boolean(input.brings_own_machine),
    teacher_notes: input.teacher_notes?.trim() || '',
    sessions: Array.from({ length: sessionCount }, (_, idx) => ({
      number: idx + 1,
      date: '',
      block: '',
      status: 'pending',
      notes: '',
    })),
  };

  const { error } = await supabase.from('course_leads').insert([
    {
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      email: input.email?.trim() || '',
      course_id: courseId,
      course_name: topic,
      current_level: input.current_level || 'ninguno',
      message: input.message?.trim() || '',
      status: input.enrollImmediately ? 'enrolled' : 'waitlist',
      source: 'admin_manual',
      chat_transcript: { enrollment, history: [] },
    },
  ]);

  if (error) {
    return { success: false, error: error.message };
  }
  revalidatePath('/admin/cursos');
  return { success: true };
}

export async function deleteCourseLeadAction(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from('course_leads').delete().eq('id', id);
  if (error) {
    return { success: false, error: error.message };
  }
  revalidatePath('/admin/cursos');
  return { success: true };
}
