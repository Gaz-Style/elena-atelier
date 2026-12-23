'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  GraduationCap,
  Search,
  Plus,
  Trash2,
  MessageCircle,
  Mail,
  Loader2,
  X,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  getCourseLeadsAction,
  updateCourseLeadStatusAction,
  createManualCourseLeadAction,
  deleteCourseLeadAction,
  type CourseLeadRecord,
} from './actions';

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
  { value: 'pagado', label: 'Pagado (Webpay)', badge: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  { value: 'enrolled', label: 'Inscrita', badge: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  { value: 'lost', label: 'Descartada / Perdida', badge: 'bg-red-50 text-red-700 border-red-200' },
  { value: 'archived', label: 'Archivado', badge: 'bg-gray-100 text-gray-600 border-gray-200' },
];

function formatSourceLabel(source: string | null) {
  if (source === 'whatsapp_meta_ad') return 'Meta Ads → Bot WA';
  if (source === 'whatsapp_bot') return 'Bot WhatsApp';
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

export default function AdminCursosLeadsPage() {
  const [leads, setLeads] = useState<CourseLeadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [savingId, setSavingId] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formTopic, setFormTopic] = useState('');
  const [formLevel, setFormLevel] = useState('ninguno');
  const [formMessage, setFormMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function loadLeads() {
    setLoading(true);
    const res = await getCourseLeadsAction();
    setLeads(res.leads || []);
    setLoading(false);
  }

  useEffect(() => {
    loadLeads();
  }, []);

  const topTopics = useMemo(() => {
    const map = new Map<string, number>();
    leads.forEach((l) => {
      const topic = (l.course_name || 'Sin especificar').trim();
      map.set(topic, (map.get(topic) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [leads]);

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

  async function handleCreateManual(e: React.FormEvent) {
    e.preventDefault();
    if (!formName.trim() || !formPhone.trim() || !formTopic.trim()) return;
    setIsSubmitting(true);
    const res = await createManualCourseLeadAction({
      full_name: formName,
      phone: formPhone,
      email: formEmail,
      course_name: formTopic,
      current_level: formLevel,
      message: formMessage,
    });
    setIsSubmitting(false);
    if (res.success) {
      setIsModalOpen(false);
      setFormName('');
      setFormPhone('');
      setFormEmail('');
      setFormTopic('');
      setFormLevel('ninguno');
      setFormMessage('');
      loadLeads();
    }
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-brand-charcoal">
            <GraduationCap className="w-6 h-6" />
            <h1 className="text-2xl font-serif font-semibold">Base de Interesados en Cursos</h1>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Registro de clientas que buscan talleres, qué desean aprender, modalidad (presencial/online) y horarios.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-brand-charcoal text-white text-sm font-medium rounded-lg hover:bg-black transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
          Agregar Interesada
        </button>
      </div>

      {/* Métricas de Demanda */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Total Interesadas</span>
            <Users className="w-4 h-4 text-gray-400" />
          </div>
          <p className="text-3xl font-bold text-brand-charcoal mt-2 tabular-nums">{leads.length}</p>
          <p className="text-xs text-gray-500 mt-1">
            {leads.filter((l) => l.source === 'whatsapp_bot' || l.source === 'whatsapp_meta_ad').length} capturadas por Bot WhatsApp ·{' '}
            {leads.filter((l) => l.source === 'cursos_page').length} desde Web ·{' '}
            {leads.filter((l) => l.status === 'pagado' || l.status === 'enrolled').length} inscritas
          </p>
        </div>

        <div className="bg-white border border-gray-200 rounded-lg p-4 md:col-span-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            Temas más solicitados
          </div>
          {topTopics.length === 0 ? (
            <p className="text-sm text-gray-400">Sin datos todavía.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {topTopics.map(([topic, count]) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setSearch(topic)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gray-50 hover:bg-gray-100 border border-gray-200 text-xs font-medium text-gray-800 transition-colors"
                >
                  <span>{topic}</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-brand-charcoal text-white text-[10px] font-bold tabular-nums">
                    {count}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, teléfono, tema, modalidad..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-brand-charcoal"
          />
        </div>
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
        >
          <option value="all">Todos los orígenes</option>
          <option value="whatsapp_meta_ad">Meta Ads → Bot WA</option>
          <option value="whatsapp_bot">Bot WhatsApp</option>
          <option value="cursos_page">Web /cursos</option>
          <option value="admin_manual">Registro Manual</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
        >
          <option value="all">Todos los estados</option>
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Tabla */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center text-gray-400 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Cargando base de interesadas...
          </div>
        ) : filteredLeads.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-500">
            No hay registros que coincidan con los filtros seleccionados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-[11px] uppercase tracking-wider text-gray-500">
                  <th className="py-3 px-4">Cliente</th>
                  <th className="py-3 px-4">Qué desea aprender</th>
                  <th className="py-3 px-4">Modalidad / Detalle</th>
                  <th className="py-3 px-4">Origen</th>
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {filteredLeads.map((lead) => {
                  const waUrl = formatWaLink(lead.phone);
                  const dateLabel = new Date(lead.updated_at || lead.created_at).toLocaleDateString('es-CL', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  });

                  return (
                    <tr key={lead.id} className="hover:bg-gray-50/70">
                      <td className="py-3 px-4 align-top">
                        <p className="font-semibold text-brand-charcoal">{lead.full_name}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-gray-500">
                          {lead.phone && <span>{lead.phone}</span>}
                          {lead.email && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="w-3 h-3" />
                              {lead.email}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <p className="font-medium text-gray-900">{lead.course_name || 'Sin especificar'}</p>
                        {lead.current_level && (
                          <span className="text-xs text-gray-500">Nivel: {lead.current_level}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top max-w-xs">
                        <p className="text-xs text-gray-700 whitespace-pre-line">
                          {lead.message?.trim() || <span className="text-gray-400 italic">Sin detalle adicional</span>}
                        </p>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <span className="inline-block text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-700 font-medium">
                          {formatSourceLabel(lead.source)}
                        </span>
                      </td>
                      <td className="py-3 px-4 align-top text-xs text-gray-500 whitespace-nowrap">{dateLabel}</td>
                      <td className="py-3 px-4 align-top">
                        <select
                          value={lead.status || 'new'}
                          disabled={savingId === lead.id}
                          onChange={(e) => handleStatusChange(lead.id, e.target.value)}
                          className="text-xs border border-gray-200 rounded-md px-2 py-1 bg-white font-medium"
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50"
                              title="Escribir por WhatsApp"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={savingId === lead.id}
                            onClick={() => handleDelete(lead)}
                            className="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50"
                            title="Eliminar"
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
        )}
      </div>

      {/* Modal Agregar Manual */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-serif font-semibold text-brand-charcoal">Agregar Interesada en Cursos</h2>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateManual} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Nombre completo *</label>
                <input
                  required
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Teléfono / WhatsApp *</label>
                  <input
                    required
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+569..."
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Correo (opcional)</label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Qué quiere aprender *</label>
                  <input
                    required
                    type="text"
                    value={formTopic}
                    onChange={(e) => setFormTopic(e.target.value)}
                    placeholder="Ej: Uso de máquina, Moldería..."
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Nivel</label>
                  <select
                    value={formLevel}
                    onChange={(e) => setFormLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                  >
                    <option value="ninguno">Desde cero</option>
                    <option value="basico">Básico</option>
                    <option value="intermedio">Intermedio</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Modalidad, horario y notas</label>
                <textarea
                  rows={3}
                  value={formMessage}
                  onChange={(e) => setFormMessage(e.target.value)}
                  placeholder="Ej: Presencial práctico en Vitacura, sábados AM..."
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-sm font-medium bg-brand-charcoal text-white rounded-lg hover:bg-black disabled:opacity-50"
                >
                  {isSubmitting ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
