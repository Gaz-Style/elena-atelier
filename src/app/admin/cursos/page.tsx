'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  Search,
  Plus,
  Trash2,
  MessageCircle,
  Mail,
  Loader2,
  X,
  Users,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  UserPlus,
  Sparkles,
  Check,
  AlertCircle,
} from 'lucide-react';
import {
  getCourseLeadsAction,
  updateCourseLeadStatusAction,
  createManualCourseLeadAction,
  deleteCourseLeadAction,
  saveCourseEnrollmentAction,
  type CourseLeadRecord,
  type CourseEnrollmentMeta,
  type CourseClassSession,
  type ClassSessionStatus,
} from './actions';

const MAX_SEATS_PER_BLOCK = 4;

const SATURDAY_BLOCKS = [
  '10:00–12:00',
  '12:00–14:00',
  '14:00–16:00',
  '16:00–18:00',
  '18:00–20:00',
];

const STATUS_OPTIONS = [
  { value: 'new', label: 'Nuevo', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
  { value: 'interested', label: 'Interesada', badge: 'bg-sky-50 text-sky-800 border-sky-200' },
  { value: 'qualified', label: 'Calificada (Link enviado)', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  { value: 'chatting', label: 'En Conversación', badge: 'bg-purple-50 text-purple-800 border-purple-200' },
  { value: 'followup_1', label: 'Seguimiento #1 (WA)', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'followup_2', label: 'Seguimiento #2 (WA)', badge: 'bg-amber-100 text-amber-900 border-amber-300' },
  { value: 'followup_3', label: 'Seguimiento #3 (Email)', badge: 'bg-orange-50 text-orange-800 border-orange-200' },
  { value: 'followup_4', label: 'Seguimiento #4 (Email)', badge: 'bg-orange-100 text-orange-900 border-orange-300' },
  { value: 'waitlist', label: 'Lista de Espera', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'contacted', label: 'Contactada', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { value: 'pagado', label: 'Pagado', badge: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  { value: 'enrolled', label: 'Inscrita', badge: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  { value: 'lost', label: 'Descartada / Perdida', badge: 'bg-red-50 text-red-700 border-red-200' },
  { value: 'archived', label: 'Archivado', badge: 'bg-gray-100 text-gray-600 border-gray-200' },
];

const SESSION_STATUS_META: Record<ClassSessionStatus, { label: string; style: string }> = {
  pending: { label: 'Sin agendar', style: 'bg-zinc-100 text-zinc-600 border-zinc-200' },
  scheduled: { label: 'Agendada', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  attended: { label: 'Asistió', style: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  rescheduled: { label: 'Reprogramada', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  missed: { label: 'Ausente', style: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function generateUpcomingSaturdays(count = 14): string[] {
  // Inicia en el sábado 9 de enero de 2027 (o el próximo sábado si ya pasó)
  const start = new Date('2027-01-09T12:00:00');
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const base = today > start ? new Date(today) : new Date(start);
  const diffToSat = (6 - base.getDay() + 7) % 7;
  base.setDate(base.getDate() + diffToSat);

  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i * 7);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${day}`);
  }
  return dates;
}

function formatShortSaturday(dateStr: string) {
  if (!dateStr) return 'Sin fecha';
  try {
    const d = new Date(`${dateStr}T12:00:00`);
    return d.toLocaleDateString('es-CL', { weekday: 'short', day: '2-digit', month: 'short' });
  } catch {
    return dateStr;
  }
}

function formatSourceLabel(source: string | null) {
  if (source === 'whatsapp_meta_ad') return 'Meta Ads → Bot WA';
  if (source === 'whatsapp_bot') return 'Bot WhatsApp';
  if (source === 'pos_presencial') return 'POS Presencial';
  if (source === 'cursos_page') return 'Web /cursos';
  if (source === 'admin_manual') return 'Registro Manual';
  return source || 'Web';
}

function formatWaLink(phone: string | null) {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 9 && digits.startsWith('9')) digits = '56' + digits;
  return `https://wa.me/${digits}`;
}

function isEnrolledStatus(status: string | null) {
  return status === 'pagado' || status === 'enrolled';
}

export default function AdminCursosCentralPage() {
  const [leads, setLeads] = useState<CourseLeadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'students' | 'calendar' | 'leads'>('students');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [savingId, setSavingId] = useState<string | null>(null);

  // Calendar state
  const upcomingSaturdays = useMemo(() => generateUpcomingSaturdays(14), []);
  const [selectedSaturday, setSelectedSaturday] = useState<string>(() => generateUpcomingSaturdays(1)[0]);
  const [assigningBlock, setAssigningBlock] = useState<string | null>(null);
  const [selectedStudentToAssign, setSelectedStudentToAssign] = useState<string>('');

  // Modal: Crear Nueva Interesada o Inscribir Nuevo Alumno
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [newEnrollMode, setNewEnrollMode] = useState(true);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formCourse, setFormCourse] = useState('Iniciación a la Costura');
  const [formModalidad, setFormModalidad] = useState<1 | 2>(1);
  const [formCompanion, setFormCompanion] = useState('');
  const [formTotal, setFormTotal] = useState('70000');
  const [formPaid, setFormPaid] = useState('70000');
  const [formPayMethod, setFormPayMethod] = useState('POS Tarjeta');
  const [formPreferredBlock, setFormPreferredBlock] = useState('');
  const [formOwnMachine, setFormOwnMachine] = useState(false);
  const [formNotes, setFormNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modal: Editar Ficha de Alumno (Pagos + Asistencia + Clases)
  const [editingStudent, setEditingStudent] = useState<CourseLeadRecord | null>(null);
  const [editDraft, setEditDraft] = useState<{
    full_name: string;
    phone: string;
    email: string;
    course_name: string;
    status: string;
    enrollment: CourseEnrollmentMeta;
  } | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  async function loadLeads() {
    setLoading(true);
    const res = await getCourseLeadsAction();
    const list = res.leads || [];
    setLeads(list);
    // Si aún no hay alumnos inscritos, abrir en Interesados la primera vez
    setLoading(false);
  }

  useEffect(() => {
    loadLeads();
  }, []);

  const enrolledStudents = useMemo(() => leads.filter((l) => isEnrolledStatus(l.status)), [leads]);
  const interestedLeads = useMemo(() => leads.filter((l) => !isEnrolledStatus(l.status)), [leads]);

  // Si ya cargó y no hay inscritos pero sí interesados, mostrar interesados por defecto solo al inicio
  const didAutoPickTab = React.useRef(false);
  useEffect(() => {
    if (!loading && !didAutoPickTab.current) {
      didAutoPickTab.current = true;
      if (enrolledStudents.length === 0 && interestedLeads.length > 0) {
        setActiveTab('leads');
      }
    }
  }, [loading, enrolledStudents.length, interestedLeads.length]);

  // KPIs globales
  const kpis = useMemo(() => {
    let totalSeatsEnrolled = 0;
    let totalPaid = 0;
    let totalPending = 0;
    let classesAttended = 0;
    let classesScheduled = 0;

    for (const s of enrolledStudents) {
      const e = s.enrollment;
      totalSeatsEnrolled += e.modalidad === 2 ? 2 : 1;
      totalPaid += Number(e.paid_amount || 0);
      totalPending += Math.max(0, Number(e.total_amount || 0) - Number(e.paid_amount || 0));
      for (const ses of e.sessions || []) {
        if (ses.status === 'attended') classesAttended++;
        if (ses.status === 'scheduled') classesScheduled++;
      }
    }

    return {
      enrolledRecords: enrolledStudents.length,
      totalSeatsEnrolled,
      totalPaid,
      totalPending,
      classesAttended,
      classesScheduled,
      interestedCount: interestedLeads.length,
    };
  }, [enrolledStudents, interestedLeads]);

  const topTopics = useMemo(() => {
    const map = new Map<string, number>();
    leads.forEach((l) => {
      const topic = (l.course_name || 'Sin especificar').trim();
      map.set(topic, (map.get(topic) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [leads]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enrolledStudents;
    return enrolledStudents.filter(
      (s) =>
        (s.full_name || '').toLowerCase().includes(q) ||
        (s.enrollment.companion_name || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.course_name || '').toLowerCase().includes(q)
    );
  }, [enrolledStudents, search]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (sourceFilter !== 'all' && (l.source || 'cursos_page') !== sourceFilter) return false;
      if (statusFilter !== 'all' && (l.status || 'new') !== statusFilter) return false;
      if (!q) return true;
      return (
        (l.full_name || '').toLowerCase().includes(q) ||
        (l.phone || '').toLowerCase().includes(q) ||
        (l.email || '').toLowerCase().includes(q) ||
        (l.course_name || '').toLowerCase().includes(q) ||
        (l.message || '').toLowerCase().includes(q)
      );
    });
  }, [leads, search, sourceFilter, statusFilter]);

  // Mapa de ocupación por sábado y bloque
  const saturdayBookings = useMemo(() => {
    const map: Record<string, Record<string, Array<{ student: CourseLeadRecord; sessionIndex: number; session: CourseClassSession }>>> = {};
    for (const s of enrolledStudents) {
      s.enrollment.sessions.forEach((ses, idx) => {
        if (!ses.date || !ses.block || ses.status === 'rescheduled' || ses.status === 'pending') return;
        if (!map[ses.date]) map[ses.date] = {};
        if (!map[ses.date][ses.block]) map[ses.date][ses.block] = [];
        map[ses.date][ses.block].push({ student: s, sessionIndex: idx, session: ses });
      });
    }
    return map;
  }, [enrolledStudents]);

  function getSeatsForBlock(dateStr: string, block: string) {
    const list = saturdayBookings[dateStr]?.[block] || [];
    return list.reduce((sum, item) => sum + (item.student.enrollment.modalidad === 2 ? 2 : 1), 0);
  }

  function getTotalSeatsForSaturday(dateStr: string) {
    return SATURDAY_BLOCKS.reduce((sum, blk) => sum + getSeatsForBlock(dateStr, blk), 0);
  }

  function openEditModal(record: CourseLeadRecord, promoteToEnrolled = false) {
    const cloneEnrollment: CourseEnrollmentMeta = {
      ...record.enrollment,
      paid_amount: promoteToEnrolled && record.enrollment.paid_amount === 0
        ? record.enrollment.total_amount
        : record.enrollment.paid_amount,
      payment_method: promoteToEnrolled && !record.enrollment.payment_method
        ? 'POS Presencial'
        : record.enrollment.payment_method,
      sessions: record.enrollment.sessions.map((s) => ({ ...s })),
    };
    setEditingStudent(record);
    setEditDraft({
      full_name: record.full_name || '',
      phone: record.phone || '',
      email: record.email || '',
      course_name: record.course_name || 'Iniciación a la Costura',
      status: promoteToEnrolled ? 'enrolled' : record.status || 'enrolled',
      enrollment: cloneEnrollment,
    });
  }

  async function handleSaveEditModal(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStudent || !editDraft) return;
    setIsSavingEdit(true);
    const res = await saveCourseEnrollmentAction({
      id: editingStudent.id,
      full_name: editDraft.full_name,
      phone: editDraft.phone,
      email: editDraft.email,
      course_name: editDraft.course_name,
      status: editDraft.status,
      enrollment: editDraft.enrollment,
    });
    setIsSavingEdit(false);
    if (res.success) {
      setEditingStudent(null);
      setEditDraft(null);
      await loadLeads();
      if (isEnrolledStatus(editDraft.status)) setActiveTab('students');
    } else {
      alert(res.error || 'Error guardando la ficha');
    }
  }

  async function handleQuickToggleSessionAttendance(student: CourseLeadRecord, sessionIndex: number) {
    setSavingId(student.id);
    const nextSessions = student.enrollment.sessions.map((s, idx) => {
      if (idx !== sessionIndex) return s;
      const nextStatus: ClassSessionStatus =
        s.status === 'attended'
          ? s.date && s.block
            ? 'scheduled'
            : 'pending'
          : 'attended';
      return { ...s, status: nextStatus };
    });
    const nextEnrollment = { ...student.enrollment, sessions: nextSessions };
    const res = await saveCourseEnrollmentAction({
      id: student.id,
      enrollment: nextEnrollment,
    });
    if (res.success) {
      setLeads((prev) =>
        prev.map((l) => (l.id === student.id ? { ...l, enrollment: nextEnrollment } : l))
      );
    }
    setSavingId(null);
  }

  async function handleUnscheduleSession(student: CourseLeadRecord, sessionIndex: number) {
    setSavingId(student.id);
    const nextSessions = student.enrollment.sessions.map((s, idx) =>
      idx === sessionIndex ? { ...s, date: '', block: '', status: 'pending' as ClassSessionStatus } : s
    );
    const nextEnrollment = { ...student.enrollment, sessions: nextSessions };
    const res = await saveCourseEnrollmentAction({ id: student.id, enrollment: nextEnrollment });
    if (res.success) {
      setLeads((prev) =>
        prev.map((l) => (l.id === student.id ? { ...l, enrollment: nextEnrollment } : l))
      );
    }
    setSavingId(null);
  }

  async function handleAssignStudentToBlock(block: string) {
    const student = enrolledStudents.find((s) => s.id === selectedStudentToAssign);
    if (!student) return;

    const neededSeats = student.enrollment.modalidad === 2 ? 2 : 1;
    const usedSeats = getSeatsForBlock(selectedSaturday, block);
    if (usedSeats + neededSeats > MAX_SEATS_PER_BLOCK) {
      alert(`Este bloque tiene ${usedSeats}/${MAX_SEATS_PER_BLOCK} cupos ocupados y este alumno requiere ${neededSeats} cupo(s).`);
      return;
    }

    const freeIdx = student.enrollment.sessions.findIndex((s) => s.status === 'pending' || s.status === 'rescheduled');
    if (freeIdx === -1) {
      alert('Este alumno ya tiene todas sus clases agendadas o completadas.');
      return;
    }

    setSavingId(student.id);
    const nextSessions = student.enrollment.sessions.map((s, idx) =>
      idx === freeIdx
        ? { ...s, date: selectedSaturday, block, status: 'scheduled' as ClassSessionStatus }
        : s
    );
    const nextEnrollment = {
      ...student.enrollment,
      preferred_block: student.enrollment.preferred_block || block,
      sessions: nextSessions,
    };

    const res = await saveCourseEnrollmentAction({ id: student.id, enrollment: nextEnrollment });
    if (res.success) {
      setLeads((prev) =>
        prev.map((l) => (l.id === student.id ? { ...l, enrollment: nextEnrollment } : l))
      );
      setAssigningBlock(null);
      setSelectedStudentToAssign('');
    }
    setSavingId(null);
  }

  async function handleStatusChange(id: string, newStatus: string) {
    setSavingId(id);
    const res = await updateCourseLeadStatusAction(id, newStatus);
    if (res.success) {
      setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, status: newStatus } : l)));
    }
    setSavingId(null);
  }

  async function handleDelete(lead: CourseLeadRecord) {
    if (!window.confirm(`¿Eliminar el registro de "${lead.full_name}"?`)) return;
    setSavingId(lead.id);
    const res = await deleteCourseLeadAction(lead.id);
    if (res.success) {
      setLeads((prev) => prev.filter((l) => l.id !== lead.id));
    }
    setSavingId(null);
  }

  function openNewModal(enroll: boolean) {
    setNewEnrollMode(enroll);
    setFormName('');
    setFormPhone('');
    setFormEmail('');
    setFormCourse('Iniciación a la Costura');
    setFormModalidad(1);
    setFormCompanion('');
    setFormTotal('70000');
    setFormPaid(enroll ? '70000' : '0');
    setFormPayMethod('POS Tarjeta');
    setFormPreferredBlock('');
    setFormOwnMachine(false);
    setFormNotes('');
    setIsNewModalOpen(true);
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formName.trim() || !formPhone.trim()) return;
    setIsSubmitting(true);
    const res = await createManualCourseLeadAction({
      full_name: formName,
      phone: formPhone,
      email: formEmail,
      course_name: formCourse,
      message: formNotes,
      enrollImmediately: newEnrollMode,
      modalidad: formModalidad,
      companion_name: formCompanion,
      total_amount: Number(formTotal) || (formModalidad === 2 ? 110000 : 70000),
      paid_amount: newEnrollMode ? Number(formPaid) || 0 : 0,
      payment_method: formPayMethod,
      preferred_block: formPreferredBlock,
      brings_own_machine: formOwnMachine,
      teacher_notes: formNotes,
    });
    setIsSubmitting(false);
    if (res.success) {
      setIsNewModalOpen(false);
      await loadLeads();
      if (newEnrollMode) setActiveTab('students');
    } else {
      alert(res.error || 'Error guardando registro');
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-serif font-medium text-brand-charcoal flex items-center gap-2.5">
            <GraduationCap className="w-6 h-6 text-amber-700" />
            Central de Cursos & Alumnos
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Administra alumnos inscritos, pagos, asistencia a las 3 clases, calendario de sábados (máx. {MAX_SEATS_PER_BLOCK} por bloque) e interesados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/pos"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-amber-50 text-amber-900 border border-amber-200 text-xs font-semibold rounded-md hover:bg-amber-100 transition-colors"
          >
            <CreditCard className="w-4 h-4" />
            Cobrar en POS
          </Link>
          <button
            onClick={() => openNewModal(false)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-white text-brand-charcoal border border-gray-200 text-xs font-semibold rounded-md hover:bg-gray-50 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nueva Interesada
          </button>
          <button
            onClick={() => openNewModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-brand-charcoal text-white text-xs font-semibold rounded-md hover:bg-black transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            Inscribir Alumno
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Alumnos Inscritos</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-brand-charcoal mt-1">{kpis.totalSeatsEnrolled}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {kpis.enrolledRecords} {kpis.enrolledRecords === 1 ? 'ficha' : 'fichas'} (Dúo cuenta 2 cupos)
          </p>
        </div>

        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Recaudado Cursos</span>
            <CreditCard className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            ${kpis.totalPaid.toLocaleString('es-CL')}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {kpis.totalPending > 0 ? (
              <span className="text-amber-700 font-medium">Saldo pendiente: ${kpis.totalPending.toLocaleString('es-CL')}</span>
            ) : (
              'Sin saldos pendientes'
            )}
          </p>
        </div>

        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Clases & Asistencia</span>
            <CheckCircle2 className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-bold text-brand-charcoal mt-1">
            {kpis.classesAttended} <span className="text-sm font-normal text-gray-400">asistidas</span>
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">{kpis.classesScheduled} agendadas en calendario</p>
        </div>

        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Interesados (Leads)</span>
            <Sparkles className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-brand-charcoal mt-1">{kpis.interestedCount}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">{leads.length} registros totales</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-0">
        <button
          type="button"
          onClick={() => setActiveTab('students')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'students'
              ? 'border-brand-charcoal text-brand-charcoal'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          Alumnos Inscritos
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800">
            {enrolledStudents.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('calendar')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'calendar'
              ? 'border-brand-charcoal text-brand-charcoal'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <CalendarDays className="w-4 h-4" />
          Calendario de Sábados (Máx. 4/bloque)
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('leads')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'leads'
              ? 'border-brand-charcoal text-brand-charcoal'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Users className="w-4 h-4" />
          Interesados / Leads
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-gray-100 text-gray-700">
            {leads.length}
          </span>
        </button>
      </div>

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center text-gray-400 gap-2 bg-white border border-gray-200 rounded-lg">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-xs">Cargando datos de cursos...</span>
        </div>
      ) : (
        <>
          {/* ===================== TAB 1: ALUMNOS INSCRITOS ===================== */}
          {activeTab === 'students' && (
            <div className="space-y-4">
              <div className="relative max-w-md">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar alumno, acompañante, teléfono o curso..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-charcoal"
                />
              </div>

              {filteredStudents.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-lg p-12 text-center space-y-3">
                  <GraduationCap className="w-10 h-10 text-gray-300 mx-auto" />
                  <div>
                    <p className="text-sm font-semibold text-gray-800">Aún no hay alumnos inscritos</p>
                    <p className="text-xs text-gray-500 mt-1">
                      Cuando cobres un curso en el POS, paguen por Webpay o inscribas a alguien desde Interesados, aparecerá aquí con su control de pagos y 3 clases.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      onClick={() => openNewModal(true)}
                      className="px-4 py-2 bg-brand-charcoal text-white text-xs font-semibold rounded-md hover:bg-black"
                    >
                      + Inscribir Primer Alumno
                    </button>
                    <button
                      onClick={() => setActiveTab('leads')}
                      className="px-4 py-2 bg-gray-100 text-gray-800 text-xs font-semibold rounded-md hover:bg-gray-200"
                    >
                      Ver Interesados ({interestedLeads.length})
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredStudents.map((student) => {
                    const e = student.enrollment;
                    const balance = Math.max(0, e.total_amount - e.paid_amount);
                    const attendedCount = e.sessions.filter((s) => s.status === 'attended').length;
                    const waLink = formatWaLink(student.phone);

                    return (
                      <div
                        key={student.id}
                        className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 shadow-xs space-y-4"
                      >
                        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-bold text-brand-charcoal">
                                {student.full_name}
                                {e.modalidad === 2 && e.companion_name ? (
                                  <span className="font-normal text-gray-500"> & {e.companion_name}</span>
                                ) : null}
                              </h3>
                              <span
                                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                  e.modalidad === 2
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-zinc-100 text-zinc-700 border-zinc-200'
                                }`}
                              >
                                {e.modalidad === 2 ? 'Dúo · 2 cupos' : 'Individual · 1 cupo'}
                              </span>
                              {e.brings_own_machine && (
                                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                                  Trae máquina propia
                                </span>
                              )}
                            </div>

                            <p className="text-xs font-medium text-gray-700">
                              {student.course_name || 'Iniciación a la Costura'}
                              {e.preferred_block ? (
                                <span className="text-gray-400"> · Bloque preferido: {e.preferred_block}</span>
                              ) : null}
                            </p>

                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500">
                              {student.phone && <span>{student.phone}</span>}
                              {student.email && (
                                <span className="inline-flex items-center gap-1">
                                  <Mail className="w-3 h-3" /> {student.email}
                                </span>
                              )}
                              {e.expires_at && (
                                <span>
                                  Vigencia hasta:{' '}
                                  {new Date(e.expires_at).toLocaleDateString('es-CL', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                  })}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Pago & Acciones */}
                          <div className="flex flex-wrap items-center gap-2">
                            <div
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                                balance === 0
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-amber-50 text-amber-900 border-amber-300'
                              }`}
                            >
                              {balance === 0 ? (
                                <span>Pagado ${e.paid_amount.toLocaleString('es-CL')}</span>
                              ) : (
                                <span>
                                  Abono ${e.paid_amount.toLocaleString('es-CL')} · Saldo ${balance.toLocaleString('es-CL')}
                                </span>
                              )}
                              {e.payment_method ? (
                                <span className="font-normal opacity-75"> · {e.payment_method}</span>
                              ) : null}
                            </div>

                            <button
                              type="button"
                              onClick={() => openEditModal(student)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Editar / Clases
                            </button>

                            {waLink && (
                              <a
                                href={waLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir WhatsApp"
                                className="p-2 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        </div>

                        {/* Control de Clases (1 clic asistencia) */}
                        <div className="pt-3 border-t border-gray-100">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                              Avance de Clases ({attendedCount}/{e.sessions.length} completadas)
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveTab('calendar')}
                              className="text-[11px] font-semibold text-amber-700 hover:underline"
                            >
                              Ver en Calendario →
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {e.sessions.map((ses, idx) => {
                              const meta = SESSION_STATUS_META[ses.status] || SESSION_STATUS_META.pending;
                              return (
                                <div
                                  key={ses.number}
                                  className={`rounded-lg border p-2.5 flex items-center justify-between gap-2 ${meta.style}`}
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold">
                                      Clase {ses.number} · <span className="font-medium">{meta.label}</span>
                                    </p>
                                    <p className="text-[11px] opacity-80 truncate">
                                      {ses.date && ses.block
                                        ? `${formatShortSaturday(ses.date)} · ${ses.block}`
                                        : 'Sin fecha asignada'}
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      disabled={savingId === student.id}
                                      onClick={() => handleQuickToggleSessionAttendance(student, idx)}
                                      title={ses.status === 'attended' ? 'Desmarcar asistencia' : 'Marcar como asistió'}
                                      className={`p-1.5 rounded-md border transition-colors ${
                                        ses.status === 'attended'
                                          ? 'bg-emerald-600 text-white border-emerald-700'
                                          : 'bg-white/80 text-gray-600 border-gray-300 hover:bg-emerald-50 hover:text-emerald-700'
                                      }`}
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {e.teacher_notes && (
                            <p className="text-xs text-gray-600 bg-amber-50/50 border border-amber-100 rounded-md px-3 py-2 mt-3">
                              <span className="font-semibold text-amber-900">Nota profesora:</span> {e.teacher_notes}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ===================== TAB 2: CALENDARIO DE SÁBADOS ===================== */}
          {activeTab === 'calendar' && (
            <div className="space-y-5">
              {/* Selector horizontal de sábados */}
              <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-brand-charcoal">Organización de Sábados</h2>
                    <p className="text-xs text-gray-500">
                      Selecciona un sábado para revisar los 5 bloques de 2 horas (máximo {MAX_SEATS_PER_BLOCK} alumnos por bloque).
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] font-semibold text-gray-500">Otra fecha:</label>
                    <input
                      type="date"
                      value={selectedSaturday}
                      onChange={(e) => setSelectedSaturday(e.target.value)}
                      className="text-xs border border-gray-200 rounded-md px-2.5 py-1.5 bg-gray-50"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {upcomingSaturdays.map((sat) => {
                    const count = getTotalSeatsForSaturday(sat);
                    const isSelected = sat === selectedSaturday;
                    return (
                      <button
                        key={sat}
                        type="button"
                        onClick={() => {
                          setSelectedSaturday(sat);
                          setAssigningBlock(null);
                        }}
                        className={`px-3 py-2 rounded-lg border text-left shrink-0 transition-all ${
                          isSelected
                            ? 'bg-brand-charcoal text-white border-brand-charcoal shadow-xs'
                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        <p className="text-xs font-bold capitalize">{formatShortSaturday(sat)}</p>
                        <p className={`text-[10px] mt-0.5 ${isSelected ? 'text-amber-300' : 'text-gray-500'}`}>
                          {count} {count === 1 ? 'cupo' : 'cupos'} / {MAX_SEATS_PER_BLOCK * SATURDAY_BLOCKS.length}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5 Bloques de 2 horas */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {SATURDAY_BLOCKS.map((block) => {
                  const items = saturdayBookings[selectedSaturday]?.[block] || [];
                  const usedSeats = getSeatsForBlock(selectedSaturday, block);
                  const remainingSeats = Math.max(0, MAX_SEATS_PER_BLOCK - usedSeats);
                  const pct = Math.min(100, Math.round((usedSeats / MAX_SEATS_PER_BLOCK) * 100));
                  const barColor =
                    usedSeats >= MAX_SEATS_PER_BLOCK
                      ? 'bg-rose-500'
                      : usedSeats === MAX_SEATS_PER_BLOCK - 1
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';

                  const assignableStudents = enrolledStudents.filter((st) => {
                    const seatsNeeded = st.enrollment.modalidad === 2 ? 2 : 1;
                    const hasUnscheduled = st.enrollment.sessions.some(
                      (s) => s.status === 'pending' || s.status === 'rescheduled'
                    );
                    const alreadyInThisBlock = items.some((it) => it.student.id === st.id);
                    return hasUnscheduled && !alreadyInThisBlock && seatsNeeded <= remainingSeats;
                  });

                  return (
                    <div
                      key={block}
                      className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col justify-between gap-4 shadow-xs"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-amber-700" />
                            <h3 className="text-sm font-bold text-brand-charcoal">{block} hrs</h3>
                          </div>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              remainingSeats === 0
                                ? 'bg-rose-100 text-rose-800'
                                : remainingSeats === 1
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-50 text-emerald-800'
                            }`}
                          >
                            {usedSeats} / {MAX_SEATS_PER_BLOCK} cupos
                          </span>
                        </div>

                        <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div className={`h-full ${barColor} transition-all`} style={{ width: `${pct}%` }} />
                        </div>

                        {items.length === 0 ? (
                          <p className="text-xs text-gray-400 italic py-4 text-center">
                            Sin alumnos agendados en este bloque
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {items.map(({ student, sessionIndex, session }) => (
                              <div
                                key={`${student.id}-${sessionIndex}`}
                                className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                                  session.status === 'attended'
                                    ? 'bg-emerald-50/70 border-emerald-200'
                                    : 'bg-gray-50 border-gray-200'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-gray-900 truncate">
                                    {student.full_name}
                                    {student.enrollment.modalidad === 2
                                      ? ` (+1${student.enrollment.companion_name ? `: ${student.enrollment.companion_name}` : ''})`
                                      : ''}
                                  </p>
                                  <p className="text-[10px] text-gray-500">
                                    Clase {session.number}/{student.enrollment.sessions.length}
                                    {student.enrollment.brings_own_machine ? ' · Trae máquina' : ''}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={savingId === student.id}
                                    onClick={() => handleQuickToggleSessionAttendance(student, sessionIndex)}
                                    title="Marcar asistencia"
                                    className={`p-1.5 rounded border text-xs ${
                                      session.status === 'attended'
                                        ? 'bg-emerald-600 text-white border-emerald-700'
                                        : 'bg-white text-gray-500 border-gray-300 hover:text-emerald-700'
                                    }`}
                                  >
                                    <Check className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingId === student.id}
                                    onClick={() => handleUnscheduleSession(student, sessionIndex)}
                                    title="Quitar de este bloque"
                                    className="p-1.5 rounded border border-gray-200 bg-white text-gray-400 hover:text-rose-600"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Agendar alumno en este bloque */}
                      {remainingSeats > 0 ? (
                        assigningBlock === block ? (
                          <div className="pt-2 border-t border-gray-100 space-y-2">
                            {assignableStudents.length === 0 ? (
                              <p className="text-[11px] text-amber-700 flex items-center gap-1">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                No hay alumnos inscritos con clases pendientes que quepan en {remainingSeats} cupo(s).
                              </p>
                            ) : (
                              <>
                                <select
                                  value={selectedStudentToAssign}
                                  onChange={(e) => setSelectedStudentToAssign(e.target.value)}
                                  className="w-full text-xs border border-gray-200 rounded-md px-2.5 py-2 bg-white"
                                >
                                  <option value="">Elegir alumno inscrito...</option>
                                  {assignableStudents.map((st) => (
                                    <option key={st.id} value={st.id}>
                                      {st.full_name} ({st.enrollment.modalidad === 2 ? 'Dúo · 2 cupos' : '1 cupo'})
                                    </option>
                                  ))}
                                </select>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setAssigningBlock(null)}
                                    className="flex-1 py-1.5 text-xs border border-gray-200 rounded-md text-gray-600 hover:bg-gray-50"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!selectedStudentToAssign || savingId !== null}
                                    onClick={() => handleAssignStudentToBlock(block)}
                                    className="flex-1 py-1.5 text-xs bg-brand-charcoal text-white rounded-md font-semibold disabled:opacity-50"
                                  >
                                    Agendar
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setAssigningBlock(block);
                              setSelectedStudentToAssign('');
                            }}
                            className="w-full py-2 border border-dashed border-gray-300 hover:border-brand-charcoal rounded-lg text-xs font-semibold text-gray-600 hover:text-brand-charcoal transition-colors"
                          >
                            + Agendar alumno ({remainingSeats} {remainingSeats === 1 ? 'cupo libre' : 'cupos libres'})
                          </button>
                        )
                      ) : (
                        <div className="text-center py-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 rounded-lg border border-rose-200">
                          Bloque completo (4/4)
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===================== TAB 3: INTERESADOS / LEADS ===================== */}
          {activeTab === 'leads' && (
            <div className="space-y-4">
              {/* Temas más solicitados */}
              {topTopics.length > 0 && (
                <div className="bg-white border border-gray-200 rounded-lg p-4">
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                      Temas más solicitados
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {topTopics.map(([topic, count]) => (
                      <button
                        key={topic}
                        onClick={() => setSearch(topic)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-gray-50 hover:bg-gray-100 border border-gray-200 text-brand-charcoal transition-colors"
                      >
                        <span className="font-medium">{topic}</span>
                        <span className="text-[10px] font-bold bg-brand-charcoal text-white px-1.5 py-0.5 rounded-full">
                          {count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Filtros */}
              <div className="bg-white border border-gray-200 rounded-lg p-3.5 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar por nombre, teléfono, tema, modalidad..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-gray-200 rounded-md focus:outline-none focus:border-brand-charcoal"
                  />
                </div>
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  className="text-xs border border-gray-200 rounded-md px-3 py-2 bg-white text-gray-700"
                >
                  <option value="all">Todos los orígenes</option>
                  <option value="whatsapp_meta_ad">Meta Ads → Bot WA</option>
                  <option value="whatsapp_bot">Bot WhatsApp</option>
                  <option value="pos_presencial">POS Presencial</option>
                  <option value="cursos_page">Web /cursos</option>
                  <option value="admin_manual">Registro Manual</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-xs border border-gray-200 rounded-md px-3 py-2 bg-white text-gray-700"
                >
                  <option value="all">Todos los estados</option>
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tabla Leads */}
              <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                        <th className="py-3 px-4">Cliente</th>
                        <th className="py-3 px-4">Curso / Interés</th>
                        <th className="py-3 px-4">Detalle</th>
                        <th className="py-3 px-4">Origen</th>
                        <th className="py-3 px-4">Fecha</th>
                        <th className="py-3 px-4">Estado</th>
                        <th className="py-3 px-4 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-xs">
                      {filteredLeads.map((lead) => {
                        const waLink = formatWaLink(lead.phone);
                        const enrolled = isEnrolledStatus(lead.status);
                        return (
                          <tr key={lead.id} className="hover:bg-gray-50/70 transition-colors">
                            <td className="py-3.5 px-4 align-top">
                              <div className="font-semibold text-brand-charcoal">{lead.full_name}</div>
                              <div className="text-[11px] text-gray-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                                {lead.phone && <span>{lead.phone}</span>}
                                {lead.email && (
                                  <span className="inline-flex items-center gap-1">
                                    <Mail className="w-3 h-3" /> {lead.email}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 align-top">
                              <div className="font-medium text-brand-charcoal">{lead.course_name || 'Sin especificar'}</div>
                            </td>
                            <td className="py-3.5 px-4 align-top max-w-xs">
                              <p className="text-[11px] text-gray-600 leading-relaxed whitespace-pre-line">
                                {lead.message || '—'}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 align-top">
                              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-medium bg-gray-100 text-gray-700 border border-gray-200">
                                {formatSourceLabel(lead.source)}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 align-top text-[11px] text-gray-500 whitespace-nowrap">
                              {new Date(lead.updated_at || lead.created_at).toLocaleDateString('es-CL', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </td>
                            <td className="py-3.5 px-4 align-top">
                              <select
                                value={lead.status || 'new'}
                                disabled={savingId === lead.id}
                                onChange={(e) => handleStatusChange(lead.id, e.target.value)}
                                className="text-[11px] font-medium border border-gray-200 rounded px-2 py-1 bg-white"
                              >
                                {STATUS_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {!enrolled && (
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(lead, true)}
                                    className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                                  >
                                    Inscribir
                                  </button>
                                )}
                                {waLink && (
                                  <a
                                    href={waLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Escribir por WhatsApp"
                                    className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50 transition-colors"
                                  >
                                    <MessageCircle className="w-4 h-4" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDelete(lead)}
                                  disabled={savingId === lead.id}
                                  title="Eliminar registro"
                                  className="p-1.5 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ===================== MODAL: NUEVO ALUMNO / INTERESADA ===================== */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-brand-charcoal">
                {newEnrollMode ? 'Inscribir Nuevo Alumno' : 'Registrar Nueva Interesada'}
              </h2>
              <button onClick={() => setIsNewModalOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Nombre completo *</label>
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ej. María José Pérez"
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">WhatsApp / Teléfono *</label>
                  <input
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+56 9 ..."
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Correo electrónico</label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="correo@ejemplo.cl"
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Curso *</label>
                  <select
                    value={formCourse}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormCourse(val);
                      if (val === 'Asesoría Personalizada') {
                        setFormModalidad(1);
                        setFormTotal('70000');
                        if (newEnrollMode) setFormPaid('70000');
                      }
                    }}
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2 bg-white"
                  >
                    <option value="Iniciación a la Costura">Iniciación a la Costura</option>
                    <option value="Asesoría Personalizada">Asesoría Personalizada (1h)</option>
                    <option value="Costura & Confección">Costura & Confección</option>
                    <option value="Patronaje & Diseño">Patronaje & Diseño</option>
                  </select>
                </div>
              </div>

              {newEnrollMode && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">Modalidad</label>
                      <select
                        value={formModalidad}
                        onChange={(e) => {
                          const m = Number(e.target.value) === 2 ? 2 : 1;
                          setFormModalidad(m);
                          const price = m === 2 ? '110000' : '70000';
                          setFormTotal(price);
                          setFormPaid(price);
                        }}
                        className="w-full text-xs border border-gray-200 rounded-md px-3 py-2 bg-white"
                      >
                        <option value={1}>Individual · 1 cupo ($70.000)</option>
                        <option value={2}>Dúo / Pack 2 · 2 cupos ($110.000)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">Bloque preferido</label>
                      <select
                        value={formPreferredBlock}
                        onChange={(e) => setFormPreferredBlock(e.target.value)}
                        className="w-full text-xs border border-gray-200 rounded-md px-3 py-2 bg-white"
                      >
                        <option value="">Por definir</option>
                        {SATURDAY_BLOCKS.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {formModalidad === 2 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">Nombre 2ª alumna (Dúo)</label>
                      <input
                        value={formCompanion}
                        onChange={(e) => setFormCompanion(e.target.value)}
                        placeholder="Ej. Sofía (hija / amiga)"
                        className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">Valor total ($)</label>
                      <input
                        type="number"
                        value={formTotal}
                        onChange={(e) => setFormTotal(e.target.value)}
                        className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">Pagado ($)</label>
                      <input
                        type="number"
                        value={formPaid}
                        onChange={(e) => setFormPaid(e.target.value)}
                        className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">Medio de pago</label>
                      <select
                        value={formPayMethod}
                        onChange={(e) => setFormPayMethod(e.target.value)}
                        className="w-full text-xs border border-gray-200 rounded-md px-2.5 py-2 bg-white"
                      >
                        <option value="POS Tarjeta">POS Tarjeta</option>
                        <option value="Efectivo">Efectivo</option>
                        <option value="Transferencia">Transferencia</option>
                        <option value="Webpay">Webpay</option>
                      </select>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-gray-700 pt-1">
                    <input
                      type="checkbox"
                      checked={formOwnMachine}
                      onChange={(e) => setFormOwnMachine(e.target.checked)}
                    />
                    Trae su propia máquina de coser
                  </label>
                </>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Notas / observaciones</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Ej. Quiere partir el 9 de enero, proyecto inicial..."
                  className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="px-4 py-2 text-xs text-gray-600 hover:bg-gray-100 rounded-md"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold bg-brand-charcoal text-white rounded-md hover:bg-black disabled:opacity-50"
                >
                  {isSubmitting ? 'Guardando...' : newEnrollMode ? 'Guardar Inscripción' : 'Guardar Interesada'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: EDITAR FICHA ALUMNO (PAGOS + CLASES) ===================== */}
      {editingStudent && editDraft && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-brand-charcoal">Ficha de Alumno · Clases y Pagos</h2>
                <p className="text-xs text-gray-500">Actualiza pagos, modalidad, asistencia y fechas de cada clase.</p>
              </div>
              <button
                onClick={() => {
                  setEditingStudent(null);
                  setEditDraft(null);
                }}
                className="text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditModal} className="space-y-4">
              {/* Datos personales */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Nombre</label>
                  <input
                    required
                    value={editDraft.full_name}
                    onChange={(e) => setEditDraft({ ...editDraft, full_name: e.target.value })}
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Teléfono</label>
                  <input
                    value={editDraft.phone}
                    onChange={(e) => setEditDraft({ ...editDraft, phone: e.target.value })}
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Correo</label>
                  <input
                    type="email"
                    value={editDraft.email}
                    onChange={(e) => setEditDraft({ ...editDraft, email: e.target.value })}
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                  />
                </div>
              </div>

              {/* Curso & Modalidad */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Curso</label>
                  <input
                    value={editDraft.course_name}
                    onChange={(e) => setEditDraft({ ...editDraft, course_name: e.target.value })}
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Modalidad (cupos)</label>
                  <select
                    value={editDraft.enrollment.modalidad}
                    onChange={(e) => {
                      const m = Number(e.target.value) === 2 ? 2 : 1;
                      setEditDraft({
                        ...editDraft,
                        enrollment: {
                          ...editDraft.enrollment,
                          modalidad: m,
                          total_amount: m === 2 ? 110000 : 70000,
                        },
                      });
                    }}
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2 bg-white"
                  >
                    <option value={1}>Individual · 1 cupo ($70.000)</option>
                    <option value={2}>Dúo / Pack 2 · 2 cupos ($110.000)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Estado</label>
                  <select
                    value={editDraft.status}
                    onChange={(e) => setEditDraft({ ...editDraft, status: e.target.value })}
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2 bg-white"
                  >
                    <option value="enrolled">Inscrita</option>
                    <option value="pagado">Pagado</option>
                    <option value="interested">Interesada (sin inscribir)</option>
                  </select>
                </div>
              </div>

              {editDraft.enrollment.modalidad === 2 && (
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Nombre 2ª alumna (Dúo)</label>
                  <input
                    value={editDraft.enrollment.companion_name || ''}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        enrollment: { ...editDraft.enrollment, companion_name: e.target.value },
                      })
                    }
                    placeholder="Nombre de hija / amiga"
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                  />
                </div>
              )}

              {/* Pago */}
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Total Curso ($)</label>
                  <input
                    type="number"
                    value={editDraft.enrollment.total_amount}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        enrollment: { ...editDraft.enrollment, total_amount: Number(e.target.value) || 0 },
                      })
                    }
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Monto Pagado ($)</label>
                  <input
                    type="number"
                    value={editDraft.enrollment.paid_amount}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        enrollment: { ...editDraft.enrollment, paid_amount: Number(e.target.value) || 0 },
                      })
                    }
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Medio de Pago</label>
                  <select
                    value={editDraft.enrollment.payment_method || 'POS Presencial'}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        enrollment: { ...editDraft.enrollment, payment_method: e.target.value },
                      })
                    }
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2 bg-white"
                  >
                    <option value="POS Presencial">POS Presencial</option>
                    <option value="POS Tarjeta">POS Tarjeta</option>
                    <option value="Efectivo">Efectivo</option>
                    <option value="Transferencia">Transferencia</option>
                    <option value="Webpay">Webpay</option>
                  </select>
                </div>
              </div>

              {/* Programación y Asistencia de las 3 Clases */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-gray-700">
                  Programación y Asistencia de Clases
                </p>
                {editDraft.enrollment.sessions.map((ses, idx) => (
                  <div
                    key={ses.number}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-gray-50 border border-gray-200 rounded-lg p-2.5"
                  >
                    <span className="sm:col-span-2 text-xs font-bold text-gray-800">Clase {ses.number}</span>
                    <div className="sm:col-span-4">
                      <input
                        type="date"
                        value={ses.date}
                        onChange={(e) => {
                          const next = editDraft.enrollment.sessions.map((s, i) =>
                            i === idx
                              ? {
                                  ...s,
                                  date: e.target.value,
                                  status: e.target.value && s.block && s.status === 'pending' ? 'scheduled' : s.status,
                                }
                              : s
                          );
                          setEditDraft({ ...editDraft, enrollment: { ...editDraft.enrollment, sessions: next } });
                        }}
                        className="w-full text-xs border border-gray-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <select
                        value={ses.block}
                        onChange={(e) => {
                          const next = editDraft.enrollment.sessions.map((s, i) =>
                            i === idx
                              ? {
                                  ...s,
                                  block: e.target.value,
                                  status: s.date && e.target.value && s.status === 'pending' ? 'scheduled' : s.status,
                                }
                              : s
                          );
                          setEditDraft({ ...editDraft, enrollment: { ...editDraft.enrollment, sessions: next } });
                        }}
                        className="w-full text-xs border border-gray-200 rounded px-2 py-1.5 bg-white"
                      >
                        <option value="">Bloque...</option>
                        {SATURDAY_BLOCKS.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <select
                        value={ses.status}
                        onChange={(e) => {
                          const next = editDraft.enrollment.sessions.map((s, i) =>
                            i === idx ? { ...s, status: e.target.value as ClassSessionStatus } : s
                          );
                          setEditDraft({ ...editDraft, enrollment: { ...editDraft.enrollment, sessions: next } });
                        }}
                        className="w-full text-xs border border-gray-200 rounded px-2 py-1.5 bg-white font-medium"
                      >
                        <option value="pending">Sin agendar</option>
                        <option value="scheduled">Agendada</option>
                        <option value="attended">Asistió ✓</option>
                        <option value="rescheduled">Reprogramada</option>
                        <option value="missed">Ausente</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs text-gray-700">
                  <input
                    type="checkbox"
                    checked={Boolean(editDraft.enrollment.brings_own_machine)}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        enrollment: { ...editDraft.enrollment, brings_own_machine: e.target.checked },
                      })
                    }
                  />
                  Trae su propia máquina de coser
                </label>

                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Notas de la profesora</label>
                  <textarea
                    rows={2}
                    value={editDraft.enrollment.teacher_notes || ''}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        enrollment: { ...editDraft.enrollment, teacher_notes: e.target.value },
                      })
                    }
                    placeholder="Proyecto que está haciendo, nivel, observaciones..."
                    className="w-full text-xs border border-gray-200 rounded-md px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    setEditingStudent(null);
                    setEditDraft(null);
                  }}
                  className="px-4 py-2 text-xs text-gray-600 hover:bg-gray-100 rounded-md"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 text-xs font-semibold bg-brand-charcoal text-white rounded-md hover:bg-black disabled:opacity-50"
                >
                  {isSavingEdit ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
