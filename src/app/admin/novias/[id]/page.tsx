'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft, Mail, MessageCircle, Heart, Crown, GraduationCap, Calendar, DollarSign, CheckCircle2,
    Clock, AlertCircle, FileText, Ruler, Camera, StickyNote, Loader2, Printer,
    ChevronDown, ChevronUp, X, Save, Trash2
} from 'lucide-react';
import { getBridalProjectById, registerPayment, registerBridalInstallment, completeMilestone, acceptContract, saveMeasurements, updateBridalProject, cancelProject, sendBridalWelcomeEmailAction, sendBridalInductionEmailAction, deleteBridalProjectAction, updateMilestoneDateAction, updatePaymentPlanAction, updateTimelineAction } from '../actions';
import ContractTemplate from '../ContractTemplate';

const formatCurrency = (val: number) =>
    new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(val);

const formatDate = (dateStr: string) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatDateLong = (dateStr: string) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

const formatMilestoneDate = (dateStr: string) => {
    if (!dateStr) return '—';
    const dateObj = new Date(dateStr);
    const datePart = dateObj.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const timePart = dateObj.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${datePart} a las ${timePart} hs`;
};

const projectTypeConfig: Record<string, { label: string; icon: any; color: string; gradient: string }> = {
    novia: { label: 'Novia', icon: Heart, color: 'text-rose-600', gradient: 'from-rose-500 to-pink-500' },
    madrina: { label: 'Madrina', icon: Crown, color: 'text-violet-600', gradient: 'from-violet-500 to-purple-500' },
    graduacion: { label: 'Graduación', icon: GraduationCap, color: 'text-sky-600', gradient: 'from-sky-500 to-blue-500' },
};

const serviceTypeLabel: Record<string, string> = {
    modificacion_tienda: 'Modificación de vestido de tienda',
    vestido_propio: 'Ajuste de vestido propio',
    bespoke: 'Confección a medida (Bespoke)',
};

const statusConfig: Record<string, { label: string; color: string; bg: string }> = {
    consulta: { label: 'Consulta', color: 'text-gray-700', bg: 'bg-gray-100' },
    contrato_pendiente: { label: 'Contrato Pendiente', color: 'text-amber-700', bg: 'bg-amber-50 border border-amber-200' },
    en_proceso: { label: 'En Proceso', color: 'text-blue-700', bg: 'bg-blue-50 border border-blue-200' },
    prueba_1: { label: 'Prueba 1', color: 'text-indigo-700', bg: 'bg-indigo-50' },
    prueba_2: { label: 'Prueba 2', color: 'text-indigo-700', bg: 'bg-indigo-50' },
    prueba_final: { label: 'Prueba Final', color: 'text-purple-700', bg: 'bg-purple-50' },
    entregado: { label: 'Entregado ✓', color: 'text-emerald-700', bg: 'bg-emerald-50 border border-emerald-200' },
    cancelado: { label: 'Cancelado', color: 'text-red-700', bg: 'bg-red-50' },
};

export default function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const router = useRouter();
    const [project, setProject] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<'timeline' | 'payments' | 'measurements' | 'contract' | 'notes'>('timeline');
    const [showMeasurementForm, setShowMeasurementForm] = useState(false);
    const [showContractPrint, setShowContractPrint] = useState(false);
    const [saving, setSaving] = useState(false);
    const [projectId, setProjectId] = useState('');
    const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
    const [editingDate, setEditingDate] = useState<string>('');
    const [editingTime, setEditingTime] = useState<string>('12:00');
    const [notifyClientOnEdit, setNotifyClientOnEdit] = useState<boolean>(false);
    
    // Timeline editing
    const [isEditingTimeline, setIsEditingTimeline] = useState(false);
    const [editingTimeline, setEditingTimeline] = useState<any[]>([]);

    // Payment Plan editing
    const [isEditingPaymentPlan, setIsEditingPaymentPlan] = useState(false);
    const [editingPaymentPlan, setEditingPaymentPlan] = useState<any[]>([]);
    const contractRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        params.then(p => {
            setProjectId(p.id);
            loadProject(p.id);
        });
    }, [params]);

    async function loadProject(id: string) {
        setLoading(true);
        const project = await getBridalProjectById(id);
        if (!project) {
            setLoading(false);
            return;
        }

        const logicalOrder = ['toma_medidas', 'prueba_estructura', 'prueba_ajustes', 'prueba_final', 'entrega'];
        if (project.milestones) {
            project.milestones.sort((a: any, b: any) => {
                const dateA = a.scheduled_date ? new Date(a.scheduled_date).getTime() : Infinity;
                const dateB = b.scheduled_date ? new Date(b.scheduled_date).getTime() : Infinity;
                
                if (dateA !== dateB && dateA !== Infinity && dateB !== Infinity) {
                    return dateA - dateB;
                }
                
                let indexA = logicalOrder.indexOf(a.milestone_type);
                let indexB = logicalOrder.indexOf(b.milestone_type);
                if (indexA === -1) indexA = 99;
                if (indexB === -1) indexB = 99;
                return indexA - indexB;
            });
        }

        setProject(project);
        setLoading(false);
    }

    async function handleRegisterPayment(paymentNum: 1 | 2 | 3) {
        const method = prompt(`¿Confirmar registro de Cuota ${paymentNum}? Ingrese el método de pago (ej: Transferencia, Efectivo, Tarjeta):`, "Transferencia");
        if (method === null) return;
        setSaving(true);
        await registerPayment(projectId, paymentNum, method);
        await loadProject(projectId);
        setSaving(false);
    }

    async function handleRegisterCustomInstallment(index: number) {
        const method = prompt(`¿Confirmar registro de Cuota ${index + 1}? Ingrese el método de pago (ej: Transferencia, Efectivo, Tarjeta):`, "Transferencia");
        if (method === null) return;
        setSaving(true);
        const res = await registerBridalInstallment(projectId, index, method);
        if (res.success) {
            await loadProject(projectId);
        } else {
            alert(res.error || 'Error al registrar el pago');
        }
        setSaving(false);
    }

    async function handleUpdateMilestoneDate(milestoneId: string) {
        if (!editingDate) return;
        setSaving(true);
        const res = await updateMilestoneDateAction(milestoneId, projectId, editingDate, editingTime, notifyClientOnEdit);
        if (!res.success) {
            alert('Error al actualizar fecha: ' + res.error);
        } else {
            setEditingMilestoneId(null);
            setNotifyClientOnEdit(false);
            await loadProject(projectId);
        }
        setSaving(false);
    }

    async function handleCompleteMilestone(milestoneId: string) {
        if (!confirm('¿Marcar este hito como completado?')) return;
        setSaving(true);
        await completeMilestone(milestoneId, projectId);
        await loadProject(projectId);
        setSaving(false);
    }

    async function handleAcceptContract() {
        if (!confirm('¿Marcar el contrato como aceptado por la clienta?')) return;
        setSaving(true);
        await acceptContract(projectId);
        await loadProject(projectId);
        setSaving(false);
    }

    async function handleSaveMeasurements(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setSaving(true);
        const formData = new FormData(e.currentTarget);
        formData.set('project_id', projectId);
        await saveMeasurements(formData);
        setShowMeasurementForm(false);
        await loadProject(projectId);
        setSaving(false);
    }

    async function handleSavePaymentPlan() {
        setSaving(true);
        const totalEditing = editingPaymentPlan.reduce((acc, curr) => acc + (Number(curr.monto || curr.amount) || 0), 0);
        if (totalEditing !== project.total_amount) {
            if (!confirm(`La suma de las cuotas (${formatCurrency(totalEditing)}) no coincide con el total del vestido (${formatCurrency(project.total_amount)}). ¿Guardar de todos modos?`)) {
                setSaving(false);
                return;
            }
        }
        
        const res = await updatePaymentPlanAction(projectId, JSON.stringify({ cuotas: editingPaymentPlan }));
        if (res.success) {
            setIsEditingPaymentPlan(false);
            await loadProject(projectId);
        } else {
            alert('Error al actualizar plan: ' + res.error);
        }
        setSaving(false);
    }

    async function handleSaveTimeline() {
        setSaving(true);
        const res = await updateTimelineAction(projectId, editingTimeline);
        if (res.success) {
            setIsEditingTimeline(false);
            await loadProject(projectId);
        } else {
            alert('Error al actualizar cronograma: ' + res.error);
        }
        setSaving(false);
    }

    async function handleSaveNotes() {
        setSaving(true);
        const formData = new FormData();
        formData.set('internal_notes', project.internal_notes || '');
        formData.set('materials_notes', project.materials_notes || '');
        await updateBridalProject(projectId, formData);
        await loadProject(projectId);
        setSaving(false);
    }

    async function handleCancel() {
        if (!confirm('¿Estás segura de cancelar este proyecto? Esta acción no se puede deshacer.')) return;
        setSaving(true);
        await cancelProject(projectId);
        router.push('/admin/novias');
    }

    async function handleDelete() {
        if (!confirm('¿Estás segura de ELIMINAR COMPLETAMENTE este proyecto? Esta acción borrará el proyecto de la base de datos y NO se puede deshacer.')) return;
        setSaving(true);
        const res = await deleteBridalProjectAction(projectId);
        if (!res.success) {
            alert('Error al eliminar: ' + res.error);
            setSaving(false);
        } else {
            router.push('/admin/novias');
        }
    }

    async function handleSendWelcomeEmail() {
        if (!confirm('¿Enviar propuesta y bienvenida a la clienta por Correo y WhatsApp?')) return;
        setSaving(true);
        const res = await sendBridalWelcomeEmailAction(projectId);
        if (!res.success) {
            alert('Error al enviar: ' + (res.error || 'Desconocido'));
        } else {
            if ((res as any).whatsappSent) {
                alert('✨ Correo y WhatsApp enviados exitosamente a la clienta.');
            } else if ((res as any).customerPhone) {
                alert(`📧 Correo enviado, pero Meta rechazó el WhatsApp:\n${(res as any).whatsappError || 'Error desconocido'}`);
            } else {
                alert('📧 Correo enviado exitosamente (La clienta no tiene teléfono registrado para WhatsApp).');
            }
        }
        await loadProject(projectId);
        setSaving(false);
    }

    async function handleSendInductionEmail() {
        if (!confirm('¿Enviar video de inducción a la clienta?')) return;
        setSaving(true);
        const res = await sendBridalInductionEmailAction(projectId);
        if (!res.success) {
            alert('Error al enviar correo: ' + res.error);
        } else {
            alert('Video de inducción enviado exitosamente.');
        }
        await loadProject(projectId);
        setSaving(false);
    }

    function handlePrintContract() {
        setShowContractPrint(true);
        setTimeout(() => {
            window.print();
        }, 500);
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-zinc-50/30 flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-rose-400" />
            </div>
        );
    }

    if (!project) {
        return (
            <div className="min-h-screen bg-zinc-50/30 flex items-center justify-center flex-col gap-4">
                <p className="text-zinc-500">Proyecto no encontrado</p>
                <Link href="/admin/novias" className="text-rose-500 hover:underline text-sm">Volver</Link>
            </div>
        );
    }

    const typeConfig = projectTypeConfig[project.project_type] || projectTypeConfig.novia;
    const status = statusConfig[project.status] || statusConfig.consulta;
    const TypeIcon = typeConfig.icon;
    const isFiesta = project.project_type === 'madrina' || project.project_type === 'graduacion';
    const contractLabel = isFiesta ? 'T. y Condiciones' : 'Contrato';
    const customCuotas = project.work_order?.payment_plan?.cuotas || [];
    const hasCustomPlan = customCuotas.length > 0;
    const totalCuotasCount = hasCustomPlan ? customCuotas.length : 3;
    const paidCount = hasCustomPlan 
        ? customCuotas.filter((c: any) => c.status === 'paid').length 
        : [project.payment_1_status, project.payment_2_status, project.payment_3_status].filter(s => s === 'paid').length;
        
    const paidAmount = hasCustomPlan 
        ? (project.work_order.paid_amount || 0)
        : (project.payment_1_status === 'paid' ? project.payment_1_amount : 0) +
          (project.payment_2_status === 'paid' ? project.payment_2_amount : 0) +
          (project.payment_3_status === 'paid' ? project.payment_3_amount : 0);

    const daysUntilEvent = project.event_date
        ? Math.ceil((new Date(project.event_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        : null;

    const contractData = {
        customerName: project.customers?.full_name || '',
        customerRut: project.customers?.rut || '',
        customerPhone: project.customers?.phone || '',
        customerEmail: project.customers?.email || '',
        projectType: project.project_type,
        serviceType: project.service_type,
        description: project.description || '',
        eventDate: project.event_date || '',
        eventVenue: project.event_venue || '',
        totalAmount: project.total_amount,
        payment1: project.payment_1_amount,
        payment2: project.payment_2_amount,
        payment3: project.payment_3_amount,
        milestones: (project.milestones || []).map((m: any) => ({ title: m.title, scheduledDate: m.scheduled_date })),
        contractNotes: project.contract_notes || '',
        materialsNotes: project.materials_notes || '',
        paymentPlan: project.work_order?.payment_plan || null,
    };

    const measurementLabels: Record<string, string> = {
        bust: 'Busto', waist: 'Cintura', hips: 'Cadera', full_length: 'Largo Total',
        shoulder_width: 'Hombros', arm_circumference: 'Contorno Brazo', sleeve_length: 'Largo Manga',
        back_length: 'Largo Espalda', neckline_depth: 'Prof. Escote'
    };

    return (
        <>
            {/* Print-only contract view */}
            {showContractPrint && (
                <div className="fixed inset-0 bg-white z-50 overflow-auto print:static print:z-auto p-8">
                    <button onClick={() => setShowContractPrint(false)} className="print:hidden fixed top-4 right-4 bg-zinc-800 text-white p-2 rounded-full z-50">
                        <X className="w-5 h-5" />
                    </button>
                    <div ref={contractRef}>
                        <ContractTemplate data={contractData} />
                    </div>
                </div>
            )}

            <div className="min-h-screen bg-zinc-50/30 font-sans text-zinc-800 print:hidden">
                <main className="max-w-6xl mx-auto px-6 md:px-8 py-8 space-y-8">

                    {/* Header */}
                    <div>
                        <Link href="/admin/novias" className="inline-flex items-center gap-2 text-[10px] uppercase tracking-widest text-zinc-400 font-bold hover:text-zinc-700 transition-colors mb-4">
                            <ArrowLeft className="w-3 h-3" /> Proyectos Especiales
                        </Link>

                        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
                            <div className="flex items-start gap-4">
                                <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${typeConfig.gradient} flex items-center justify-center shadow-lg`}>
                                    <TypeIcon className="w-7 h-7 text-white" />
                                </div>
                                <div>
                                    <div className="flex items-center gap-3 mb-1">
                                        <h1 className="font-serif text-3xl text-zinc-900">{project.customers?.full_name || 'Sin asignar'}</h1>
                                        <select
                                            value={project.status}
                                            onChange={async (e) => {
                                                const newStatus = e.target.value;
                                                setSaving(true);
                                                const formData = new FormData();
                                                formData.set('status', newStatus);
                                                await updateBridalProject(projectId, formData);
                                                await loadProject(projectId);
                                                setSaving(false);
                                            }}
                                            disabled={saving}
                                            className={`text-[10px] uppercase tracking-widest font-bold px-3 py-1 rounded-full border cursor-pointer focus:outline-none transition-all ${status.bg} ${status.color}`}
                                        >
                                            {Object.entries(statusConfig).map(([key, cfg]) => (
                                                <option key={key} value={key} className="bg-white text-zinc-800">
                                                    {cfg.label}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <p className="text-zinc-500 text-sm">{serviceTypeLabel[project.service_type]} · {typeConfig.label}</p>
                                    {project.description && <p className="text-zinc-400 text-xs mt-1 italic">"{project.description}"</p>}
                                    <div className="flex flex-wrap items-center gap-2 mt-3">
                                        <button
                                            onClick={handleSendWelcomeEmail}
                                            disabled={saving}
                                            className="text-[10px] uppercase tracking-widest font-bold bg-zinc-900 hover:bg-zinc-800 text-white px-4 py-2 rounded-lg transition-colors disabled:bg-zinc-300 flex items-center gap-1.5 shadow-sm"
                                            title="Envía el correo de bienvenida y la plantilla oficial por WhatsApp a la clienta"
                                        >
                                            <Mail className="w-3.5 h-3.5 text-[#C17F5F]" />
                                            Enviar Bienvenida (Correo + WhatsApp)
                                        </button>

                                        {project.customers?.phone && (
                                            <a
                                                href={`https://wa.me/${project.customers.phone.replace(/\D/g, '').startsWith('56') ? project.customers.phone.replace(/\D/g, '') : '56' + project.customers.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hola ${project.customers?.full_name?.split(' ')[0] || ''}, gusto en saludarte. Ya hemos generado la propuesta y presupuesto para tu vestido, y puedes revisarlo directamente en el siguiente enlace:\n\nhttps://www.elenalacosturera.cl/${project.project_type === 'madrina' || project.project_type === 'graduacion' ? 'portal-fiesta' : 'portal-novias'}/${project.id}/induccion\n\nEn este portal encontrarás todos los detalles de la prenda, el cronograma de fechas de prueba y el botón de pago integrado para abonar tu 50% en línea (vía Webpay con tarjeta de débito o crédito).\n\nRecuerda que para asegurar tu cupo e iniciar el trabajo en el taller lo antes posible, se requiere dicho abono del 50%.\n\nCualquier duda, quedamos a tu completa disposición. ¡Que tengas un excelente día!\n\nUn cordial saludo,\nElena La Costurera`)}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-[10px] uppercase tracking-widest font-bold bg-[#00a884] hover:bg-[#008f6f] text-white px-3.5 py-2 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
                                                title="Abrir chat directo en WhatsApp Web o celular"
                                            >
                                                <MessageCircle className="w-3.5 h-3.5" />
                                                Abrir WhatsApp Directo
                                            </a>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Event countdown */}
                            {daysUntilEvent !== null && daysUntilEvent >= 0 && (
                                <div className="text-right">
                                    <p className="text-[9px] uppercase tracking-widest text-zinc-400 font-bold">Días para el evento</p>
                                    <p className={`text-3xl font-serif ${daysUntilEvent <= 7 ? 'text-red-600' : daysUntilEvent <= 30 ? 'text-amber-600' : 'text-emerald-600'}`}>
                                        {daysUntilEvent}
                                    </p>
                                    <p className="text-xs text-zinc-500">{formatDateLong(project.event_date)}</p>
                                    {project.event_venue && <p className="text-[10px] text-zinc-400">📍 {project.event_venue}</p>}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Quick Stats */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="bg-white border border-zinc-200/80 p-4 rounded-xl">
                            <p className="text-[9px] uppercase text-zinc-400 tracking-widest font-bold">Pagado</p>
                            <p className="text-xl font-semibold text-zinc-800 mt-1">{formatCurrency(paidAmount)}</p>
                            <p className="text-[10px] text-zinc-400">de {formatCurrency(project.total_amount)}</p>
                        </div>
                        <div className="bg-white border border-zinc-200/80 p-4 rounded-xl">
                            <p className="text-[9px] uppercase text-zinc-400 tracking-widest font-bold">Cuotas</p>
                            <p className="text-xl font-semibold text-zinc-800 mt-1">{paidCount} / {totalCuotasCount}</p>
                            <div className="flex gap-1 mt-1">
                                {hasCustomPlan ? (
                                    <div className="h-1.5 rounded-full bg-zinc-200 flex-1 overflow-hidden">
                                        <div 
                                            className="h-full bg-emerald-400 transition-all" 
                                            style={{ width: `${(paidCount / totalCuotasCount) * 100}%` }}
                                        />
                                    </div>
                                ) : (
                                    [1, 2, 3].map(i => (
                                        <div key={i} className={`h-1.5 rounded-full flex-1 ${(project as any)[`payment_${i}_status`] === 'paid' ? 'bg-emerald-400' : 'bg-zinc-200'}`} />
                                    ))
                                )}
                            </div>
                        </div>
                        <div className="bg-white border border-zinc-200/80 p-4 rounded-xl">
                            <p className="text-[9px] uppercase text-zinc-400 tracking-widest font-bold">Pruebas</p>
                            <p className="text-xl font-semibold text-zinc-800 mt-1">
                                {(project.milestones || []).filter((m: any) => m.status === 'completed').length} / {(project.milestones || []).length}
                            </p>
                        </div>
                        <div className="bg-white border border-zinc-200/80 p-4 rounded-xl">
                            <p className="text-[9px] uppercase text-zinc-400 tracking-widest font-bold">{contractLabel}</p>
                            <p className={`text-xl font-semibold mt-1 ${project.contract_accepted ? 'text-emerald-600' : 'text-amber-600'}`}>
                                {project.contract_accepted ? '✓ Aceptado' : 'Pendiente'}
                            </p>
                        </div>
                    </div>

                    {/* Tabs */}
                    <div className="flex border-b border-zinc-200 gap-1 overflow-x-auto">
                        {[
                            { id: 'timeline', label: 'Cronograma', icon: Calendar },
                            { id: 'payments', label: 'Pagos', icon: DollarSign },
                            { id: 'measurements', label: 'Medidas', icon: Ruler },
                            { id: 'contract', label: contractLabel, icon: FileText },
                            { id: 'notes', label: 'Notas', icon: StickyNote },
                        ].map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id as any)}
                                className={`pb-3 px-4 text-xs uppercase tracking-widest font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                                    activeTab === tab.id ? 'border-rose-400 text-zinc-800' : 'border-transparent text-zinc-400 hover:text-zinc-700'
                                }`}
                            >
                                <tab.icon className="w-3.5 h-3.5" />
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* TAB: Timeline */}
                    {activeTab === 'timeline' && (
                        <div className="space-y-4">
                            <div className="flex justify-between items-center mb-4">
                                <h2 className="text-sm uppercase tracking-widest font-bold text-zinc-400">Pruebas y Entregas</h2>
                                {!isEditingTimeline && project.status !== 'cancelado' && (
                                    <button 
                                        onClick={() => {
                                            setEditingTimeline(project.milestones ? JSON.parse(JSON.stringify(project.milestones)) : []);
                                            setIsEditingTimeline(true);
                                        }}
                                        className="text-[10px] bg-zinc-100 hover:bg-zinc-200 text-zinc-700 px-3 py-1.5 rounded uppercase tracking-widest font-bold transition-colors"
                                    >
                                        Modificar Cronograma
                                    </button>
                                )}
                            </div>
                            
                            {isEditingTimeline ? (
                                <div className="bg-white border border-rose-200 rounded-xl p-5 shadow-sm mb-6">
                                    <h3 className="font-bold text-sm text-zinc-800 mb-4">Edición de Cronograma</h3>
                                    <div className="space-y-3">
                                        {editingTimeline.map((m, i) => (
                                            <div key={m.id || `new-${i}`} className="flex flex-col md:flex-row gap-3 items-start md:items-center bg-zinc-50 p-3 rounded-lg border border-zinc-200">
                                                <div className="flex-1 w-full">
                                                    <label className="block text-[9px] uppercase tracking-widest font-bold text-zinc-400 mb-1">Título de la Prueba</label>
                                                    <input 
                                                        type="text" 
                                                        value={m.title} 
                                                        onChange={(e) => {
                                                            const newT = [...editingTimeline];
                                                            newT[i].title = e.target.value;
                                                            setEditingTimeline(newT);
                                                        }}
                                                        className="w-full bg-white border border-zinc-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-rose-300 focus:outline-none"
                                                    />
                                                </div>
                                                <div className="w-full md:w-auto">
                                                    <label className="block text-[9px] uppercase tracking-widest font-bold text-zinc-400 mb-1">Fecha Programada</label>
                                                    <input 
                                                        type="datetime-local" 
                                                        value={m.scheduled_date ? new Date(new Date(m.scheduled_date).getTime() - (new Date().getTimezoneOffset() * 60000)).toISOString().slice(0, 16) : ''}
                                                        onChange={(e) => {
                                                            const newT = [...editingTimeline];
                                                            newT[i].scheduled_date = e.target.value ? new Date(e.target.value).toISOString() : null;
                                                            setEditingTimeline(newT);
                                                        }}
                                                        className="w-full bg-white border border-zinc-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-rose-300 focus:outline-none"
                                                    />
                                                </div>
                                                <button 
                                                    onClick={() => {
                                                        const newT = [...editingTimeline];
                                                        newT.splice(i, 1);
                                                        setEditingTimeline(newT);
                                                    }}
                                                    className="mt-4 md:mt-0 p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors self-end md:self-auto"
                                                    title="Eliminar Prueba"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="mt-4 flex flex-wrap gap-2">
                                        <button 
                                            onClick={() => setEditingTimeline([...editingTimeline, { title: 'Nueva Prueba', scheduled_date: null, status: 'pending', milestone_type: 'custom' }])}
                                            className="text-[10px] uppercase tracking-widest font-bold text-rose-600 hover:text-rose-700 border border-rose-200 hover:border-rose-300 px-4 py-2 rounded transition-colors"
                                        >
                                            + Agregar Prueba
                                        </button>
                                        <div className="flex-1"></div>
                                        <button 
                                            onClick={() => setIsEditingTimeline(false)}
                                            className="text-[10px] uppercase tracking-widest font-bold text-zinc-500 hover:text-zinc-700 px-4 py-2 border border-zinc-200 rounded transition-colors"
                                        >
                                            Cancelar
                                        </button>
                                        <button 
                                            onClick={handleSaveTimeline}
                                            disabled={saving}
                                            className="text-[10px] uppercase tracking-widest font-bold bg-zinc-900 text-white hover:bg-emerald-600 px-4 py-2 rounded transition-colors flex items-center gap-2 disabled:bg-zinc-300"
                                        >
                                            <Save className="w-3.5 h-3.5" />
                                            Guardar Cronograma
                                        </button>
                                    </div>
                                </div>
                            ) : (
                            (project.milestones || []).map((milestone: any, idx: number) => {
                                const isCompleted = milestone.status === 'completed';
                                const isPast = milestone.scheduled_date && new Date(milestone.scheduled_date) < new Date() && !isCompleted;
                                const isNext = !isCompleted && !(project.milestones || []).slice(0, idx).some((m: any) => m.status !== 'completed');

                                return (
                                    <div
                                        key={milestone.id}
                                        className={`flex items-start gap-4 p-5 rounded-xl border transition-all ${
                                            isCompleted ? 'bg-emerald-50/50 border-emerald-200' :
                                            isPast ? 'bg-red-50/50 border-red-200' :
                                            isNext ? 'bg-white border-zinc-300 shadow-sm ring-1 ring-rose-200' :
                                            'bg-white border-zinc-200'
                                        }`}
                                    >
                                        {/* Status circle */}
                                        <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                                            isCompleted ? 'bg-emerald-500 text-white' :
                                            isPast ? 'bg-red-500 text-white' :
                                            isNext ? 'bg-rose-100 text-rose-600 border-2 border-rose-300' :
                                            'bg-zinc-100 text-zinc-400'
                                        }`}>
                                            {isCompleted ? <CheckCircle2 className="w-5 h-5" /> :
                                             isPast ? <AlertCircle className="w-5 h-5" /> :
                                             <span className="text-sm font-bold">{idx + 1}</span>}
                                        </div>

                                        {/* Content */}
                                        <div className="flex-1 w-full overflow-hidden">
                                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                                                <div className="w-full">
                                                    <h3 className={`font-bold text-sm truncate ${isCompleted ? 'text-emerald-700 line-through' : isPast ? 'text-red-700' : 'text-zinc-800'}`}>
                                                        {milestone.title}
                                                    </h3>
                                                    {editingMilestoneId === milestone.id ? (
                                                        <div className="mt-3 p-3 bg-zinc-50 rounded-lg border border-zinc-200/80 max-w-sm space-y-3">
                                                            <div>
                                                                <label className="block text-[9px] uppercase tracking-widest font-bold text-zinc-400 mb-1">Nueva Fecha de Prueba</label>
                                                                <input 
                                                                    type="date" 
                                                                    value={editingDate}
                                                                    onChange={(e) => setEditingDate(e.target.value)}
                                                                    className="w-full bg-white border border-zinc-200 rounded px-2.5 py-1.5 text-xs text-zinc-800 focus:outline-none focus:ring-1 focus:ring-rose-300"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[9px] uppercase tracking-widest font-bold text-zinc-400 mb-1">Nuevo Horario de Prueba</label>
                                                                <input 
                                                                    type="time" 
                                                                    value={editingTime}
                                                                    onChange={(e) => setEditingTime(e.target.value)}
                                                                    className="w-full bg-white border border-zinc-200 rounded px-2.5 py-1.5 text-xs text-zinc-800 focus:outline-none focus:ring-1 focus:ring-rose-300"
                                                                />
                                                            </div>
                                                            <label className="flex items-center gap-2 text-xs text-zinc-600 cursor-pointer select-none">
                                                                <input 
                                                                    type="checkbox" 
                                                                    checked={notifyClientOnEdit}
                                                                    onChange={(e) => setNotifyClientOnEdit(e.target.checked)}
                                                                    className="rounded border-zinc-300 text-rose-500 focus:ring-rose-400"
                                                                />
                                                                <span>Notificar a la clienta (Email y WhatsApp)</span>
                                                            </label>
                                                            <div className="flex gap-2">
                                                                <button
                                                                    onClick={() => handleUpdateMilestoneDate(milestone.id)}
                                                                    disabled={saving}
                                                                    className="bg-zinc-900 hover:bg-emerald-600 text-white text-[9px] uppercase tracking-widest font-bold px-3 py-1.5 rounded transition-colors disabled:bg-zinc-300"
                                                                >
                                                                    Guardar
                                                                </button>
                                                                <button
                                                                    onClick={() => setEditingMilestoneId(null)}
                                                                    className="bg-transparent text-zinc-500 hover:text-zinc-800 text-[9px] uppercase tracking-widest font-bold px-3 py-1.5 border border-zinc-200 rounded transition-all"
                                                                >
                                                                    Cancelar
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <p className="text-xs text-zinc-500 mt-1 flex items-center gap-1">
                                                            <Calendar className="w-3 h-3" />
                                                            {formatMilestoneDate(milestone.scheduled_date)}
                                                            {isPast && <span className="text-red-500 font-bold ml-2">• Atrasado</span>}
                                                            {!isCompleted && project.status !== 'cancelado' && (
                                                                <button 
                                                                    onClick={() => {
                                                                        setEditingMilestoneId(milestone.id);
                                                                        setEditingDate(milestone.scheduled_date ? milestone.scheduled_date.split('T')[0] : '');
                                                                        let initialTime = '12:00';
                                                                        if (milestone.scheduled_date) {
                                                                            const d = new Date(milestone.scheduled_date);
                                                                            const hours = String(d.getHours()).padStart(2, '0');
                                                                            const minutes = String(d.getMinutes()).padStart(2, '0');
                                                                            initialTime = `${hours}:${minutes}`;
                                                                        }
                                                                        setEditingTime(initialTime);
                                                                        setNotifyClientOnEdit(false);
                                                                    }}
                                                                    className="ml-3 text-[10px] font-bold text-rose-500 hover:text-rose-700 transition-colors uppercase tracking-widest"
                                                                >
                                                                    Editar Fecha
                                                                </button>
                                                            )}
                                                        </p>
                                                    )}
                                                    {isCompleted && milestone.completed_date && (
                                                        <p className="text-[10px] text-emerald-600 mt-1">Completado el {formatDate(milestone.completed_date)}</p>
                                                    )}
                                                </div>
                                                {!isCompleted && project.status !== 'cancelado' && (
                                                    <button
                                                        onClick={() => handleCompleteMilestone(milestone.id)}
                                                        disabled={saving}
                                                        className="w-full sm:w-auto text-[10px] uppercase tracking-widest font-bold bg-zinc-900 hover:bg-emerald-600 text-white px-4 py-2 rounded-lg transition-colors disabled:bg-zinc-300"
                                                    >
                                                        Completar
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            }))}
                        </div>
                    )}

                    {/* TAB: Payments */}
                    {activeTab === 'payments' && (
                        <div className="space-y-4">
                            <div className="flex justify-between items-center mb-4">
                                <h2 className="text-sm uppercase tracking-widest font-bold text-zinc-400">Plan de Pagos Actual</h2>
                                {!isEditingPaymentPlan && project.status !== 'cancelado' && (
                                    <button 
                                        onClick={() => {
                                            setEditingPaymentPlan(customCuotas.length > 0 ? JSON.parse(JSON.stringify(customCuotas)) : []);
                                            setIsEditingPaymentPlan(true);
                                        }}
                                        className="text-[10px] bg-zinc-100 hover:bg-zinc-200 text-zinc-700 px-3 py-1.5 rounded uppercase tracking-widest font-bold transition-colors"
                                    >
                                        Modificar Plan
                                    </button>
                                )}
                            </div>
                            
                            {isEditingPaymentPlan ? (
                                <div className="bg-white border border-rose-200 rounded-xl p-5 shadow-sm mb-6">
                                    <h3 className="font-bold text-sm text-zinc-800 mb-4">Edición de Cuotas</h3>
                                    <div className="space-y-3">
                                        {editingPaymentPlan.map((c, i) => (
                                            <div key={i} className="flex flex-wrap md:flex-nowrap gap-3 items-end bg-zinc-50 p-3 rounded-lg border border-zinc-200">
                                                <div className="w-full md:w-1/3">
                                                    <label className="block text-[10px] uppercase tracking-widest text-zinc-500 font-bold mb-1">Nombre</label>
                                                    <input type="text" value={c.name || `Cuota ${i+1}`} onChange={(e) => {
                                                        const newP = [...editingPaymentPlan];
                                                        newP[i].name = e.target.value;
                                                        setEditingPaymentPlan(newP);
                                                    }} className="w-full border border-zinc-300 rounded px-2 py-1 text-sm"/>
                                                </div>
                                                <div className="w-full md:w-1/3">
                                                    <label className="block text-[10px] uppercase tracking-widest text-zinc-500 font-bold mb-1">Monto (CLP)</label>
                                                    <input type="number" value={c.monto || c.amount || 0} onChange={(e) => {
                                                        const newP = [...editingPaymentPlan];
                                                        newP[i].monto = parseInt(e.target.value) || 0;
                                                        newP[i].amount = newP[i].monto; // sync for legacy logic if needed
                                                        setEditingPaymentPlan(newP);
                                                    }} className="w-full border border-zinc-300 rounded px-2 py-1 text-sm"/>
                                                </div>
                                                <div className="w-full md:w-1/3">
                                                    <label className="block text-[10px] uppercase tracking-widest text-zinc-500 font-bold mb-1">Fecha Vencimiento</label>
                                                    <input type="date" value={c.date || ''} onChange={(e) => {
                                                        const newP = [...editingPaymentPlan];
                                                        newP[i].date = e.target.value;
                                                        setEditingPaymentPlan(newP);
                                                    }} className="w-full border border-zinc-300 rounded px-2 py-1 text-sm"/>
                                                </div>
                                                <button onClick={() => {
                                                    const newP = [...editingPaymentPlan];
                                                    newP.splice(i, 1);
                                                    setEditingPaymentPlan(newP);
                                                }} className="p-2 text-red-500 hover:bg-red-50 rounded" title="Eliminar Cuota">
                                                    <Trash2 className="w-4 h-4"/>
                                                </button>
                                            </div>
                                        ))}
                                        <button onClick={() => {
                                            setEditingPaymentPlan([...editingPaymentPlan, { numero: editingPaymentPlan.length + 1, name: `Cuota ${editingPaymentPlan.length + 1}`, monto: 0, amount: 0, status: 'pending', date: '' }]);
                                        }} className="w-full py-2 border-2 border-dashed border-zinc-300 text-zinc-500 rounded-lg text-xs uppercase tracking-widest font-bold hover:border-rose-300 hover:text-rose-500 transition-colors">
                                            + Agregar Cuota
                                        </button>
                                    </div>
                                    <div className="flex justify-between items-center mt-6 pt-4 border-t border-zinc-200">
                                        <div className="text-xs">
                                            <span className="text-zinc-500">Suma total: </span>
                                            <span className={`font-bold ${editingPaymentPlan.reduce((acc, curr) => acc + (Number(curr.monto || curr.amount) || 0), 0) !== project.total_amount ? 'text-red-500' : 'text-emerald-600'}`}>
                                                {formatCurrency(editingPaymentPlan.reduce((acc, curr) => acc + (Number(curr.monto || curr.amount) || 0), 0))}
                                            </span>
                                            <span className="text-zinc-400 ml-1">/ {formatCurrency(project.total_amount)}</span>
                                        </div>
                                        <div className="flex gap-2">
                                            <button onClick={() => setIsEditingPaymentPlan(false)} className="text-[10px] uppercase tracking-widest font-bold text-zinc-500 hover:text-zinc-800 px-4 py-2">Cancelar</button>
                                            <button onClick={handleSavePaymentPlan} disabled={saving} className="bg-zinc-900 hover:bg-emerald-600 text-white text-[10px] uppercase tracking-widest font-bold px-4 py-2 rounded-lg transition-colors disabled:bg-zinc-400">
                                                Guardar Plan
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            ) : null}
                            
                            {hasCustomPlan && !isEditingPaymentPlan ? (
                                customCuotas.map((cuota: any, index: number) => (
                                    <div key={index} className={`flex flex-col md:flex-row justify-between items-start md:items-center gap-4 p-5 rounded-xl border ${
                                        cuota.status === 'paid' ? 'bg-emerald-50/50 border-emerald-200' : 'bg-white border-zinc-200'
                                    }`}>
                                        <div>
                                            <h3 className="font-bold text-sm text-zinc-800">{cuota.name}</h3>
                                            <p className="text-xs text-zinc-400 mt-1">{(((cuota.amount || cuota.monto || 0) / project.total_amount) * 100).toFixed(1)}% del total</p>
                                            <p className="text-[10px] text-zinc-500 mt-1">Plazo: {cuota.moment || `Cuota ${index + 1}`}</p>
                                            {cuota.status === 'paid' && cuota.date && (
                                                <p className="text-[10px] text-emerald-600 mt-1">Pagado el {formatDate(cuota.date)}</p>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-4">
                                            <span className="text-xl font-serif font-bold text-zinc-800">{formatCurrency(cuota.amount || cuota.monto || 0)}</span>
                                            {cuota.status === 'paid' ? (
                                                <span className="text-[10px] uppercase tracking-widest font-bold text-emerald-600 bg-emerald-100 px-3 py-1.5 rounded-full flex items-center gap-1">
                                                    <CheckCircle2 className="w-3 h-3" /> Pagado
                                                </span>
                                            ) : project.status !== 'cancelado' ? (
                                                <div className="flex items-center gap-2">
                                                    <Link
                                                        href={`/admin/pos?bridalProjectId=${projectId}&installment=${index}`}
                                                        className="text-[10px] uppercase tracking-widest font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg transition-colors shadow-sm"
                                                    >
                                                        Cobrar en POS
                                                    </Link>
                                                    <button
                                                        onClick={() => handleRegisterCustomInstallment(index)}
                                                        disabled={saving}
                                                        className="text-[10px] uppercase tracking-widest font-bold bg-zinc-100 hover:bg-zinc-200 text-zinc-700 px-3 py-2 rounded-lg transition-colors disabled:bg-zinc-300"
                                                        title="Registro rápido manual sin ir al POS"
                                                    >
                                                        Registro Rápido
                                                    </button>
                                                </div>
                                            ) : (
                                                <span className="text-[10px] uppercase tracking-widest font-bold text-zinc-400">Cancelado</span>
                                            )}
                                        </div>
                                    </div>
                                ))
                            ) : !hasCustomPlan && !isEditingPaymentPlan ? (
                                [
                                    { num: 1 as const, label: 'Cuota 1 — Abono Inicial', pct: '50%', amount: project.payment_1_amount, status: project.payment_1_status, date: project.payment_1_date },
                                    { num: 2 as const, label: 'Cuota 2 — Prueba Intermedia', pct: '25%', amount: project.payment_2_amount, status: project.payment_2_status, date: project.payment_2_date },
                                    { num: 3 as const, label: 'Cuota 3 — Contra Entrega', pct: '25%', amount: project.payment_3_amount, status: project.payment_3_status, date: project.payment_3_date },
                                ].map(payment => (
                                    <div key={payment.num} className={`flex flex-col md:flex-row justify-between items-start md:items-center gap-4 p-5 rounded-xl border ${
                                        payment.status === 'paid' ? 'bg-emerald-50/50 border-emerald-200' : 'bg-white border-zinc-200'
                                    }`}>
                                        <div>
                                            <h3 className="font-bold text-sm text-zinc-800">{payment.label}</h3>
                                            <p className="text-xs text-zinc-400 mt-1">{payment.pct} del total</p>
                                            {payment.status === 'paid' && payment.date && (
                                                <p className="text-[10px] text-emerald-600 mt-1">Pagado el {formatDate(payment.date)}</p>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-4">
                                            <span className="text-xl font-serif font-bold text-zinc-800">{formatCurrency(payment.amount)}</span>
                                            {payment.status === 'paid' ? (
                                                <span className="text-[10px] uppercase tracking-widest font-bold text-emerald-600 bg-emerald-100 px-3 py-1.5 rounded-full flex items-center gap-1">
                                                    <CheckCircle2 className="w-3 h-3" /> Pagado
                                                </span>
                                            ) : project.status !== 'cancelado' ? (
                                                <div className="flex items-center gap-2">
                                                    <Link
                                                        href={`/admin/pos?bridalProjectId=${projectId}&installment=${payment.num - 1}`}
                                                        className="text-[10px] uppercase tracking-widest font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg transition-colors shadow-sm"
                                                    >
                                                        Cobrar en POS
                                                    </Link>
                                                    <button
                                                        onClick={() => handleRegisterPayment(payment.num)}
                                                        disabled={saving}
                                                        className="text-[10px] uppercase tracking-widest font-bold bg-zinc-100 hover:bg-zinc-200 text-zinc-700 px-3 py-2 rounded-lg transition-colors disabled:bg-zinc-300"
                                                        title="Registro rápido manual sin ir al POS"
                                                    >
                                                        Registro Rápido
                                                    </button>
                                                </div>
                                            ) : (
                                                <span className="text-[10px] uppercase tracking-widest font-bold text-zinc-400">Cancelado</span>
                                            )}
                                        </div>
                                    </div>
                                ))
                            ) : null}

                            {/* Summary */}
                            <div className="bg-zinc-900 text-white p-6 rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-6 text-center sm:text-left">
                                <div>
                                    <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold">Valor Total del Vestido</p>
                                    <p className="text-2xl font-serif mt-1 text-zinc-100">{formatCurrency(project.total_amount)}</p>
                                </div>
                                <div className="sm:text-center">
                                    <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold">Total Pagado</p>
                                    <p className="text-2xl font-serif mt-1 text-emerald-400">{formatCurrency(paidAmount)}</p>
                                </div>
                                <div className="sm:text-right">
                                    <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold">Saldo Pendiente</p>
                                    <p className={`text-2xl font-serif mt-1 ${project.total_amount - paidAmount > 0 ? 'text-rose-400' : 'text-zinc-400'}`}>
                                        {formatCurrency(project.total_amount - paidAmount)}
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TAB: Measurements */}
                    {activeTab === 'measurements' && (
                        <div className="space-y-6">
                            {/* Existing measurements */}
                            {(project.measurements || []).length > 0 ? (
                                <div className="space-y-4">
                                    {project.measurements.map((m: any, idx: number) => (
                                        <div key={m.id} className="bg-white border border-zinc-200 rounded-xl p-5">
                                            <div className="flex justify-between items-center mb-4">
                                                <h3 className="font-bold text-sm text-zinc-800">Medición #{idx + 1}</h3>
                                                <span className="text-[10px] text-zinc-400">{formatDate(m.created_at)}</span>
                                            </div>
                                            <div className="grid grid-cols-3 md:grid-cols-5 gap-3">
                                                {Object.entries(measurementLabels).map(([key, label]) => (
                                                    m[key] != null && (
                                                        <div key={key} className="bg-zinc-50 p-3 rounded-lg text-center">
                                                            <p className="text-[10px] text-zinc-400 uppercase tracking-widest font-bold">{label}</p>
                                                            <p className="text-lg font-bold text-zinc-800 mt-1">{m[key]}</p>
                                                            <p className="text-[9px] text-zinc-400">cm</p>
                                                        </div>
                                                    )
                                                ))}
                                            </div>
                                            {m.notes && <p className="text-xs text-zinc-500 mt-3 italic bg-zinc-50 p-3 rounded-lg">📝 {m.notes}</p>}
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-12 bg-white rounded-xl border border-zinc-100 border-dashed">
                                    <Ruler className="w-10 h-10 mx-auto text-zinc-300 mb-3" />
                                    <p className="text-zinc-500 text-sm">No hay medidas registradas aún.</p>
                                </div>
                            )}

                            {/* Add measurement form */}
                            {!showMeasurementForm ? (
                                <button
                                    onClick={() => setShowMeasurementForm(true)}
                                    className="w-full border-2 border-dashed border-zinc-300 rounded-xl p-4 text-zinc-400 hover:text-rose-500 hover:border-rose-300 transition-colors text-sm font-bold uppercase tracking-widest"
                                >
                                    + Registrar Nueva Medición
                                </button>
                            ) : (
                                <form onSubmit={handleSaveMeasurements} className="bg-white border border-zinc-200 rounded-xl p-6 space-y-4">
                                    <div className="flex justify-between items-center mb-2">
                                        <h3 className="font-bold text-sm text-zinc-800">Nueva Medición</h3>
                                        <button type="button" onClick={() => setShowMeasurementForm(false)} className="text-zinc-400 hover:text-zinc-700">
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>
                                    <div>
                                        <label className="block text-xs text-zinc-500 mb-1">Asociar a Prueba (opcional)</label>
                                        <select name="milestone_id" className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm">
                                            <option value="">— Sin asociar —</option>
                                            {(project.milestones || []).map((m: any) => (
                                                <option key={m.id} value={m.id}>{m.title}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="grid grid-cols-3 md:grid-cols-5 gap-3">
                                        {Object.entries(measurementLabels).map(([key, label]) => (
                                            <div key={key}>
                                                <label className="block text-[10px] text-zinc-400 uppercase tracking-widest font-bold mb-1">{label}</label>
                                                <input
                                                    type="number"
                                                    name={key}
                                                    step="0.1"
                                                    placeholder="cm"
                                                    className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-center focus:ring-1 focus:ring-rose-300 outline-none"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                    <div>
                                        <label className="block text-xs text-zinc-500 mb-1">Notas</label>
                                        <textarea name="notes" rows={2} placeholder="Observaciones de la medición..." className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm resize-none focus:ring-1 focus:ring-rose-300 outline-none" />
                                    </div>
                                    <div className="flex justify-end gap-3">
                                        <button type="button" onClick={() => setShowMeasurementForm(false)} className="px-4 py-2 border border-zinc-200 rounded-lg text-sm text-zinc-600 hover:bg-zinc-50">Cancelar</button>
                                        <button type="submit" disabled={saving} className="bg-zinc-900 hover:bg-emerald-600 text-white px-6 py-2 rounded-lg text-sm font-bold transition-colors flex items-center gap-2 disabled:bg-zinc-300">
                                            <Save className="w-3.5 h-3.5" /> Guardar
                                        </button>
                                    </div>
                                </form>
                            )}
                        </div>
                    )}

                    {/* TAB: Contract */}
                    {activeTab === 'contract' && (
                        <div className="space-y-6">
                            {/* Contract status */}
                            <div className={`flex flex-col md:flex-row justify-between items-start md:items-center gap-4 p-5 rounded-xl border ${
                                project.contract_accepted ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
                            }`}>
                                <div>
                                    <h3 className="font-bold text-sm">
                                        {project.contract_accepted
                                            ? `✓ ${contractLabel} Aceptado`
                                            : `⏳ ${contractLabel} Pendiente de Aceptación`}
                                    </h3>
                                    {project.contract_accepted && project.contract_accepted_at && (
                                        <p className="text-xs text-emerald-600 mt-1">Aceptado el {formatDate(project.contract_accepted_at)}</p>
                                    )}
                                </div>
                                <div className="flex gap-3">
                                    {!project.contract_accepted && project.status !== 'cancelado' && (
                                        <button onClick={handleAcceptContract} disabled={saving} className="text-[10px] uppercase tracking-widest font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg transition-colors disabled:bg-zinc-300">
                                            Marcar como Aceptado
                                        </button>
                                    )}
                                    <button onClick={handlePrintContract} className="text-[10px] uppercase tracking-widest font-bold bg-zinc-900 hover:bg-zinc-700 text-white px-4 py-2 rounded-lg transition-colors flex items-center gap-2">
                                        <Printer className="w-3.5 h-3.5" /> Imprimir {contractLabel}
                                    </button>
                                </div>
                            </div>

                            {/* Contract preview */}
                            <div className="bg-white border border-zinc-200 rounded-xl p-8 shadow-sm">
                                <ContractTemplate data={contractData} />
                            </div>
                        </div>
                    )}

                    {/* TAB: Notes */}
                    {activeTab === 'notes' && (
                        <div className="space-y-6">
                            <div className="bg-white border border-zinc-200 rounded-xl p-6">
                                <h3 className="text-xs uppercase tracking-widest font-bold text-zinc-400 mb-3">Notas Internas del Taller</h3>
                                <textarea
                                    value={project.internal_notes || ''}
                                    onChange={(e) => setProject({ ...project, internal_notes: e.target.value })}
                                    rows={5}
                                    placeholder="Notas privadas del equipo sobre este proyecto..."
                                    className="w-full border border-zinc-200 rounded-lg px-4 py-3 text-sm resize-none focus:ring-1 focus:ring-rose-300 outline-none"
                                />
                            </div>
                            <div className="bg-white border border-zinc-200 rounded-xl p-6">
                                <h3 className="text-xs uppercase tracking-widest font-bold text-zinc-400 mb-3">Materiales Comprometidos</h3>
                                {(() => {
                                    const rawNotes = project.materials_notes || '';
                                    const regex = /!\[Referencia(?: \d+)?\]\((data:image\/[^;]+;base64,[^\)]+)\)/g;
                                    const refImages = Array.from(rawNotes.matchAll(regex)).map((m: any) => m[1]);
                                    const cleanNotes = rawNotes.replace(regex, '').trim();

                                    return (
                                        <>
                                            {refImages.length > 0 && (
                                                <div className="mb-4">
                                                    <label className="block text-[10px] text-zinc-500 mb-2 uppercase tracking-widest font-bold">Fotos de Referencia adjuntas</label>
                                                    <div className="flex flex-wrap gap-2">
                                                        {refImages.map((img, idx) => (
                                                            <div key={idx} className="relative w-16 h-16 border border-zinc-200 rounded-lg overflow-hidden group bg-zinc-50">
                                                                <img src={img} className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition-opacity" onClick={() => window.open(img, '_blank')} alt="Referencia" />
                                                                <button type="button" onClick={() => {
                                                                    const newImages = refImages.filter((_, i) => i !== idx);
                                                                    let newNotes = cleanNotes;
                                                                    newImages.forEach((imgBase64, i) => {
                                                                        newNotes += `\n\n![Referencia ${i + 1}](${imgBase64})`;
                                                                    });
                                                                    setProject({ ...project, materials_notes: newNotes });
                                                                }} className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                    <X className="w-3 h-3" />
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                            <textarea
                                                value={cleanNotes}
                                                onChange={(e) => {
                                                    let newNotes = e.target.value;
                                                    if (refImages.length > 0) {
                                                        refImages.forEach((img, idx) => {
                                                            newNotes += `\n\n![Referencia ${idx + 1}](${img})`;
                                                        });
                                                    }
                                                    setProject({ ...project, materials_notes: newNotes });
                                                }}
                                                rows={3}
                                                placeholder="Telas, encajes, pedrería y materiales reservados para este vestido..."
                                                className="w-full border border-zinc-200 rounded-lg px-4 py-3 text-sm resize-none focus:ring-1 focus:ring-rose-300 outline-none"
                                            />
                                        </>
                                    );
                                })()}
                            </div>
                            <div className="flex justify-between">
                                <div className="flex gap-2">
                                    <button
                                        onClick={handleCancel}
                                        className="text-[10px] uppercase tracking-widest font-bold text-amber-600 hover:text-amber-800 px-4 py-2 border border-amber-200 rounded-lg transition-colors flex items-center gap-2"
                                    >
                                        <X className="w-3.5 h-3.5" /> Cancelar
                                    </button>
                                    <button
                                        onClick={handleDelete}
                                        className="text-[10px] uppercase tracking-widest font-bold text-red-500 hover:text-red-700 px-4 py-2 border border-red-200 rounded-lg transition-colors flex items-center gap-2"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" /> Eliminar Definitivamente
                                    </button>
                                </div>
                                <button
                                    onClick={handleSaveNotes}
                                    disabled={saving}
                                    className="bg-zinc-900 hover:bg-emerald-600 text-white px-6 py-2.5 rounded-lg text-[10px] uppercase tracking-widest font-bold transition-colors flex items-center gap-2 disabled:bg-zinc-300"
                                >
                                    <Save className="w-3.5 h-3.5" /> Guardar Notas
                                </button>
                            </div>
                        </div>
                    )}

                </main>
            </div>
        </>
    );
}
