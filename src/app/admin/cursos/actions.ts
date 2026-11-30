'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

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
}

export async function getCourseLeadsAction() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('course_leads')
    .select('id, full_name, email, phone, course_id, course_name, current_level, message, status, source, created_at, updated_at')
    .order('updated_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching course_leads:', error);
    return { leads: [] as CourseLeadRecord[], error: error.message };
  }

  return { leads: (data || []) as CourseLeadRecord[] };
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

export async function createManualCourseLeadAction(input: {
  full_name: string;
  phone: string;
  email?: string;
  course_name: string;
  current_level?: string;
  message?: string;
}) {
  const supabase = await createClient();
  const topic = input.course_name.trim() || 'Costura general';
  const courseId =
    topic
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40) || 'curso_general';

  const { error } = await supabase.from('course_leads').insert([
    {
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      email: input.email?.trim() || '',
      course_id: courseId,
      course_name: topic,
      current_level: input.current_level || 'ninguno',
      message: input.message?.trim() || '',
      status: 'waitlist',
      source: 'admin_manual',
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
