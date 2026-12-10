'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
    ArrowLeft, Clock, CheckCircle2, AlertCircle, Scissors, Search, 
    Loader2, Plus, X, User, Calendar, ChevronLeft, ChevronRight, ChevronDown, ChevronUp,
    History, BarChart2, CheckCircle, Flame, DollarSign, Award, PieChart, ShieldCheck, Filter, Settings
} from 'lucide-react';
import { getProductionOrders, updateOrderStatus, getWorkloadForecastAction, getOperatorPerformanceAction, assignOperatorToOrder, updateEstimatedHours, bulkUpdateProductionOrdersAction, type PerformancePeriod } from './actions';
import { getDashboardData } from '../actions';
import { getOperatorsAction } from '../pos/actions';
import { createClient } from '@/lib/supabase/client';
import { getPlannerTasks } from '../planificador/actions';
import TallerGovernanceModal from './components/TallerGovernanceModal';

const supabase = createClient();

export default function ProductionPage() {
    const [orders, setOrders] = useState<any[]>([]);
    const [operators, setOperators] = useState<any[]>([]);
    const [forecastData, setForecastData] = useState<any>(null);
    const [performanceData, setPerformanceData] = useState<any>(null);
    const [perfPeriod, setPerfPeriod] = useState<PerformancePeriod>('current_month');
    const [perfLoading, setPerfLoading] = useState(false);
    const [expandedPerfOpId, setExpandedPerfOpId] = useState<string | null>(null);
    const [reassigningPerfId, setReassigningPerfId] = useState<string | null>(null);
    const [dashboardData, setDashboardData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [isAdding, setIsAdding] = useState(false);
    const [isGovernanceOpen, setIsGovernanceOpen] = useState(false);
    const [isDesktop, setIsDesktop] = useState(false);
    const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
    const [draggedOrderId, setDraggedOrderId] = useState<string | null>(null);
    const [dragOverStage, setDragOverStage] = useState<string | null>(null);
    const [bulkOperatorId, setBulkOperatorId] = useState<string>('');
    const [bulkStatus, setBulkStatus] = useState<string>('');
    const [bulkHours, setBulkHours] = useState<string>('');
    const [isBulkSaving, setIsBulkSaving] = useState(false);
    const [plannerTasks, setPlannerTasks] = useState<any[]>([]);
    
    // Navigation Tabs: kanban, calendar, history, forecast, kpis
    const [activeTab, setActiveTab] = useState<'kanban' | 'calendar' | 'history' | 'forecast' | 'kpis'>('kanban');
    
    // Calendar Navigation States
    const [calendarDate, setCalendarDate] = useState<Date>(new Date());
    const [calendarView, setCalendarView] = useState<'monthly' | 'weekly' | 'daily'>('monthly');
    const [timeFilter, setTimeFilter] = useState<'week' | 'month' | 'all'>('week');

    const stages = [
        { id: 'scheduled', label: 'Por Recibir (Presupuestos)' },
        { id: 'draft', label: 'Ingresado' },
        { id: 'sewing', label: 'Corte/Confección' },
        { id: 'finishing', label: 'Fitting / Prueba' },
        { id: 'ready', label: 'Final QC / Listo' }
    ];

    async function fetchOrders() {
        setLoading(true);
        const data = await getProductionOrders();
        setOrders(data || []);
        setLoading(false);
    }

    async function fetchOperators() {
        const data = await getOperatorsAction();
        setOperators(data || []);
    }

    async function fetchForecast() {
        const data = await getWorkloadForecastAction();
        setForecastData(data);
    }

    async function fetchPerformance(period: PerformancePeriod = perfPeriod) {
        setPerfLoading(true);
        try {
            const data = await getOperatorPerformanceAction(period);
            setPerformanceData(data);
        } finally {
            setPerfLoading(false);
        }
    }

    function handlePerfPeriodChange(period: PerformancePeriod) {
        setPerfPeriod(period);
        setExpandedPerfOpId(null);
        fetchPerformance(period);
    }

    async function handleReassignPerfJob(jobId: string, newOperatorId: string) {
        if (!newOperatorId) return;
        setReassigningPerfId(jobId);
        try {
            await assignOperatorToOrder(jobId, newOperatorId);
            await Promise.all([fetchPerformance(perfPeriod), fetchOrders()]);
        } finally {
            setReassigningPerfId(null);
        }
    }

    async function handleBulkReassignPerfOp(fromOp: any, targetOperatorId: string) {
        if (!targetOperatorId || !fromOp?.jobs?.length) return;
        const targetOp = operators.find((o: any) => o.id === targetOperatorId);
        const ok = window.confirm(
            `¿Mover las ${fromOp.jobs.length} prendas de "${fromOp.name}" a "${targetOp?.name || 'la costurera seleccionada'}"?`
        );
        if (!ok) return;
        setReassigningPerfId(fromOp.id);
        try {
            await bulkUpdateProductionOrdersAction(
                fromOp.jobs.map((j: any) => j.id),
                { assigned_operator_id: targetOperatorId }
            );
            await Promise.all([fetchPerformance(perfPeriod), fetchOrders()]);
        } finally {
            setReassigningPerfId(null);
        }
    }

    async function fetchDashboard() {
        const data = await getDashboardData();
        setDashboardData(data);
    }

    async function fetchPlannerTasks() {
        // Fetch tasks for a broad range to cover the calendar views
        const tasks = await getPlannerTasks('2024-01-01', '2028-12-31');
        setPlannerTasks(tasks);
    }

    useEffect(() => {
        fetchOrders();
        fetchOperators();
        fetchForecast();
        fetchPerformance();
        fetchDashboard();
        fetchPlannerTasks();
        setIsDesktop(window.innerWidth >= 768);
        const handleResize = () => setIsDesktop(window.innerWidth >= 768);
        window.addEventListener('resize', handleResize);
        
        // Suscripción Realtime a cambios en las órdenes de producción
        const channel = supabase
            .channel('production_orders_live')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'production_orders' },
                () => {
                    fetchOrders();
                }
            )
            .subscribe();

        return () => {
            window.removeEventListener('resize', handleResize);
            supabase.removeChannel(channel);
        };
    }, []);

    const getDailyCapacity = (date: Date) => {
        const dayOfWeek = date.getDay() === 0 ? 7 : date.getDay(); // 1=Mon, 7=Sun
        let total = 0;
        operators.forEach(op => {
            if (op.status === 'active' && op.working_days && op.working_days.includes(dayOfWeek)) {
                total += Number(op.daily_hours_capacity || 0);
            }
        });
        return total > 0 ? total : 8; // fallback to 8 if no operators configured for that day
    };

    async function handleStatusChange(id: string, newStatus: string) {
        const order = orders.find(o => o.id === id);
        if (!order) return;
        const previousStatus = order.status;

        // Actualización optimista inmediata en UI sin recargar pantalla
        setOrders(prev => prev.map(o => o.id === id ? { ...o, status: newStatus } : o));

        const result = await updateOrderStatus(id, newStatus);
        if (result.success) {
            if (newStatus === 'delivered' && order.customers) {
                const phone = order.customers.phone || '';
                const name = order.customers.full_name?.split(' ')[0] || 'Clienta';
                if (phone) {
                    const message = `¡Hola ${name}! 🌟 En Elena Atelier nos encantó confeccionar tu pedido. ¿Podrías regalarnos 1 minuto para dejarnos 5 estrellas en Google? Nos ayudaría muchísimo a seguir creciendo: https://g.page/r/Cfv2lRZLdYUuEBM/review ¡Disfruta mucho tu prenda!`;
                    if (confirm(`¿Deseas enviar el enlace de reseña por WhatsApp a ${name}?`)) {
                        const cleanPhone = phone.replace(/[^0-9]/g, '');
                        const finalPhone = cleanPhone.startsWith('56') ? cleanPhone : `569${cleanPhone.slice(-8)}`;
                        window.open(`https://wa.me/${finalPhone}?text=${encodeURIComponent(message)}`, '_blank');
                    }
                }
            }
        } else {
            // Revertir si falló en el servidor
            setOrders(prev => prev.map(o => o.id === id ? { ...o, status: previousStatus } : o));
            alert(result.error || "Ocurrió un error al cambiar el estado");
        }
    }

    async function handleAssignOperator(id: string, operatorId: string) {
        const order = orders.find(o => o.id === id);
        if (!order) return;
        const nextOpId = operatorId === 'unassigned' ? null : operatorId;
        const nextOpObj = nextOpId ? operators.find(op => op.id === nextOpId) : null;
        const prevOpId = order.assigned_operator_id;
        const prevOpObj = order.atelier_operators;

        // Actualización optimista instantánea
        setOrders(prev => prev.map(o => o.id === id ? {
            ...o,
            assigned_operator_id: nextOpId,
            atelier_operators: nextOpObj ? { name: nextOpObj.name } : null
        } : o));

        const result = await assignOperatorToOrder(id, nextOpId);
        if (!result.success) {
            setOrders(prev => prev.map(o => o.id === id ? {
                ...o,
                assigned_operator_id: prevOpId,
                atelier_operators: prevOpObj
            } : o));
            alert(result.error || "Ocurrió un error al asignar costurera.");
        }
    }

    async function handleUpdateHours(id: string, hours: number) {
        if (isNaN(hours) || hours < 0.5 || hours > 200) return;
        const order = orders.find(o => o.id === id);
        if (!order || Number(order.estimated_hours) === hours) return;
        const prevHours = order.estimated_hours;

        // Actualización optimista instantánea
        setOrders(prev => prev.map(o => o.id === id ? { ...o, estimated_hours: hours } : o));

        const result = await updateEstimatedHours(id, hours);
        if (!result.success) {
            setOrders(prev => prev.map(o => o.id === id ? { ...o, estimated_hours: prevHours } : o));
        }
    }

    const toggleSelectOrder = (id: string) => {
        setSelectedOrderIds(prev =>
            prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
        );
    };

    const toggleSelectStage = (stageOrderIds: string[]) => {
        const allSelected = stageOrderIds.length > 0 && stageOrderIds.every(id => selectedOrderIds.includes(id));
        if (allSelected) {
            setSelectedOrderIds(prev => prev.filter(id => !stageOrderIds.includes(id)));
        } else {
            setSelectedOrderIds(prev => Array.from(new Set([...prev, ...stageOrderIds])));
        }
    };

    async function handleBulkApply() {
        if (selectedOrderIds.length === 0) return;
        const updates: any = {};
        if (bulkStatus) updates.status = bulkStatus;
        if (bulkOperatorId) updates.assigned_operator_id = bulkOperatorId === 'unassigned' ? null : bulkOperatorId;
        if (bulkHours && !isNaN(parseFloat(bulkHours))) {
            const h = parseFloat(bulkHours);
            if (h >= 0.5 && h <= 200) updates.estimated_hours = h;
        }
        if (Object.keys(updates).length === 0) {
            alert('Selecciona al menos un cambio (Costurera, Etapa o Horas) para aplicar.');
            return;
        }

        setIsBulkSaving(true);
        const targetIds = [...selectedOrderIds];
        const nextOpObj = updates.assigned_operator_id ? operators.find(op => op.id === updates.assigned_operator_id) : null;

        // Actualización optimista en bloque
        setOrders(prev => prev.map(o => {
            if (!targetIds.includes(o.id)) return o;
            return {
                ...o,
                ...(updates.status !== undefined ? { status: updates.status } : {}),
                ...(updates.assigned_operator_id !== undefined ? {
                    assigned_operator_id: updates.assigned_operator_id,
                    atelier_operators: nextOpObj ? { name: nextOpObj.name } : null
                } : {}),
                ...(updates.estimated_hours !== undefined ? { estimated_hours: updates.estimated_hours } : {})
            };
        }));

        const res = await bulkUpdateProductionOrdersAction(targetIds, updates);
        setIsBulkSaving(false);

        if (res.success) {
            setSelectedOrderIds([]);
            setBulkOperatorId('');
            setBulkStatus('');
            setBulkHours('');
        } else {
            alert('Error al aplicar cambios masivos: ' + res.error);
            fetchOrders();
        }
    }

    async function handleDropOnStage(targetStageId: string) {
        setDragOverStage(null);
        if (!draggedOrderId) return;
        const order = orders.find(o => o.id === draggedOrderId);
        setDraggedOrderId(null);
        if (!order || order.status === targetStageId) return;
        await handleStatusChange(order.id, targetStageId);
    }

    // Active orders are anything not delivered or cancelled
    const activeOrders = orders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'cancelado');
    const completedOrders = orders.filter(o => o.status === 'delivered');

    // --- FILTRO DE HORIZONTE TEMPORAL ---
    const isWithinTimeFilter = (order: any) => {
        if (timeFilter === 'all') return true;
        const targetDate = order.production_start_date || order.deadline;
        if (!targetDate) return true;
        const d = new Date(targetDate);
        const today = new Date();
        if (timeFilter === 'week') {
            const endOfWeek = new Date(today);
            endOfWeek.setDate(today.getDate() + (7 - today.getDay()));
            endOfWeek.setHours(23, 59, 59, 999);
            return d <= endOfWeek;
        }
        if (timeFilter === 'month') {
            const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999);
            return d <= endOfMonth;
        }
        return true;
    };

    const filteredActiveOrders = activeOrders.filter(o => 
        (o.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        o.customers?.full_name.toLowerCase().includes(searchTerm.toLowerCase())) &&
        isWithinTimeFilter(o)
    );

    const hiddenCount = activeOrders.filter(o => 
        (o.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        o.customers?.full_name.toLowerCase().includes(searchTerm.toLowerCase())) &&
        !isWithinTimeFilter(o)
    ).length;

    const filteredCompletedOrders = completedOrders.filter(o => 
        o.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        o.customers?.full_name.toLowerCase().includes(searchTerm.toLowerCase())
    );

    // --- CALENDAR HELPER FUNCTIONS ---
    const getDaysInMonth = (date: Date) => {
        const year = date.getFullYear();
        const month = date.getMonth();
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        
        const days = [];
        
        let startDay = firstDay.getDay();
        let prevMonthPadding = startDay === 0 ? 6 : startDay - 1; // Mon is 1, Sun is 0
        
        // Prev month padding
        for (let i = prevMonthPadding; i > 0; i--) {
            const d = new Date(year, month, 1 - i);
            days.push({ date: d, isCurrentMonth: false });
        }
        
        // Current month
        for (let i = 1; i <= lastDay.getDate(); i++) {
            const d = new Date(year, month, i);
            days.push({ date: d, isCurrentMonth: true });
        }
        
        // Next month padding
        const totalDays = days.length;
        const remaining = totalDays % 7 === 0 ? 0 : 7 - (totalDays % 7);
        for (let i = 1; i <= remaining; i++) {
            const d = new Date(year, month + 1, i);
            days.push({ date: d, isCurrentMonth: false });
        }
        
        return days;
    };

    const getDaysInWeek = (date: Date) => {
        const temp = new Date(date);
        const day = temp.getDay();
        const diff = temp.getDate() - day + (day === 0 ? -6 : 1); // Adjust for Mon
        const monday = new Date(temp.setDate(diff));
        
        const days = [];
        for (let i = 0; i < 7; i++) {
            const d = new Date(monday);
            d.setDate(monday.getDate() + i);
            days.push(d);
        }
        return days;
    };

    const getOrdersForDate = (d: Date) => {
        return activeOrders.filter(o => {
            const targetDateStr = o.production_start_date || o.deadline;
            if (!targetDateStr) return false;
            const targetDate = new Date(targetDateStr);
            return targetDate.getFullYear() === d.getFullYear() &&
                   targetDate.getMonth() === d.getMonth() &&
                   targetDate.getDate() === d.getDate();
        });
    };
    const getTasksForDate = (d: Date) => {
        return plannerTasks.filter(pt => {
            if (!pt.task_date) return false;
            // pt.task_date is YYYY-MM-DD
            const [y, m, day] = pt.task_date.split('-').map(Number);
            return y === d.getFullYear() && (m - 1) === d.getMonth() && day === d.getDate();
        });
    };

    const getHoursForDate = (d: Date) => {
        const dateOrders = getOrdersForDate(d);
        const orderHours = dateOrders.reduce((sum, o) => sum + Number(o.estimated_hours || 0), 0);
        const dateTasks = getTasksForDate(d);
        const taskHours = dateTasks.reduce((sum, t) => sum + Number(t.duration_hours || 0), 0);
        return orderHours + taskHours;
    };

    const handlePrevMonth = () => {
        setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1));
    };

    const handleNextMonth = () => {
        setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1));
    };

    const handlePrevWeek = () => {
        const prev = new Date(calendarDate);
        prev.setDate(prev.getDate() - 7);
        setCalendarDate(prev);
    };

    const handleNextWeek = () => {
        const next = new Date(calendarDate);
        next.setDate(next.getDate() + 7);
        setCalendarDate(next);
    };

    const handlePrevDay = () => {
        const prev = new Date(calendarDate);
        prev.setDate(prev.getDate() - 1);
        setCalendarDate(prev);
    };

    const handleNextDay = () => {
        const next = new Date(calendarDate);
        next.setDate(next.getDate() + 1);
        setCalendarDate(next);
    };

    const monthNames = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
    ];

    const weekDaysShort = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

    // --- LIVE BOARD FILTER HELPERS ---
    const isProductionActive = (order: any) => {
        if (order.status === 'delivered') return false;
        if (order.status === 'sewing') return true;
        if (!order.production_start_date || !order.production_end_date) return false;
        const now = new Date();
        const start = new Date(order.production_start_date);
        const end = new Date(order.production_end_date);
        return start <= now && end > now;
    };

    const isDelayed = (order: any) => {
        if (order.status === 'ready' || order.status === 'delivered') return false;
        if (!order.production_end_date) return false;
        return new Date() > new Date(order.production_end_date);
    };

    const isJobOk = (order: any) => {
        if (order.status === 'delivered') return false;
        const hasEnded = order.production_end_date ? new Date() >= new Date(order.production_end_date) : false;
        const isBeforeDelivery = order.final_delivery_date ? new Date() < new Date(order.final_delivery_date) : true;
        return (order.status === 'ready' || order.status === 'finishing' || hasEnded) && isBeforeDelivery;
    };

    const isReadyForDelivery = (order: any) => {
        if (order.status === 'delivered') return false;
        if (!order.final_delivery_date) return false;
        const finalDate = new Date(order.final_delivery_date);
        const today = new Date();
        return finalDate.getFullYear() === today.getFullYear() &&
               finalDate.getMonth() === today.getMonth() &&
               finalDate.getDate() === today.getDate();
    };

    return (
        <div className="min-h-screen bg-brand-sand/10 p-4 md:p-8 pt-20 font-sans text-brand-charcoal">
            <div className="max-w-screen-2xl mx-auto space-y-8">
                
                {forecastData && forecastData.status === 'deficit' && (
                    <div className="bg-red-50 border border-red-200 p-4 rounded-sm flex items-start gap-3 shadow-sm animate-in fade-in slide-in-from-top-2">
                        <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                        <div>
                            <h3 className="text-sm font-bold text-red-800">Alerta Predictiva de Sobrecarga</h3>
                            <p className="text-sm text-red-700 mt-1">{forecastData.recommendation}</p>
                        </div>
                    </div>
                )}

                {/* Header Section */}
                <header className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 border-b border-gray-200 pb-6">
                    <div>
                        <h1 className="font-serif text-3xl md:text-5xl">Gobernanza de Producción</h1>
                        <p className="text-text-secondary mt-1 text-sm">Organización de costura, control de carga diaria de 8 horas e historial del taller.</p>
                    </div>
                    
                    <div className="flex flex-col sm:flex-row gap-4 w-full md:w-auto">
                        {/* Search Input */}
                        <div className="relative flex-grow sm:w-64">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input 
                                type="text" 
                                placeholder={activeTab === 'history' ? "Buscar en historial..." : "Buscar órden o cliente..."} 
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-sm text-sm focus:ring-1 focus:ring-brand-terracotta outline-none bg-white" 
                            />
                        </div>
                        <Link 
                            href="/admin/planificador"
                            className="bg-white border border-gray-200 text-brand-charcoal px-6 py-2.5 text-[10px] uppercase tracking-widest font-bold hover:bg-gray-50 transition-all whitespace-nowrap flex items-center justify-center gap-2"
                        >
                            <Calendar className="w-4 h-4" /> Planificador
                        </Link>
                        <button 
                            onClick={() => setIsGovernanceOpen(true)}
                            className="bg-amber-500 hover:bg-amber-600 text-white px-5 py-2.5 text-[10px] uppercase tracking-widest font-bold transition-all whitespace-nowrap flex items-center justify-center gap-2 shadow-sm"
                        >
                            <Settings className="w-4 h-4" /> Gobernanza del Taller
                        </button>
                        <button 
                            onClick={() => setIsAdding(true)}
                            className="bg-brand-charcoal text-white px-6 py-2.5 text-[10px] uppercase tracking-widest font-bold hover:bg-brand-terracotta transition-all whitespace-nowrap flex items-center justify-center gap-2"
                        >
                            <Plus className="w-4 h-4" /> Nueva Órden
                        </button>
                    </div>
                </header>

                {/* Subpage / Navigation Tabs */}
                <div className="flex border-b border-gray-200 gap-6">
                    <button 
                        onClick={() => { setActiveTab('kanban'); setSearchTerm(''); }}
                        className={`pb-4 text-xs uppercase tracking-widest font-bold border-b-2 transition-all flex items-center gap-2 ${activeTab === 'kanban' ? 'border-brand-terracotta text-brand-charcoal' : 'border-transparent text-gray-400 hover:text-brand-charcoal'}`}
                    >
                        <Scissors className="w-4 h-4" />
                        Tablero Kanban
                    </button>
                    <button 
                        onClick={() => { setActiveTab('calendar'); setSearchTerm(''); }}
                        className={`pb-4 text-xs uppercase tracking-widest font-bold border-b-2 transition-all flex items-center gap-2 ${activeTab === 'calendar' ? 'border-brand-terracotta text-brand-charcoal' : 'border-transparent text-gray-400 hover:text-brand-charcoal'}`}
                    >
                        <Calendar className="w-4 h-4" />
                        Calendario de Producción
                    </button>
                    <button 
                        onClick={() => { setActiveTab('history'); setSearchTerm(''); }}
                        className={`pb-4 text-xs uppercase tracking-widest font-bold border-b-2 transition-all flex items-center gap-2 ${activeTab === 'history' ? 'border-brand-terracotta text-brand-charcoal' : 'border-transparent text-gray-400 hover:text-brand-charcoal'}`}
                    >
                        <History className="w-4 h-4" />
                        Historial de Confecciones
                    </button>
                    <button 
                        onClick={() => { setActiveTab('forecast'); setSearchTerm(''); }}
                        className={`pb-4 text-xs uppercase tracking-widest font-bold border-b-2 transition-all flex items-center gap-2 ${activeTab === 'forecast' ? 'border-brand-terracotta text-brand-charcoal' : 'border-transparent text-gray-400 hover:text-brand-charcoal'}`}
                    >
                        <BarChart2 className="w-4 h-4" />
                        Analíticas y Rendimiento
                    </button>
                    <button 
                        onClick={() => { setActiveTab('kpis'); setSearchTerm(''); }}
                        className={`pb-4 text-xs uppercase tracking-widest font-bold border-b-2 transition-all flex items-center gap-2 ${activeTab === 'kpis' ? 'border-brand-terracotta text-brand-charcoal' : 'border-transparent text-gray-400 hover:text-brand-charcoal'}`}
                    >
                        <DollarSign className="w-4 h-4" />
                        KPIs Financieros y Rankings
                    </button>
                </div>

                {loading ? (
                    <div className="h-96 flex items-center justify-center">
                        <Loader2 className="w-10 h-10 animate-spin text-brand-terracotta" />
                    </div>
                ) : (
                    <>
                        {/* TAB 1: KANBAN BOARD */}
                        {activeTab === 'kanban' && (
                            <>
                            {/* Filtro de horizonte temporal */}
                            <div className="flex items-center gap-3 mb-4 bg-white/60 border border-gray-200 p-3 rounded-sm shadow-sm">
                                <Filter className="w-4 h-4 text-gray-400 shrink-0" />
                                <span className="text-[9px] uppercase tracking-widest font-bold text-gray-500 hidden md:inline">Horizonte:</span>
                                <div className="flex gap-2">
                                    {[
                                        { key: 'week' as const, label: 'Esta Semana' },
                                        { key: 'month' as const, label: 'Este Mes' },
                                        { key: 'all' as const, label: 'Todo' }
                                    ].map(f => (
                                        <button
                                            key={f.key}
                                            onClick={() => setTimeFilter(f.key)}
                                            className={`px-4 py-1.5 text-[9px] uppercase tracking-widest font-bold rounded-sm border transition-all ${
                                                timeFilter === f.key
                                                    ? 'bg-brand-charcoal text-white border-brand-charcoal shadow-sm'
                                                    : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400 hover:text-gray-600'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                                {hiddenCount > 0 && timeFilter !== 'all' && (
                                    <span className="text-[9px] text-gray-400 ml-auto hidden md:inline">
                                        {hiddenCount} trabajo{hiddenCount !== 1 ? 's' : ''} futuro{hiddenCount !== 1 ? 's' : ''} oculto{hiddenCount !== 1 ? 's' : ''}
                                    </span>
                                )}
                            </div>
                            <div className="flex overflow-x-auto snap-x md:grid md:grid-cols-5 gap-6 h-[700px] pb-4">
                                {stages.map(stage => {
                                    const normalizeStage = (status: string) => {
                                        if (status === 'pending' || status === 'pendiente') return 'draft';
                                        if (status === 'in_progress' || status === 'cutting' || status === 'en_produccion') return 'sewing';
                                        if (stages.some(s => s.id === status)) return status;
                                        return 'draft';
                                    };
                                    const stageOrders = filteredActiveOrders.filter(o => normalizeStage(o.status) === stage.id);
                                    const stageOrderIds = stageOrders.map(o => o.id);
                                    const allStageSelected = stageOrderIds.length > 0 && stageOrderIds.every(id => selectedOrderIds.includes(id));
                                    return (
                                        <div
                                            key={stage.id}
                                            onDragOver={(e) => { e.preventDefault(); setDragOverStage(stage.id); }}
                                            onDragLeave={() => setDragOverStage(null)}
                                            onDrop={() => handleDropOnStage(stage.id)}
                                            className={`min-w-[300px] md:min-w-0 snap-center p-4 border flex flex-col rounded-sm transition-colors ${
                                                dragOverStage === stage.id ? 'bg-amber-50/70 border-amber-400' : 'bg-white/40 border-gray-100'
                                            }`}
                                        >
                                            <div className="flex justify-between items-center mb-6 border-b border-gray-200 pb-2">
                                                <div className="flex items-center gap-2">
                                                    {stageOrders.length > 0 && (
                                                        <input
                                                            type="checkbox"
                                                            checked={allStageSelected}
                                                            onChange={() => toggleSelectStage(stageOrderIds)}
                                                            title="Seleccionar todas en esta columna"
                                                            className="w-3.5 h-3.5 accent-brand-terracotta cursor-pointer"
                                                        />
                                                    )}
                                                    <h3 className="font-serif text-lg">{stage.label}</h3>
                                                </div>
                                                <span className="text-[10px] bg-white px-2 py-1 border border-gray-100 rounded-full font-bold">
                                                    {stageOrders.length}
                                                </span>
                                            </div>

                                            <div className="space-y-4 flex-1 overflow-y-auto pr-1 custom-scrollbar">
                                                {stageOrders.map(order => {
                                                    const isSelected = selectedOrderIds.includes(order.id);
                                                    return (
                                                    <div
                                                        key={order.id}
                                                        draggable
                                                        onDragStart={() => setDraggedOrderId(order.id)}
                                                        onDragEnd={() => { setDraggedOrderId(null); setDragOverStage(null); }}
                                                        className={`bg-white p-6 shadow-sm border transition-all group cursor-grab active:cursor-grabbing ${
                                                            isSelected ? 'border-brand-terracotta ring-1 ring-brand-terracotta bg-amber-50/20' : 'border-gray-100 hover:border-brand-terracotta'
                                                        }`}
                                                    >
                                                        <div className="flex justify-between items-start mb-3">
                                                            <div className="flex items-center gap-2">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isSelected}
                                                                    onChange={() => toggleSelectOrder(order.id)}
                                                                    className="w-3.5 h-3.5 accent-brand-terracotta cursor-pointer"
                                                                />
                                                                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">#{order.id.slice(0, 8)}</span>
                                                            </div>
                                                            <select 
                                                                onChange={(e) => handleStatusChange(order.id, e.target.value)}
                                                                className="text-[8px] uppercase tracking-widest font-bold bg-gray-50 border-none outline-none focus:ring-0 cursor-pointer p-1"
                                                                value={order.status}
                                                            >
                                                                {stages.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                                                                <option value="delivered">Entregado ✔</option>
                                                            </select>
                                                        </div>
                                                        <h4 className="font-serif text-sm mb-1">{order.description}</h4>
                                                        <div className="text-xs text-text-secondary mb-2 flex flex-col gap-1.5">
                                                            <div className="flex items-center gap-1">
                                                                <User className="w-3.5 h-3.5 text-gray-400" /> {order.customers?.full_name || 'Sin cliente'}
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <span className={`text-[8px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded-sm ${order.payment_status === 'completed' || order.payment_status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                                                    {order.payment_status === 'completed' || order.payment_status === 'paid' ? 'Pagado' : 'Pendiente'}
                                                                </span>
                                                                {(order.payment_status === 'completed' || order.payment_status === 'paid') && order.status === 'scheduled' && (
                                                                    <span className="text-[8px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded-sm bg-red-100 text-red-700 animate-pulse border border-red-200">
                                                                        Presupuesto aceptado debe ser confirmado
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="mb-3 text-[10px] flex items-center gap-1">
                                                            <select 
                                                                value={order.assigned_operator_id || 'unassigned'}
                                                                onChange={(e) => handleAssignOperator(order.id, e.target.value)}
                                                                className={`px-2 py-0.5 rounded-sm font-semibold border focus:ring-0 outline-none cursor-pointer ${order.assigned_operator_id ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200 animate-pulse'}`}
                                                            >
                                                                <option value="unassigned">⚠ Sin Costurera</option>
                                                                {operators.filter(op => op.status === 'active').map(op => (
                                                                    <option key={op.id} value={op.id}>👤 {op.name}</option>
                                                                ))}
                                                            </select>
                                                        </div>

                                                        {/* Hour / Workload Indicator in Card — EDITABLE */}
                                                        <div className="bg-brand-sand/30 text-[9px] font-bold uppercase tracking-wider text-brand-charcoal py-1 px-2.5 rounded-full inline-flex items-center gap-1 mb-4">
                                                            <Clock className="w-3 h-3" />
                                                            Tiempo:
                                                            <input
                                                                type="number"
                                                                min="0.5"
                                                                max="200"
                                                                step="0.5"
                                                                defaultValue={order.estimated_hours || 1}
                                                                onBlur={(e) => handleUpdateHours(order.id, parseFloat(e.target.value))}
                                                                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                                                className="w-10 bg-transparent border-b border-brand-charcoal/30 text-center font-bold outline-none focus:border-brand-terracotta mx-0.5"
                                                            />
                                                            {Number(order.estimated_hours) === 1 ? 'hora' : 'horas'}
                                                        </div>

                                                        <div className="flex justify-between items-center pt-3 border-t border-gray-50">
                                                            <div className="flex items-center gap-1 text-[10px] text-gray-400">
                                                                <Calendar className="w-3 h-3" />
                                                                {order.deadline ? new Date(order.deadline).toLocaleDateString('es-CL') : 'Sin fecha'}
                                                            </div>
                                                            <div className="w-6 h-6 rounded-full bg-brand-sand border border-white flex items-center justify-center text-[8px] font-bold text-brand-terracotta">
                                                                {order.customers?.full_name ? order.customers.full_name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() : 'EC'}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    );
                                                })}

                                                <button 
                                                    onClick={() => setIsAdding(true)}
                                                    className="w-full border-2 border-dashed border-gray-200 py-6 text-gray-300 hover:border-brand-terracotta hover:text-brand-terracotta transition-all text-[10px] uppercase tracking-widest font-bold flex items-center justify-center gap-2 rounded-sm mt-4"
                                                >
                                                    <Plus className="w-4 h-4" />
                                                    Mover / Añadir
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {selectedOrderIds.length > 0 && (
                                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-brand-charcoal text-white px-5 py-3.5 rounded-lg shadow-2xl border border-white/10 flex flex-wrap items-center gap-3 max-w-4xl w-[95%] md:w-auto">
                                    <span className="text-xs font-bold uppercase tracking-wider bg-amber-500 text-white px-2.5 py-1 rounded-full">
                                        {selectedOrderIds.length} seleccionada{selectedOrderIds.length !== 1 ? 's' : ''}
                                    </span>

                                    <select
                                        value={bulkOperatorId}
                                        onChange={(e) => setBulkOperatorId(e.target.value)}
                                        className="bg-white/10 text-white text-xs px-3 py-1.5 rounded border border-white/20 outline-none cursor-pointer"
                                    >
                                        <option value="" className="text-black">Costurera (sin cambio)</option>
                                        <option value="unassigned" className="text-black">Sin Costurera</option>
                                        {operators.filter(op => op.status === 'active').map(op => (
                                            <option key={op.id} value={op.id} className="text-black">{op.name}</option>
                                        ))}
                                    </select>

                                    <select
                                        value={bulkStatus}
                                        onChange={(e) => setBulkStatus(e.target.value)}
                                        className="bg-white/10 text-white text-xs px-3 py-1.5 rounded border border-white/20 outline-none cursor-pointer"
                                    >
                                        <option value="" className="text-black">Etapa (sin cambio)</option>
                                        {stages.map(s => (
                                            <option key={s.id} value={s.id} className="text-black">{s.label}</option>
                                        ))}
                                        <option value="delivered" className="text-black">Entregado ✔</option>
                                    </select>

                                    <input
                                        type="number"
                                        min="0.5"
                                        max="200"
                                        step="0.5"
                                        placeholder="Horas"
                                        value={bulkHours}
                                        onChange={(e) => setBulkHours(e.target.value)}
                                        className="w-20 bg-white/10 text-white placeholder:text-white/50 text-xs px-2.5 py-1.5 rounded border border-white/20 outline-none"
                                    />

                                    <button
                                        onClick={handleBulkApply}
                                        disabled={isBulkSaving}
                                        className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-[10px] font-bold uppercase tracking-widest px-4 py-2 rounded transition-colors cursor-pointer"
                                    >
                                        {isBulkSaving ? 'Aplicando...' : 'Aplicar a Todas'}
                                    </button>

                                    <button
                                        onClick={() => setSelectedOrderIds([])}
                                        className="text-white/60 hover:text-white text-xs px-2 py-1 cursor-pointer"
                                        title="Limpiar selección"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            )}
                            </>
                        )}

                        {/* TAB 4: PREDICCIONES DE CARGA */}
                        {activeTab === 'forecast' && forecastData && (
                            <div className="bg-white border border-gray-100 p-6 md:p-8 rounded-sm space-y-8 animate-in fade-in">
                                <div className="border-b border-gray-100 pb-4">
                                    <h2 className="font-serif text-2xl">Inteligencia Predictiva de Fuerza Laboral</h2>
                                    <p className="text-gray-500 text-sm mt-1">Análisis de la demanda y capacidad operativa para los próximos 30 días.</p>
                                </div>
                                
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="space-y-6">
                                        <h3 className="text-xs uppercase tracking-widest font-bold text-gray-400 border-b border-gray-100 pb-2">Estado Actual (Próximos 7 Días)</h3>
                                        
                                        <div className={`p-6 rounded-sm border ${
                                            forecastData.status === 'deficit' ? 'bg-red-50 border-red-200' :
                                            forecastData.status === 'surplus' ? 'bg-emerald-50 border-emerald-200' :
                                            'bg-brand-sand/10 border-brand-sand/30'
                                        }`}>
                                            <div className="flex items-center gap-4 mb-4">
                                                {forecastData.status === 'deficit' ? <AlertCircle className="w-8 h-8 text-red-500" /> :
                                                 forecastData.status === 'surplus' ? <Scissors className="w-8 h-8 text-emerald-500" /> :
                                                 <CheckCircle className="w-8 h-8 text-brand-terracotta" />}
                                                <div>
                                                    <h4 className={`text-lg font-bold ${
                                                        forecastData.status === 'deficit' ? 'text-red-800' :
                                                        forecastData.status === 'surplus' ? 'text-emerald-800' :
                                                        'text-brand-charcoal'
                                                    }`}>
                                                        {forecastData.status === 'deficit' ? 'Déficit Crítico de Personal' :
                                                         forecastData.status === 'surplus' ? 'Capacidad Ociosa Detectada' :
                                                         'Fuerza Laboral Óptima'}
                                                    </h4>
                                                </div>
                                            </div>
                                            <p className={`text-sm ${
                                                forecastData.status === 'deficit' ? 'text-red-700' :
                                                forecastData.status === 'surplus' ? 'text-emerald-700' :
                                                'text-gray-700'
                                            }`}>
                                                {forecastData.recommendation}
                                            </p>
                                        </div>

                                        <div className="bg-gray-50 p-4 border border-gray-100 rounded-sm">
                                            <h4 className="text-xs font-bold uppercase tracking-widest text-brand-charcoal mb-4">Métricas Base</h4>
                                            <div className="space-y-3">
                                                <div className="flex justify-between items-center text-sm">
                                                    <span className="text-gray-500">Operarias Activas</span>
                                                    <span className="font-bold text-brand-charcoal">{forecastData.metrics.activeOpCount}</span>
                                                </div>
                                                <div className="flex justify-between items-center text-sm">
                                                    <span className="text-gray-500">Capacidad Total Semanal</span>
                                                    <span className="font-bold text-brand-charcoal">{forecastData.metrics.weeklyCapacity} hrs</span>
                                                </div>
                                                <div className="flex justify-between items-center text-sm">
                                                    <span className="text-gray-500">Carga Requerida Semanal</span>
                                                    <span className="font-bold text-brand-charcoal">{forecastData.metrics.hoursNext7} hrs</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <div className="space-y-6">
                                        <h3 className="text-xs uppercase tracking-widest font-bold text-gray-400 border-b border-gray-100 pb-2">Proyección Mensual (30 Días)</h3>
                                        
                                        <div className="bg-white border border-gray-100 p-6 rounded-sm space-y-6">
                                            <div>
                                                <div className="flex justify-between items-end mb-2">
                                                    <span className="text-sm font-bold text-gray-500">Demanda (Carga Asignada)</span>
                                                    <span className="text-xl font-bold text-brand-terracotta">{forecastData.metrics.hoursNext30} hrs</span>
                                                </div>
                                                <div className="w-full bg-gray-100 rounded-full h-2">
                                                    <div className="bg-brand-terracotta h-2 rounded-full" style={{ width: `${Math.min(100, (forecastData.metrics.hoursNext30 / Math.max(1, forecastData.metrics.monthlyCapacity)) * 100)}%` }}></div>
                                                </div>
                                            </div>
                                            
                                            <div>
                                                <div className="flex justify-between items-end mb-2">
                                                    <span className="text-sm font-bold text-gray-600">Oferta (Capacidad Instalada)</span>
                                                    <span className="text-xl font-bold text-amber-700">{forecastData.metrics.monthlyCapacity} hrs</span>
                                                </div>
                                                <div className="w-full bg-gray-100 rounded-full h-2">
                                                    <div className="bg-amber-500 h-2 rounded-full" style={{ width: '100%' }}></div>
                                                </div>
                                            </div>
                                            
                                            <div className="pt-4 border-t border-gray-100">
                                                <p className="text-xs text-gray-500 italic">
                                                    El modelo asume que las operarias actuales mantendrán su capacidad diaria durante todo el mes. Si la demanda (roja) supera la oferta (dorada), empezarás a tener retrasos en las entregas.
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                
                                {/* NUEVO: Rendimiento Histórico */}
                                {performanceData && (
                                    <div className="pt-8 border-t border-gray-100">
                                        <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end gap-4 mb-6">
                                            <div>
                                                <h3 className="text-xl font-serif text-brand-charcoal">Rendimiento del Equipo</h3>
                                                <p className="text-sm text-gray-500 mt-1">Producción, horas y prendas terminadas por costurera según el período seleccionado.</p>
                                                <div className="flex flex-wrap items-center gap-1.5 mt-3">
                                                    {([
                                                        { id: 'current_month', label: 'Este Mes' },
                                                        { id: 'prev_month', label: 'Mes Anterior' },
                                                        { id: 'last_3_months', label: 'Últimos 3 Meses' },
                                                        { id: 'all', label: 'Histórico Total' },
                                                    ] as const).map((opt) => (
                                                        <button
                                                            key={opt.id}
                                                            type="button"
                                                            onClick={() => handlePerfPeriodChange(opt.id)}
                                                            disabled={perfLoading}
                                                            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                                                                perfPeriod === opt.id
                                                                    ? 'bg-brand-charcoal text-white border-brand-charcoal'
                                                                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                                                            } ${perfLoading ? 'opacity-60 cursor-wait' : ''}`}
                                                        >
                                                            {opt.label}
                                                        </button>
                                                    ))}
                                                    {perfLoading && <Loader2 className="w-4 h-4 animate-spin text-gray-400 ml-1" />}
                                                </div>
                                            </div>
                                            <div className="text-left lg:text-right">
                                                <p className="text-[11px] uppercase font-bold text-gray-500">Producción Terminada / En Proceso</p>
                                                <p className="text-lg font-bold text-brand-charcoal tabular-nums">
                                                    ${Number(performanceData.totalRevenue || 0).toLocaleString('es-CL')}
                                                    <span className="text-sm font-medium text-amber-700 ml-2">
                                                        + ${Number(performanceData.inProgressRevenue || 0).toLocaleString('es-CL')} en taller ({performanceData.inProgressTasks || 0})
                                                    </span>
                                                </p>
                                                <p className="text-xs text-gray-500 tabular-nums">
                                                    Total período: ${(Number(performanceData.totalRevenue || 0) + Number(performanceData.inProgressRevenue || 0)).toLocaleString('es-CL')} · Media: {performanceData.avgHours} hrs / {performanceData.avgTasks} tareas
                                                </p>
                                            </div>
                                        </div>
                                        
                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                            {performanceData.list.map((op: any) => (
                                                <div key={op.id} className="bg-white border border-gray-200 p-6 rounded-sm hover:shadow-md transition-shadow relative overflow-hidden">
                                                    <div className={`absolute top-0 left-0 w-1 h-full ${
                                                        op.performance_index >= 15 ? 'bg-emerald-500' :
                                                        op.performance_index <= -15 ? 'bg-red-500' :
                                                        'bg-amber-500'
                                                    }`} />
                                                    
                                                    <div className="flex justify-between items-start mb-4">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <h4 className="font-bold text-brand-charcoal truncate">{op.name}</h4>
                                                            {op.status !== 'active' && (
                                                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 shrink-0">
                                                                    Inactiva
                                                                </span>
                                                            )}
                                                        </div>
                                                        <span className={`text-xs font-bold px-2 py-1 rounded-full ${
                                                            op.performance_index > 0 ? 'bg-emerald-50 text-emerald-700' :
                                                            op.performance_index < 0 ? 'bg-red-50 text-red-700' :
                                                            'bg-gray-100 text-gray-600'
                                                        }`}>
                                                            {op.performance_index > 0 ? '+' : ''}{op.performance_index}%
                                                        </span>
                                                    </div>
                                                    
                                                    <div className="space-y-3">
                                                        <div className="bg-emerald-50/70 border border-emerald-200/80 rounded p-3 flex items-center justify-between">
                                                            <span className="text-xs font-semibold text-emerald-900">Producción Total</span>
                                                            <span className="text-lg font-bold text-emerald-700 tabular-nums">
                                                                ${Number(op.total_revenue || 0).toLocaleString('es-CL')}
                                                            </span>
                                                        </div>

                                                        <div>
                                                            <div className="flex justify-between text-sm mb-1">
                                                                <span className="text-gray-600">Horas Producidas</span>
                                                                <span className="font-bold">{Number(op.total_hours || 0).toFixed(1)} hrs</span>
                                                            </div>
                                                            <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden">
                                                                <div className={`h-full rounded-full ${
                                                                    op.performance_index >= 15 ? 'bg-emerald-500' :
                                                                    op.performance_index <= -15 ? 'bg-red-500' :
                                                                    'bg-amber-500'
                                                                }`} style={{ width: `${Math.min(100, (op.total_hours / Math.max(1, performanceData.avgHours)) * 50)}%` }} />
                                                            </div>
                                                        </div>
                                                        
                                                        <div className="flex justify-between text-sm border-t border-gray-100 pt-2">
                                                            <span className="text-gray-600">Prendas Terminadas</span>
                                                            <span className="font-bold">{op.total_tasks}</span>
                                                        </div>

                                                        <div className="flex justify-between text-sm border-t border-gray-100 pt-2">
                                                            <span className="text-gray-600">Valor Promedio / Hora</span>
                                                            <span className="font-bold tabular-nums">${Number(op.revenue_per_hour || 0).toLocaleString('es-CL')}/hr</span>
                                                        </div>
                                                        
                                                        <p className="text-xs text-gray-600 bg-gray-50 p-2 rounded italic">
                                                            {op.insight}
                                                        </p>

                                                        {op.jobs && op.jobs.length > 0 && (
                                                            <div className="border-t border-gray-100 pt-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setExpandedPerfOpId(expandedPerfOpId === op.id ? null : op.id)}
                                                                    className="w-full flex items-center justify-between text-xs font-semibold text-brand-charcoal hover:text-emerald-700 py-1 transition-colors"
                                                                >
                                                                    <span>Ver prendas ({op.jobs.length})</span>
                                                                    {expandedPerfOpId === op.id ? (
                                                                        <ChevronUp className="w-4 h-4" />
                                                                    ) : (
                                                                        <ChevronDown className="w-4 h-4" />
                                                                    )}
                                                                </button>

                                                                {expandedPerfOpId === op.id && (
                                                                    <div className="mt-2 space-y-2">
                                                                        {operators.length > 0 && (
                                                                            <div className="flex items-center justify-between gap-2 bg-amber-50/80 border border-amber-200/80 rounded px-2.5 py-1.5">
                                                                                <span className="text-[11px] font-medium text-amber-900">Mover todas a:</span>
                                                                                <select
                                                                                    defaultValue=""
                                                                                    disabled={reassigningPerfId === op.id}
                                                                                    onChange={(e) => {
                                                                                        const val = e.target.value;
                                                                                        e.target.value = '';
                                                                                        if (val) handleBulkReassignPerfOp(op, val);
                                                                                    }}
                                                                                    className="text-[11px] bg-white border border-amber-300 rounded px-2 py-1 text-gray-800 max-w-[160px]"
                                                                                >
                                                                                    <option value="">Elegir costurera...</option>
                                                                                    {operators
                                                                                        .filter((o: any) => o.id !== op.id)
                                                                                        .map((o: any) => (
                                                                                            <option key={o.id} value={o.id}>{o.name}</option>
                                                                                        ))}
                                                                                </select>
                                                                            </div>
                                                                        )}
                                                                        <div className="max-h-64 overflow-y-auto divide-y divide-gray-100 border border-gray-100 rounded bg-gray-50/50">
                                                                            {op.jobs.map((job: any) => (
                                                                                <div key={job.id} className="p-2 text-xs space-y-1">
                                                                                    <div className="flex items-start justify-between gap-2">
                                                                                        <div className="min-w-0">
                                                                                            <p className="font-medium text-gray-800 truncate">{job.description}</p>
                                                                                            <p className="text-[11px] text-gray-500 truncate">
                                                                                                {job.customerName} · {job.date || 'Sin fecha'} · {job.hours} hrs
                                                                                            </p>
                                                                                        </div>
                                                                                        <span className="font-bold text-emerald-700 tabular-nums shrink-0">
                                                                                            ${Number(job.price || 0).toLocaleString('es-CL')}
                                                                                        </span>
                                                                                    </div>
                                                                                    {operators.length > 0 && (
                                                                                        <div className="flex items-center justify-end gap-1.5">
                                                                                            <span className="text-[10px] text-gray-400">Realizó:</span>
                                                                                            <select
                                                                                                value={op.id === 'unassigned' ? '' : op.id}
                                                                                                disabled={reassigningPerfId === job.id || reassigningPerfId === op.id}
                                                                                                onChange={(e) => handleReassignPerfJob(job.id, e.target.value)}
                                                                                                className="text-[11px] bg-white border border-gray-200 rounded px-1.5 py-0.5 text-gray-700 max-w-[150px]"
                                                                                            >
                                                                                                {op.id === 'unassigned' && <option value="">Sin asignar</option>}
                                                                                                {op.status !== 'active' && op.id !== 'unassigned' && (
                                                                                                    <option value={op.id}>{op.name} (Inactiva)</option>
                                                                                                )}
                                                                                                {operators.map((o: any) => (
                                                                                                    <option key={o.id} value={o.id}>{o.name}</option>
                                                                                                ))}
                                                                                            </select>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* NUEVO TAB: KPIs FINANCIEROS Y RANKINGS */}
                        {activeTab === 'kpis' && dashboardData && (
                            <div className="space-y-8 animate-in fade-in">
                                {/* Global Overview Section (Real KPIs) */}
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-8">
                                    <div className="bg-white p-6 rounded-sm border border-gray-100 shadow-sm flex flex-col justify-between">
                                        <p className="text-[10px] uppercase text-gray-400 tracking-widest mb-2 font-bold">Ventas del Mes</p>
                                        <div className="flex items-baseline gap-2">
                                            <p className="text-3xl font-serif text-brand-charcoal">
                                                ${dashboardData.kpis.salesThisMonth.toLocaleString('es-CL')}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="bg-white p-6 rounded-sm border border-gray-100 shadow-sm flex flex-col justify-between">
                                        <p className="text-[10px] uppercase text-gray-400 tracking-widest mb-2 font-bold">Órdenes Activas</p>
                                        <div className="flex items-baseline gap-2">
                                            <p className="text-3xl font-serif text-brand-charcoal">
                                                {dashboardData.kpis.activeOrdersCount}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="bg-white p-6 rounded-sm border border-gray-100 shadow-sm flex flex-col justify-between">
                                        <p className="text-[10px] uppercase text-gray-400 tracking-widest mb-2 font-bold">Ticket Promedio</p>
                                        <div className="flex items-baseline gap-2">
                                            <p className="text-3xl font-serif text-brand-charcoal">
                                                ${dashboardData.kpis.avgTicket.toLocaleString('es-CL')}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="bg-white p-6 rounded-sm border border-gray-100 shadow-sm flex flex-col justify-between">
                                        <p className="text-[10px] uppercase text-gray-400 tracking-widest mb-2 font-bold">Salud del Taller</p>
                                        <div className="flex items-baseline gap-2">
                                            <p className="text-3xl font-serif text-brand-charcoal">
                                                Óptimo
                                            </p>
                                            <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full flex items-center gap-1">
                                                <ShieldCheck className="w-3 h-3" /> OK
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {/* Rankings Section */}
                                <div className="grid md:grid-cols-2 gap-8">
                                    {/* Top Productos Más Vendidos */}
                                    <div className="bg-white border border-gray-100 rounded-sm p-6 shadow-sm">
                                        <div className="flex items-center gap-2 mb-6">
                                            <Award className="w-5 h-5 text-brand-terracotta" />
                                            <h3 className="font-serif text-xl text-brand-charcoal">Top 5 Más Vendidos</h3>
                                        </div>
                                        <div className="space-y-4">
                                            {dashboardData.topProducts.map((p: any, i: number) => (
                                                <div key={i} className="flex justify-between items-center border-b border-gray-50 pb-3 last:border-0 last:pb-0">
                                                    <div className="flex items-center gap-3">
                                                        <span className="text-xs font-bold text-gray-400">#{i + 1}</span>
                                                        <span className="text-sm font-medium text-brand-charcoal">{p.name}</span>
                                                    </div>
                                                    <span className="text-xs font-bold text-brand-terracotta bg-brand-sand/20 px-2 py-1 rounded-sm">
                                                        {p.count} ventas
                                                    </span>
                                                </div>
                                            ))}
                                            {dashboardData.topProducts.length === 0 && (
                                                <p className="text-sm text-gray-500 italic">No hay suficientes datos de ventas aún.</p>
                                            )}
                                        </div>
                                    </div>

                                    {/* Top Productos con Mejor Margen */}
                                    <div className="bg-white border border-gray-100 rounded-sm p-6 shadow-sm">
                                        <div className="flex items-center gap-2 mb-6">
                                            <PieChart className="w-5 h-5 text-emerald-600" />
                                            <h3 className="font-serif text-xl text-brand-charcoal">Top 5 Mejor Margen</h3>
                                        </div>
                                        <div className="space-y-4">
                                            {dashboardData.bestMarginProducts.map((p: any, i: number) => (
                                                <div key={i} className="flex justify-between items-center border-b border-gray-50 pb-3 last:border-0 last:pb-0">
                                                    <div className="flex items-center gap-3">
                                                        <span className="text-xs font-bold text-gray-400">#{i + 1}</span>
                                                        <span className="text-sm font-medium text-brand-charcoal">{p.name}</span>
                                                    </div>
                                                    <div className="text-right">
                                                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-sm">
                                                            {p.marginPct}% Margen
                                                        </span>
                                                        <p className="text-[10px] text-gray-400 mt-1">+${p.marginValue.toLocaleString('es-CL')} netos</p>
                                                    </div>
                                                </div>
                                            ))}
                                            {dashboardData.bestMarginProducts.length === 0 && (
                                                <p className="text-sm text-gray-500 italic">No hay suficientes productos en catálogo aún.</p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* TAB 2: SCHEDULING CALENDAR */}
                        {activeTab === 'calendar' && (
                            <div className="bg-white border border-gray-100 p-6 md:p-8 rounded-sm space-y-6">
                                
                                {/* Calendar Header Navigation */}
                                <div className="flex flex-col sm:flex-row justify-between items-center gap-4 border-b border-gray-100 pb-6">
                                    <div className="flex items-center gap-4">
                                        <div className="flex border border-gray-200 rounded-sm overflow-hidden">
                                            <button 
                                                onClick={() => {
                                                    if (calendarView === 'monthly') handlePrevMonth();
                                                    else if (calendarView === 'weekly') handlePrevWeek();
                                                    else handlePrevDay();
                                                }}
                                                className="p-2.5 hover:bg-gray-50 border-r border-gray-200 transition-colors"
                                            >
                                                <ChevronLeft className="w-4 h-4" />
                                            </button>
                                            <button 
                                                onClick={() => {
                                                    if (calendarView === 'monthly') handleNextMonth();
                                                    else if (calendarView === 'weekly') handleNextWeek();
                                                    else handleNextDay();
                                                }}
                                                className="p-2.5 hover:bg-gray-50 transition-colors"
                                            >
                                                <ChevronRight className="w-4 h-4" />
                                            </button>
                                        </div>
                                        
                                        <h2 className="font-serif text-2xl">
                                            {calendarView === 'monthly' && `${monthNames[calendarDate.getMonth()]} ${calendarDate.getFullYear()}`}
                                            {calendarView === 'weekly' && `Semana del ${getDaysInWeek(calendarDate)[0].getDate()} de ${monthNames[getDaysInWeek(calendarDate)[0].getMonth()]}`}
                                            {calendarView === 'daily' && `${calendarDate.getDate()} de ${monthNames[calendarDate.getMonth()]} ${calendarDate.getFullYear()}`}
                                        </h2>
                                    </div>

                                    {/* Toggle Calendar View */}
                                    <div className="flex border border-gray-200 rounded-sm overflow-hidden text-[9px] uppercase tracking-widest font-bold">
                                        <button 
                                            onClick={() => setCalendarView('monthly')}
                                            className={`px-4 py-2 border-r border-gray-200 transition-colors ${calendarView === 'monthly' ? 'bg-brand-charcoal text-white' : 'hover:bg-gray-50'}`}
                                        >
                                            Mes
                                        </button>
                                        <button 
                                            onClick={() => setCalendarView('weekly')}
                                            className={`px-4 py-2 border-r border-gray-200 transition-colors ${calendarView === 'weekly' ? 'bg-brand-charcoal text-white' : 'hover:bg-gray-50'}`}
                                        >
                                            Semana
                                        </button>
                                        <button 
                                            onClick={() => setCalendarView('daily')}
                                            className={`px-4 py-2 transition-colors ${calendarView === 'daily' ? 'bg-brand-charcoal text-white' : 'hover:bg-gray-50'}`}
                                        >
                                            Día
                                        </button>
                                    </div>
                                </div>

                                {/* VIEW A: MONTHLY GRID */}
                                {calendarView === 'monthly' && (
                                    <div className="space-y-2">
                                        <div 
                                            className="text-center text-[10px] uppercase tracking-widest font-bold text-gray-400 py-2 border-b border-gray-50"
                                            style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '8px' }}
                                        >
                                            {weekDaysShort.map(d => <span key={d}>{d}</span>)}
                                        </div>
                                        <div 
                                            style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '8px' }}
                                        >
                                            {getDaysInMonth(calendarDate).map(({ date, isCurrentMonth }, idx) => {
                                                const dateOrders = getOrdersForDate(date);
                                                const totalHours = getHoursForDate(date);
                                                const dailyCapacity = getDailyCapacity(date);
                                                const isToday = new Date().toDateString() === date.toDateString();
                                                
                                                return (
                                                    <div 
                                                        key={idx}
                                                        onClick={() => {
                                                            setCalendarDate(date);
                                                            setCalendarView('daily');
                                                        }}
                                                        className={`min-h-[100px] border p-2 flex flex-col rounded-sm transition-all cursor-pointer ${
                                                            isCurrentMonth ? 'bg-white border-gray-200' : 'bg-gray-50/50 border-gray-100 text-gray-400'
                                                        } ${isToday ? 'ring-1 ring-brand-terracotta' : ''} hover:border-brand-terracotta hover:shadow-sm`}
                                                    >
                                                        <div className="flex justify-between items-center mb-1">
                                                            <span className={`text-[10px] font-bold ${isToday ? 'bg-brand-terracotta text-white px-1.5 py-0.5 rounded-full' : ''}`}>
                                                                {date.getDate()}
                                                            </span>
                                                            
                                                            {/* Hour/Limit indicator */}
                                                            {totalHours > 0 && (
                                                                <span className={`text-[8px] px-1.5 py-0.5 font-bold rounded-sm ${
                                                                    totalHours <= dailyCapacity * 0.6 ? 'bg-green-50 text-green-700 border border-green-150' :
                                                                    totalHours <= dailyCapacity ? 'bg-amber-50 text-amber-700 border border-amber-150' :
                                                                    'bg-rose-50 text-rose-700 border border-rose-150 animate-pulse'
                                                                }`}>
                                                                    {totalHours}h/{dailyCapacity}h
                                                                </span>
                                                            )}
                                                        </div>

                                                        {/* Preview of orders and tasks */}
                                                        <div className="flex-1 overflow-y-auto space-y-1 mt-1 pr-1 select-none pointer-events-none">
                                                            {dateOrders.slice(0, 2).map(order => (
                                                                <div key={order.id} className="text-[8px] bg-brand-sand/20 border-l border-brand-charcoal/30 px-1 py-0.5 truncate text-brand-charcoal">
                                                                    {order.description}
                                                                </div>
                                                            ))}
                                                            {getTasksForDate(date).slice(0, 2).map(task => (
                                                                <div key={task.id} className="text-[8px] bg-blue-50/50 border-l border-blue-200 px-1 py-0.5 truncate text-blue-800">
                                                                    [TAREA] {task.description}
                                                                </div>
                                                            ))}
                                                            {(dateOrders.length + getTasksForDate(date).length) > 4 && (
                                                                <div className="text-[7px] font-bold uppercase text-gray-400 tracking-wider">
                                                                    + {(dateOrders.length + getTasksForDate(date).length) - 4} más
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* VIEW B: WEEKLY SCHEDULE */}
                                {calendarView === 'weekly' && (
                                    <div 
                                        style={{ 
                                            display: 'grid', 
                                            gridTemplateColumns: isDesktop ? 'repeat(7, minmax(0, 1fr))' : 'repeat(1, minmax(0, 1fr))', 
                                            gap: '16px' 
                                        }}
                                    >
                                        {getDaysInWeek(calendarDate).map((date, idx) => {
                                            const dateOrders = getOrdersForDate(date);
                                            const totalHours = getHoursForDate(date);
                                            const dailyCapacity = getDailyCapacity(date);
                                            const isToday = new Date().toDateString() === date.toDateString();
                                            
                                            return (
                                                <div 
                                                    key={idx}
                                                    className={`border p-4 rounded-sm flex flex-col space-y-4 min-h-[400px] ${
                                                        isToday ? 'bg-brand-sand/5 border-brand-terracotta' : 'bg-white border-gray-150'
                                                    }`}
                                                >
                                                    <div className="border-b border-gray-100 pb-2">
                                                        <span className="block text-[10px] uppercase tracking-widest font-bold text-gray-400">{weekDaysShort[idx]}</span>
                                                        <span className={`text-xl font-serif ${isToday ? 'text-brand-terracotta font-bold' : ''}`}>{date.getDate()}</span>
                                                    </div>
                                                    
                                                    {/* Total hours check */}
                                                    <div className="space-y-1">
                                                        <div className="flex justify-between text-[8px] font-bold uppercase tracking-wider">
                                                            <span className="text-gray-400">Carga del Día</span>
                                                            <span className={totalHours > dailyCapacity ? 'text-rose-600' : 'text-brand-charcoal'}>
                                                                {totalHours} / {dailyCapacity} horas
                                                            </span>
                                                        </div>
                                                        <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden">
                                                            <div 
                                                                className={`h-full transition-all duration-300 ${
                                                                    totalHours <= dailyCapacity * 0.6 ? 'bg-green-600' :
                                                                    totalHours <= dailyCapacity ? 'bg-amber-500' : 'bg-rose-600'
                                                                }`}
                                                                style={{ width: `${Math.min((totalHours / dailyCapacity) * 100, 100)}%` }}
                                                            />
                                                        </div>
                                                    </div>

                                                    {/* Work list */}
                                                    <div className="flex-1 overflow-y-auto space-y-3">
                                                        {dateOrders.length === 0 && getTasksForDate(date).length === 0 ? (
                                                            <p className="text-[10px] italic text-gray-300 py-6 text-center">Sin trabajos</p>
                                                        ) : (
                                                            <>
                                                                {dateOrders.map(order => (
                                                                    <div 
                                                                        key={order.id} 
                                                                        onClick={() => {
                                                                            setCalendarDate(date);
                                                                            setCalendarView('daily');
                                                                        }}
                                                                        className="bg-gray-50 hover:bg-brand-sand/10 border border-gray-200/60 p-2.5 cursor-pointer rounded-sm space-y-1 transition-all"
                                                                    >
                                                                        <div className="flex justify-between text-[8px] font-bold text-gray-400">
                                                                            <span>#{order.id.slice(0, 6)}</span>
                                                                            <span className="text-brand-terracotta">{order.estimated_hours}h</span>
                                                                        </div>
                                                                        <h5 className="font-serif text-[11px] leading-tight text-brand-charcoal">{order.description}</h5>
                                                                        <p className="text-[9px] text-gray-500 truncate">{order.customers?.full_name || 'Sin cliente'}</p>
                                                                    </div>
                                                                ))}
                                                                {getTasksForDate(date).map(task => {
                                                                    const opName = operators.find(o => o.id === task.operator_id)?.name || 'Sin asignar';
                                                                    return (
                                                                        <div 
                                                                            key={task.id} 
                                                                            onClick={() => {
                                                                                setCalendarDate(date);
                                                                                setCalendarView('daily');
                                                                            }}
                                                                            className="bg-blue-50/20 hover:bg-blue-50 border border-blue-200/60 p-2.5 cursor-pointer rounded-sm space-y-1 transition-all"
                                                                        >
                                                                            <div className="flex justify-between text-[8px] font-bold text-blue-400">
                                                                                <span className="uppercase">{task.task_type}</span>
                                                                                <span className="text-blue-600">{task.duration_hours}h</span>
                                                                            </div>
                                                                            <h5 className="font-serif text-[11px] leading-tight text-brand-charcoal">{task.description}</h5>
                                                                            <p className="text-[9px] text-blue-500 truncate flex items-center gap-1">
                                                                                <User className="w-2.5 h-2.5" /> {opName}
                                                                            </p>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* VIEW C: DAILY DETAIL */}
                                {calendarView === 'daily' && (
                                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                                        
                                        {/* Left panel: Daily Hour Capacity Gauge */}
                                        <div className="bg-brand-sand/5 border border-brand-sand/20 p-6 md:p-8 rounded-sm space-y-6 flex flex-col justify-between">
                                            <div className="space-y-4">
                                                <h3 className="text-xs uppercase tracking-widest font-bold text-gray-400">Resumen del Día</h3>
                                                <p className="text-sm text-text-secondary leading-relaxed">
                                                    Elena Atelier calcula la capacidad laboral diaria basándose en el <strong>perfil de cada costurera asignada</strong> para hoy.
                                                </p>
                                            </div>

                                            {/* Large Progress Bar & Status */}
                                            {(() => {
                                                const totalHours = getHoursForDate(calendarDate);
                                                const dailyCapacity = getDailyCapacity(calendarDate);
                                                return (
                                                    <div className="space-y-6 py-6 border-y border-brand-sand/20">
                                                        <div className="space-y-2">
                                                            <div className="flex justify-between items-end">
                                                                <span className="text-[10px] font-bold uppercase tracking-widest text-gray-500">Carga Asignada</span>
                                                                <span className="text-3xl font-serif">{totalHours} <span className="text-xs font-sans uppercase text-gray-400">/ {dailyCapacity} hrs</span></span>
                                                            </div>
                                                            <div className="w-full bg-gray-200 h-3 rounded-full overflow-hidden">
                                                                <div 
                                                                    className={`h-full transition-all duration-500 ${
                                                                        totalHours <= dailyCapacity * 0.6 ? 'bg-green-600' :
                                                                        totalHours <= dailyCapacity ? 'bg-amber-500' : 'bg-rose-600'
                                                                    }`}
                                                                    style={{ width: `${Math.min((totalHours / dailyCapacity) * 100, 100)}%` }}
                                                                />
                                                            </div>
                                                        </div>

                                                        <div className="flex gap-3 items-start">
                                                            {totalHours <= dailyCapacity * 0.6 ? (
                                                                <div className="p-2 bg-green-50 rounded-full text-green-700 border border-green-150">
                                                                    <CheckCircle2 className="w-5 h-5" />
                                                                </div>
                                                            ) : totalHours <= dailyCapacity ? (
                                                                <div className="p-2 bg-amber-50 rounded-full text-amber-700 border border-amber-150">
                                                                    <Clock className="w-5 h-5" />
                                                                </div>
                                                            ) : (
                                                                <div className="p-2 bg-rose-50 rounded-full text-rose-700 border border-rose-150 animate-bounce">
                                                                    <Flame className="w-5 h-5" />
                                                                </div>
                                                            )}

                                                            <div>
                                                                <h4 className="text-[10px] font-bold uppercase tracking-widest">
                                                                    {totalHours <= dailyCapacity * 0.6 ? 'Capacidad Óptima' :
                                                                     totalHours <= dailyCapacity ? 'Capacidad Intermedia' :
                                                                     'Capacidad Sobrecargada'}
                                                                </h4>
                                                                <p className="text-xs text-text-secondary mt-1">
                                                                    {totalHours <= dailyCapacity * 0.6 ? 'El taller cuenta con suficiente tiempo libre para recibir más bastas o costuras en esta fecha.' :
                                                                     totalHours <= dailyCapacity ? 'La jornada laboral de hoy está balanceada. Carga laboral óptima.' :
                                                                     `¡Cuidado! Se ha excedido la capacidad operativa de ${dailyCapacity} horas. Considera re-agendar algunas órdenes.`}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })()}

                                            <button 
                                                onClick={() => setCalendarView('monthly')}
                                                className="text-[10px] uppercase tracking-widest font-bold text-brand-terracotta hover:underline text-left"
                                            >
                                                ← Volver al Calendario Completo
                                            </button>
                                        </div>

                                        {/* Right panel: Active Work List */}
                                        <div className="lg:col-span-2 space-y-4">
                                            <h3 className="text-xs uppercase tracking-widest font-bold text-gray-400">Trabajos Agendados ({getOrdersForDate(calendarDate).length})</h3>
                                            
                                            <div className="space-y-4 overflow-y-auto max-h-[500px] pr-1">
                                                {getOrdersForDate(calendarDate).length === 0 ? (
                                                    <div className="text-center py-20 border-2 border-dashed border-gray-150 rounded-sm">
                                                        <Clock className="w-8 h-8 text-gray-300 mx-auto mb-3" />
                                                        <p className="text-sm text-gray-400">No hay ninguna costura o basta programada para este día.</p>
                                                    </div>
                                                ) : (
                                                    getOrdersForDate(calendarDate).map(order => (
                                                        <div key={order.id} className="bg-gray-50 border border-gray-200/60 p-6 rounded-sm space-y-4 hover:border-brand-terracotta transition-all">
                                                            <div className="flex justify-between items-start">
                                                                <div>
                                                                    <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">#{order.id.slice(0, 8)}</span>
                                                                    <h4 className="font-serif text-lg leading-tight mt-1">{order.description}</h4>
                                                                </div>
                                                                <div className="flex gap-2 items-center">
                                                                    {order.estimated_hours > 0 && (
                                                                        <span className="bg-brand-sand py-1 px-2.5 rounded-full text-[9px] font-bold uppercase tracking-wider text-brand-charcoal inline-flex items-center gap-1">
                                                                            <Clock className="w-3 h-3" /> {order.estimated_hours}h
                                                                        </span>
                                                                    )}
                                                                    <select 
                                                                        onChange={(e) => handleStatusChange(order.id, e.target.value)}
                                                                        className="text-[8px] uppercase tracking-widest font-bold bg-white border border-gray-200 outline-none focus:ring-0 cursor-pointer p-1.5 rounded-sm"
                                                                        value={order.status}
                                                                    >
                                                                        {stages.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                                                                        <option value="delivered">Entregado ✔</option>
                                                                    </select>
                                                                </div>
                                                            </div>

                                                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 pt-4 border-t border-gray-200/60 text-xs text-text-secondary">
                                                                <div>
                                                                    <span className="text-[8px] font-bold uppercase tracking-widest text-gray-400 block">Cliente</span>
                                                                    <span className="font-medium text-brand-charcoal inline-flex items-center gap-1 mt-1">
                                                                        <User className="w-3.5 h-3.5" />
                                                                        {order.customers?.full_name || 'Sin cliente'}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-[8px] font-bold uppercase tracking-widest text-gray-400 block">Costurera</span>
                                                                    <span className="font-medium text-brand-charcoal inline-flex items-center gap-1 mt-1">
                                                                        {order.atelier_operators ? (
                                                                            <span className="text-green-700 font-semibold">
                                                                                👤 {order.atelier_operators.name}
                                                                            </span>
                                                                        ) : (
                                                                            <span className="text-red-600 font-semibold animate-pulse">
                                                                                ⚠ Sin asignar
                                                                            </span>
                                                                        )}
                                                                    </span>
                                                                </div>
                                                                {order.notes && (
                                                                    <div className="col-span-1">
                                                                        <span className="text-[8px] font-bold uppercase tracking-widest text-gray-400 block">Notas de Confección</span>
                                                                        <span className="mt-1 block italic">{order.notes}</span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>

                                    </div>
                                )}

                            </div>
                        )}

                        {/* TAB 3: COMPLETED ORDERS HISTORY */}
                        {activeTab === 'history' && (
                            <div className="bg-white border border-gray-100 p-6 md:p-8 rounded-sm space-y-6">
                                <div className="flex justify-between items-center border-b border-gray-100 pb-4">
                                    <h2 className="font-serif text-2xl">Historial de Trabajos Realizados</h2>
                                    <span className="text-xs bg-brand-sand text-brand-charcoal px-3 py-1 font-bold uppercase tracking-wider rounded-full">
                                        Total: {filteredCompletedOrders.length} entregas exitosas
                                    </span>
                                </div>

                                {filteredCompletedOrders.length === 0 ? (
                                    <div className="text-center py-20 border-2 border-dashed border-gray-150 rounded-sm">
                                        <History className="w-10 h-10 text-gray-300 mx-auto mb-4" />
                                        <p className="text-sm text-gray-400">No se encontraron trabajos completados e historial.</p>
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs border-collapse">
                                            <thead>
                                                <tr className="border-b border-gray-200 text-[9px] uppercase tracking-widest font-bold text-gray-400">
                                                    <th className="py-4 px-2">ID</th>
                                                    <th className="py-4 px-2">Servicio / Costura</th>
                                                    <th className="py-4 px-2">Cliente</th>
                                                    <th className="py-4 px-2">Fecha Entrega</th>
                                                    <th className="py-4 px-2 text-right">Horas Dedicadas</th>
                                                    <th className="py-4 px-2 text-right">Estado Final</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100 text-brand-charcoal">
                                                {filteredCompletedOrders.map(order => (
                                                    <tr key={order.id} className="hover:bg-gray-50 transition-colors">
                                                        <td className="py-4 px-2 font-mono text-[9px] text-gray-400 font-bold">#{order.id.slice(0, 8)}</td>
                                                        <td className="py-4 px-2 font-serif text-sm font-medium">{order.description}</td>
                                                        <td className="py-4 px-2 inline-flex items-center gap-1.5 mt-2">
                                                            <User className="w-3.5 h-3.5 text-gray-400" />
                                                            {order.customers?.full_name || 'Sin cliente'}
                                                        </td>
                                                        <td className="py-4 px-2 text-gray-500">
                                                            {order.deadline ? new Date(order.deadline).toLocaleDateString('es-CL') : 'Sin fecha'}
                                                        </td>
                                                        <td className="py-4 px-2 text-right font-bold">
                                                            {order.estimated_hours || 0} hrs
                                                        </td>
                                                        <td className="py-4 px-2 text-right">
                                                            <select
                                                                value={order.status}
                                                                onChange={(e) => handleStatusChange(order.id, e.target.value)}
                                                                className="text-[9px] uppercase tracking-wider font-bold bg-green-50 border border-green-200 text-green-700 rounded-full px-2.5 py-1 outline-none cursor-pointer focus:ring-1 focus:ring-brand-terracotta"
                                                            >
                                                                <option value="delivered">✔ Entregado</option>
                                                                <optgroup label="Revertir a Tablero Activo:">
                                                                    {stages.map(s => (
                                                                        <option key={s.id} value={s.id}>↩ Mover a: {s.label}</option>
                                                                    ))}
                                                                </optgroup>
                                                            </select>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Add Order Modal (Simplified for now) */}
            {isAdding && (
                <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
                    <div className="bg-white rounded-sm shadow-2xl w-full max-w-lg overflow-hidden">
                        <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50">
                            <h2 className="font-serif text-xl">Nueva Órden de Trabajo</h2>
                            <button onClick={() => setIsAdding(false)} className="text-gray-400 hover:text-brand-terracotta">
                                <X className="w-6 h-6" />
                            </button>
                        </div>
                        <div className="p-8 space-y-6 text-center">
                            <AlertCircle className="w-12 h-12 text-brand-terracotta mx-auto mb-4" />
                            <p className="text-sm text-gray-500 italic">Las órdenes de producción profesionales se generan automáticamente desde el **Punto de Venta (POS)** al concretar un presupuesto.</p>
                            <div className="flex flex-col gap-3">
                                <Link href="/admin/pos" className="bg-brand-charcoal text-white py-4 text-[10px] uppercase tracking-widest font-bold hover:bg-brand-terracotta transition-all">Ir al POS para crear órden</Link>
                                <button onClick={() => setIsAdding(false)} className="py-4 text-[10px] uppercase tracking-widest font-bold text-gray-400">Cancelar</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <TallerGovernanceModal
                isOpen={isGovernanceOpen}
                onClose={() => setIsGovernanceOpen(false)}
                onSaved={() => {
                    fetchOrders();
                    getOperatorsAction().then(ops => setOperators(ops || []));
                }}
            />
        </div>
    );
}
