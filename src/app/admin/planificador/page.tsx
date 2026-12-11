'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronLeft, ChevronRight, Printer, RefreshCw, Activity, Settings } from 'lucide-react';
import { getOperatorsAction } from '../pos/actions';
import { getProductionOrders } from '../production/actions';
import { getPlannerTasks, savePlannerTask, deletePlannerTask, getProductionOrdersWithDeadlines } from './actions';
import { createClient } from '@/lib/supabase/client';
import ProjectGanttTimeline from './components/ProjectGanttTimeline';

const supabase = createClient();

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────
type TaskType = 'costura' | 'cita' | 'entrega' | 'bloqueo';

type Task = {
    id: string;
    time: string;
    label: string;
    type: TaskType;
    orderId?: string;
    sortValue?: number;
    startHour?: number;
    durationHours?: number;
};

type DayCell = {
    tasks: Task[];
    blocked: boolean;
};

type PlannerData = Record<string, Record<string, DayCell>>; // opId → dateStr → DayCell

type Operator = {
    id: string;
    name: string;
    status: string;
    daily_hours_capacity: number;
    working_days: number[];
};

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────
const TASK_TYPES: { key: TaskType; label: string; emoji: string; color: string; bg: string; border: string }[] = [
    { key: 'costura',  label: 'Costura',  emoji: '✂️',  color: '#1e293b', bg: '#1e293b', border: '#1e293b' },
    { key: 'cita',     label: 'Cita',     emoji: '📅',  color: '#2563eb', bg: '#dbeafe', border: '#93c5fd' },
    { key: 'entrega',  label: 'Entrega',  emoji: '🎁',  color: '#d97706', bg: '#fef3c7', border: '#fcd34d' },
    { key: 'bloqueo',  label: 'Bloqueo',  emoji: '🚫',  color: '#dc2626', bg: '#fee2e2', border: '#fca5a5' },
];

const TASK_ROW_STYLE: Record<TaskType, { background: string; borderLeft: string; timeColor: string }> = {
    costura:  { background: '#f8fafc', borderLeft: '3px solid #334155', timeColor: '#000' },
    cita:     { background: '#eff6ff', borderLeft: '3px solid #3b82f6', timeColor: '#1d4ed8' },
    entrega:  { background: '#fffbeb', borderLeft: '3px solid #f59e0b', timeColor: '#b45309' },
    bloqueo:  { background: '#fef2f2', borderLeft: '3px solid #ef4444', timeColor: '#991b1b' },
};

const DAY_NAMES = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];

function dateStr(d: Date) { return d.toISOString().split('T')[0]; }
function uid() { return `t${Date.now()}${Math.random().toString(36).slice(2,6)}`; }

function getWeekDays(anchor: Date): Date[] {
    const dow = anchor.getDay();
    const diff = dow === 0 ? -6 : 1 - dow;
    const mon = new Date(anchor);
    mon.setDate(anchor.getDate() + diff);
    return Array.from({ length: 6 }, (_, i) => {
        const d = new Date(mon);
        d.setDate(mon.getDate() + i);
        return d;
    });
}

function computeTaskLayouts(tasks: Task[]): Record<string, { left: string; width: string }> {
    const layouts: Record<string, { left: string; width: string }> = {};
    
    // Sort tasks by priority (cita > entrega > costura > bloqueo) and then start hour
    const sorted = [...tasks].sort((a, b) => {
        const startA = a.startHour ?? 9;
        const startB = b.startHour ?? 9;
        if (startA !== startB) return startA - startB;
        
        const priority: Record<TaskType, number> = { costura: 1, bloqueo: 2, entrega: 3, cita: 4 };
        const pA = priority[a.type] ?? 5;
        const pB = priority[b.type] ?? 5;
        if (pA !== pB) return pA - pB;
        
        return a.label.localeCompare(b.label);
    });

    const columns: Task[][] = [];
    sorted.forEach((task: Task) => {
        let placed = false;
        const start = task.startHour ?? 9;
        const end = start + (task.durationHours ?? 1);
        
        for (let i = 0; i < columns.length; i++) {
            const hasOverlap = columns[i].some((colTask: Task) => {
                const colStart = colTask.startHour ?? 9;
                const colEnd = colStart + (colTask.durationHours ?? 1);
                return start < colEnd && colStart < end;
            });
            if (!hasOverlap) {
                columns[i].push(task);
                placed = true;
                break;
            }
        }
        if (!placed) {
            columns.push([task]);
        }
    });

    const numCols = columns.length;
    columns.forEach((colTasks: Task[], colIdx: number) => {
        colTasks.forEach((task: Task) => {
            if (numCols === 1) {
                layouts[task.id] = { left: '4px', width: 'calc(100% - 8px)' };
            } else {
                const widthPct = 100 / numCols;
                const leftPct = colIdx * widthPct;
                layouts[task.id] = {
                    left: `calc(${leftPct}% + 2px)`,
                    width: `calc(${widthPct}% - 4px)`
                };
            }
        });
    });

    return layouts;
}

function adjustOverlappingProductionTasks(tasks: Task[]): Task[] {
    const appointments = tasks.filter(t => t.type === 'cita');
    const productionTasks = tasks.filter(t => t.type === 'costura');
    const otherTasks = tasks.filter(t => t.type !== 'cita' && t.type !== 'costura');
    
    // 1. Sort production tasks by their initial start hour
    productionTasks.sort((a, b) => (a.startHour ?? 9) - (b.startHour ?? 9));
    
    // 2. Identify which production tasks overlap with appointments (these MUST be shifted to overtime)
    const overlappingProduction: Task[] = [];
    const nonOverlappingProduction: Task[] = [];
    
    productionTasks.forEach(pt => {
        const ptStart = pt.startHour ?? 9;
        const ptEnd = ptStart + (pt.durationHours ?? 1);
        
        const overlapsWithApp = appointments.some(app => {
            const appStart = app.startHour ?? 9;
            const appEnd = appStart + (app.durationHours ?? 1);
            return ptStart < appEnd && appStart < ptEnd;
        });
        
        if (overlapsWithApp) {
            overlappingProduction.push(pt);
        } else {
            nonOverlappingProduction.push(pt);
        }
    });

    // 3. Stack the non-overlapping production tasks sequentially to resolve any overlaps among themselves
    let currentProdTime = 9;
    const resolvedNonOverlappingProduction: Task[] = [];
    
    nonOverlappingProduction.forEach(pt => {
        let start = pt.startHour ?? 9;
        if (start < currentProdTime) {
            start = currentProdTime;
            pt.startHour = start;
            pt.sortValue = start * 60;
            
            const duration = pt.durationHours ?? 1;
            const formatTime = (h: number) => {
                const hours = Math.floor(h);
                const mins = Math.round((h - hours) * 60);
                return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
            };
            const newEnd = start + duration;
            pt.time = `${formatTime(start)} - ${formatTime(newEnd)} (${duration}h)`;
        }
        resolvedNonOverlappingProduction.push(pt);
        currentProdTime = start + (pt.durationHours ?? 1);
    });

    // 4. Now calculate overtimeStart.
    // It should start at 18:00 OR after the end of ALL resolved non-overlapping tasks, appointments, and other tasks.
    let overtimeStart = 18;
    
    [...appointments, ...otherTasks, ...resolvedNonOverlappingProduction].forEach(t => {
        const start = t.startHour ?? 9;
        const end = start + (t.durationHours ?? 1);
        if (end > overtimeStart) {
            overtimeStart = end;
        }
    });
    
    // 5. Shift the overlapping production tasks to start at overtimeStart and stack them sequentially
    const shiftedProduction = overlappingProduction.map(pt => {
        const duration = pt.durationHours ?? 1;
        const newStart = overtimeStart;
        overtimeStart += duration; // Stack sequentially in overtime
        
        const formatTime = (h: number) => {
            const hours = Math.floor(h);
            const mins = Math.round((h - hours) * 60);
            return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
        };
        const newEnd = newStart + duration;
        
        return {
            ...pt,
            startHour: newStart,
            time: `${formatTime(newStart)} - ${formatTime(newEnd)} (${duration}h)`,
            sortValue: newStart * 60
        };
    });
    
    return [...appointments, ...otherTasks, ...resolvedNonOverlappingProduction, ...shiftedProduction];
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────────────────────────────────────
function groupProductionOrdersForDeliveries(orders: any[]) {
    const grouped: Record<string, {
        pos_order_id: string | null;
        deadline: string;
        customer_name: string;
        customer_phone: string;
        customer_email: string;
        descriptions: string[];
        ids: string[];
    }> = {};

    orders.forEach(order => {
        const key = order.pos_order_id || `single-${order.id}`;
        const customer = Array.isArray(order.customers) ? order.customers[0] : order.customers;
        const name = customer?.full_name || 'Cliente';
        const phone = customer?.phone || '';
        const email = customer?.email || '';
        
        if (!grouped[key]) {
            grouped[key] = {
                pos_order_id: order.pos_order_id,
                deadline: order.deadline,
                customer_name: name,
                customer_phone: phone,
                customer_email: email,
                descriptions: [],
                ids: []
            };
        }
        if (order.description) {
            grouped[key].descriptions.push(order.description);
        }
        grouped[key].ids.push(order.id);
    });

    return Object.values(grouped);
}

export default function PlanificadorPage() {
    const [operators, setOperators]   = useState<Operator[]>([]);
    const [orders, setOrders]         = useState<any[]>([]);
    const [selectedOperatorId, setSelectedOperatorId] = useState<string>('all');
    const [showGanttSplit, setShowGanttSplit] = useState(false);
    const [planner, setPlanner]       = useState<PlannerData>({});
    const [loading, setLoading]       = useState(true);
    const baseDataRef = useRef<{
        activeOps: Operator[];
        activeOrds: any[];
        bProjData: any[];
        mappedMilestones: any[];
        activeProd: any[];
    } | null>(null);
    const rangeCacheRef = useRef<Map<string, { agenda: any[]; customTasks: any[]; pOrders: any[] }>>(new Map());
    const [activeBridalMilestones, setActiveBridalMilestones] = useState<any[]>([]);
    const [activeBridalProjects, setActiveBridalProjects] = useState<any[]>([]);
    const [activeProductionOrders, setActiveProductionOrders] = useState<any[]>([]);
    const [previewMode, setPreviewMode] = useState(true);
    const [draggedPlannerTask, setDraggedPlannerTask] = useState<{ task: Task; fromOpId: string; fromDay: string } | null>(null);
    const [dragOverSlot, setDragOverSlot] = useState<{ opId: string; day: string; hour: number } | null>(null);
    const [viewMode, setViewMode]     = useState<'day'|'week'|'month'|'year'>('week');
    const [anchor, setAnchor]         = useState(new Date());
    const [workshopStart, setWorkshopStart] = useState('09:00');
    const [workshopEnd, setWorkshopEnd] = useState('18:00');
    // Workshop working days driven by atelier_config.workshop_working_days (0=Dom … 6=Sab)
    const [workshopWorkingDays, setWorkshopWorkingDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
    const [agendaList, setAgendaList] = useState<any[]>([]);
    const [milestonesList, setMilestonesList] = useState<any[]>([]);
    const [deliveriesList, setDeliveriesList] = useState<any[]>([]);
    const todayStr = dateStr(new Date());
    // Ref for auto-scrolling to today's row when the planner loads
    const todayRowRef = React.useRef<HTMLTableRowElement>(null);

    const visibleOperators = useMemo(() => {
        return operators.filter(op => selectedOperatorId === 'all' || op.id === selectedOperatorId);
    }, [operators, selectedOperatorId]);

    const hoursArray = useMemo(() => {
        const [startH] = workshopStart.split(':').map(Number);
        const [endH] = workshopEnd.split(':').map(Number);
        const arr = [];
        for (let h = startH; h < endH; h++) {
            arr.push(h);
        }
        return arr;
    }, [workshopStart, workshopEnd]);

    // Generate days based on viewMode
    const activeDays = useMemo(() => {
        const dow = anchor.getDay();
        const y = anchor.getFullYear();
        const m = anchor.getMonth();
        const d = anchor.getDate();

        if (viewMode === 'day') {
            return [new Date(anchor)];
        } 
        else if (viewMode === 'week') {
            const diff = dow === 0 ? -6 : 1 - dow;
            const mon = new Date(y, m, d + diff);
            const days = [];
            let current = new Date(mon);
            while (days.length < 24) {
                if (workshopWorkingDays.includes(current.getDay())) { // Only include configured working days
                    days.push(new Date(current));
                }
                current.setDate(current.getDate() + 1);
            }
            return days;
        } 
        else if (viewMode === 'month') {
            const daysInMonth = new Date(y, m + 1, 0).getDate();
            return Array.from({ length: daysInMonth }, (_, i) => new Date(y, m, i + 1));
        }
        else if (viewMode === 'year') {
            // For year view, we might need all days of the year to count tasks, but let's just use the start and end of the year.
            // Returning an array with first and last day is enough to set the range for the query.
            return [new Date(y, 0, 1), new Date(y, 11, 31)];
        }
        return [];
    }, [anchor, viewMode, workshopWorkingDays]);

    // Modal
    const [modal, setModal]   = useState<{ opId: string; day: string; task?: Task } | null>(null);
    const [mType, setMType]   = useState<TaskType>('costura');
    const [mTime, setMTime]   = useState('');
    const [mLabel, setMLabel] = useState('');
    const [mStartHour, setMStartHour] = useState(10);
    const [mOpId, setMOpId]   = useState('');
    const [mDay, setMDay]     = useState('');
    const [mOrderId, setMOrderId] = useState('');

    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [filterMode, setFilterMode] = useState<'pending' | 'all'>('pending');

    const dropdownRef = React.useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setDropdownOpen(false);
            }
        }
        if (dropdownOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [dropdownOpen]);

    const sortedAndFilteredOrders = useMemo(() => {
        let list = orders.map(o => {
            const remaining = Number(Math.max(0, (o.estimated_hours || 0) - (o.scheduled_hours || 0)).toFixed(2));
            return { ...o, remaining };
        });

        // Sort by entry order to the system (created_at) - newest first
        list.sort((a, b) => {
            const dateA = new Date(a.created_at || 0).getTime();
            const dateB = new Date(b.created_at || 0).getTime();
            return dateB - dateA;
        });

        // Filter by search query
        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            list = list.filter(o => 
                (o.customers?.full_name || '').toLowerCase().includes(query) ||
                (o.description || '').toLowerCase().includes(query)
            );
        }

        // Filter by mode
        if (filterMode === 'pending') {
            list = list.filter(o => o.remaining > 0);
        }

        return list;
    }, [orders, searchQuery, filterMode]);


    // ── Load (Cachea datos base en la 1ra carga y solo consulta la semana al navegar) ──
    const load = useCallback(async (forceRefresh = false) => {
        if (!baseDataRef.current || forceRefresh) {
            setLoading(true);
        }

        const startStr = activeDays.length > 0 ? dateStr(activeDays[0]) : '';
        const endStr   = activeDays.length > 0 ? dateStr(activeDays[activeDays.length - 1]) : '';
        const rangeKey = `${startStr}_${endStr}`;

        // 1. Cargar datos base (operarias, órdenes, novias) UNA SOLA VEZ en paralelo
        if (!baseDataRef.current || forceRefresh) {
            const [ops, ords, bProjRes, bMilestonesRes] = await Promise.all([
                getOperatorsAction(),
                getProductionOrders(),
                supabase
                    .from('bridal_projects')
                    .select('*, customers(full_name, phone, email)')
                    .neq('status', 'cancelado')
                    .neq('status', 'entregado')
                    .order('event_date', { ascending: true }),
                supabase
                    .from('bridal_milestones')
                    .select('*')
                    .neq('status', 'completed')
                    .order('scheduled_date', { ascending: true })
            ]);

            const activeOps: Operator[] = (ops || []).filter((o: Operator) => o.status === 'active');
            const activeOrds = (ords || []).filter((o: any) =>
                o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'cancelado'
            );
            const bProjData = bProjRes.data || [];
            const bMilestones = bMilestonesRes.data || [];
            const mappedMilestones = bMilestones.map((m: any) => {
                const proj = bProjData.find((p: any) => p.id === m.project_id);
                return {
                    ...m,
                    customer: proj?.customers,
                    projectType: proj?.project_type,
                    serviceType: proj?.service_type,
                    eventDate: proj?.event_date
                };
            });
            const activeProd = activeOrds.filter((o: any) =>
                ['scheduled', 'draft', 'sewing', 'finishing', 'ready'].includes(o.status)
            );

            baseDataRef.current = { activeOps, activeOrds, bProjData, mappedMilestones, activeProd };
            setOperators(activeOps);
            setOrders(activeOrds);
            setActiveBridalProjects(bProjData);
            setActiveBridalMilestones(mappedMilestones);
            setMilestonesList(mappedMilestones);
            setActiveProductionOrders(activeProd);
        }

        const { activeOps } = baseDataRef.current!;
        if (activeDays.length === 0 || activeOps.length === 0) {
            setPlanner({});
            setLoading(false);
            return;
        }

        // 2. Consultar SOLO el rango de fechas actual (o leer de caché instantánea)
        let rangeData = !forceRefresh ? rangeCacheRef.current.get(rangeKey) : undefined;
        if (!rangeData) {
            const [agendaRes, customTasks, pOrders] = await Promise.all([
                supabase.from('agendamientos').select('*')
                    .gte('fecha_hora', `${startStr}T00:00:00`)
                    .lte('fecha_hora', `${endStr}T23:59:59`)
                    .neq('estado', 'cancelado'),
                getPlannerTasks(startStr, endStr),
                getProductionOrdersWithDeadlines(startStr, endStr)
            ]);
            rangeData = {
                agenda: agendaRes.data || [],
                customTasks: customTasks || [],
                pOrders: pOrders || []
            };
            rangeCacheRef.current.set(rangeKey, rangeData);
        }

        const { agenda, customTasks, pOrders } = rangeData;

        // Build planner
        const p: PlannerData = {};
        activeOps.forEach((op: Operator) => {
            p[op.id] = {};
            if (viewMode !== 'year') {
                activeDays.forEach(d => {
                    const ds  = dateStr(d);
                    const dow = d.getDay();
                    const works = op.working_days?.includes(dow === 0 ? 7 : dow);
                    p[op.id][ds] = { tasks: [], blocked: !works };
                });
            }
        });

        setAgendaList(agenda || []);
        const groupedDeliveries = groupProductionOrdersForDeliveries(pOrders || []);
        setDeliveriesList(groupedDeliveries);

        if (viewMode !== 'year') {
            // Note: We no longer auto-inject production orders into the planner.
            // The planner is now the source of truth, and hours are distributed manually via planner_tasks.



            // Inject manual planner tasks from DB
            (customTasks || []).forEach((ct: any) => {
                const ds = ct.task_date;
                const opId = ct.operator_id;
                if (!p[opId]?.[ds]) return;

                p[opId][ds].tasks.push({
                    id: ct.id,
                    time: ct.time_label || `${ct.duration_hours}h`,
                    label: ct.description,
                    type: ct.task_type as any,
                    orderId: ct.order_id,
                    sortValue: ct.start_hour * 60,
                    startHour: ct.start_hour,
                    durationHours: ct.duration_hours
                });
            });

            // If a cell has real tasks, never show it as blocked —
            // scheduled work always takes priority over the operator's default schedule.
            Object.values(p).forEach(opDays =>
                Object.values(opDays).forEach(cell => {
                    if (cell.tasks.length > 0) cell.blocked = false;
                })
            );

            // Adjust overlapping production tasks to overtime and then sort chronologically
            Object.values(p).forEach(opDays =>
                Object.values(opDays).forEach(cell => {
                    cell.tasks = adjustOverlappingProductionTasks(cell.tasks);
                    cell.tasks.sort((a,b) => {
                        const valA = a.sortValue ?? 9999;
                        const valB = b.sortValue ?? 9999;
                        if (valA !== valB) return valA - valB;
                        
                        const priority: Record<TaskType, number> = { costura: 1, bloqueo: 2, entrega: 3, cita: 4 };
                        const pA = priority[a.type] ?? 5;
                        const pB = priority[b.type] ?? 5;
                        if (pA !== pB) return pA - pB;
                        
                        return a.label.localeCompare(b.label);
                    });
                })
            );
        }

        setPlanner(p);
        setLoading(false);
    }, [activeDays, viewMode]);

    useEffect(() => { load(); }, [load]);

    // One-time fetch of workshop config (hours + working days) — runs only on mount
    // Intentionally separated from load() to avoid triggering a reload loop when
    // workshopWorkingDays changes (which would recreate activeDays → recreate load → infinite loop).
    useEffect(() => {
        async function fetchConfig() {
            const { data: configData } = await supabase
                .from('atelier_config')
                .select('workshop_working_hour_start, workshop_working_hour_end, workshop_working_days')
                .limit(1);
            if (configData && configData[0]) {
                setWorkshopStart(configData[0].workshop_working_hour_start?.slice(0, 5) || '09:00');
                setWorkshopEnd(configData[0].workshop_working_hour_end?.slice(0, 5) || '18:00');
                if (Array.isArray(configData[0].workshop_working_days) && configData[0].workshop_working_days.length > 0) {
                    setWorkshopWorkingDays(configData[0].workshop_working_days);
                }
            }
        }
        fetchConfig();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Auto-scroll to today's row once loading is done
    useEffect(() => {
        if (!loading && todayRowRef.current) {
            setTimeout(() => {
                todayRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 150); // small delay to ensure the DOM is fully painted
        }
    }, [loading]);

    // ── Modal helpers ─────────────────────────────────────────────────────────
    function openAdd(opId: string, day: string) {
        setMType('costura'); setMTime(''); setMLabel('');
        setMStartHour(hoursArray[0] || 10);
        setMOpId(opId); setMDay(day); setMOrderId('');
        setDropdownOpen(false); setSearchQuery(''); setFilterMode('pending');
        setModal({ opId, day });
    }
    function openEdit(opId: string, day: string, task: Task) {
        setMType(task.type); setMTime(task.time); setMLabel(task.label);
        setMStartHour(task.startHour || hoursArray[0] || 10);
        setMOpId(opId); setMDay(day); setMOrderId(task.orderId || '');
        setDropdownOpen(false); setSearchQuery(''); setFilterMode('all');
        setModal({ opId, day, task });
    }

    async function handleDropPlannerTask(targetOpId: string, targetDay: string, targetHour: number) {
        const currentDrag = draggedPlannerTask;
        setDraggedPlannerTask(null);
        setDragOverSlot(null);
        if (!currentDrag) return;

        const { task, fromOpId, fromDay } = currentDrag;
        if (fromOpId === targetOpId && fromDay === targetDay && (task.startHour || 9) === targetHour) {
            return;
        }

        const duration = task.durationHours || 1;
        const movedTask: Task = {
            ...task,
            startHour: targetHour,
            sortValue: targetHour * 60,
        };

        // Actualización optimista inmediata
        const previousPlanner = planner;
        setPlanner(prev => {
            const next: PlannerData = { ...prev };
            if (next[fromOpId]?.[fromDay]) {
                next[fromOpId] = {
                    ...next[fromOpId],
                    [fromDay]: {
                        ...next[fromOpId][fromDay],
                        tasks: next[fromOpId][fromDay].tasks.filter(t => t.id !== task.id)
                    }
                };
            }
            if (next[targetOpId]?.[targetDay]) {
                const filtered = next[targetOpId][targetDay].tasks.filter(t => t.id !== task.id);
                const merged = adjustOverlappingProductionTasks([...filtered, movedTask]);
                merged.sort((a, b) => {
                    const valA = a.sortValue ?? 9999;
                    const valB = b.sortValue ?? 9999;
                    if (valA !== valB) return valA - valB;
                    const priority: Record<TaskType, number> = { costura: 1, bloqueo: 2, entrega: 3, cita: 4 };
                    return (priority[a.type] ?? 5) - (priority[b.type] ?? 5) || a.label.localeCompare(b.label);
                });
                next[targetOpId] = {
                    ...next[targetOpId],
                    [targetDay]: {
                        ...next[targetOpId][targetDay],
                        blocked: false,
                        tasks: merged
                    }
                };
            }
            return next;
        });

        try {
            const res = await savePlannerTask({
                id: task.id && task.id.includes('-') ? task.id : undefined,
                type: task.type,
                date: targetDay,
                startHour: targetHour,
                durationHours: duration,
                operatorId: targetOpId,
                orderId: task.orderId || undefined,
                label: task.label,
                time: task.time || `${duration}h`,
            });

            if (!res.success || !res.data) {
                setPlanner(previousPlanner);
                alert(res.error || 'No se pudo mover el bloque en el planificador.');
                return;
            }

            rangeCacheRef.current.clear();
            const savedId = res.data.id;
            if (savedId && savedId !== task.id) {
                setPlanner(prev => {
                    const next: PlannerData = { ...prev };
                    if (next[targetOpId]?.[targetDay]) {
                        next[targetOpId] = {
                            ...next[targetOpId],
                            [targetDay]: {
                                ...next[targetOpId][targetDay],
                                tasks: next[targetOpId][targetDay].tasks.map(t =>
                                    t.id === task.id ? { ...t, id: savedId } : t
                                )
                            }
                        };
                    }
                    return next;
                });
            }
        } catch (err) {
            console.error('Error moving planner task:', err);
            setPlanner(previousPlanner);
        }
    }
    async function saveTask() {
        if (!modal || !mLabel.trim()) return;
        
        const parseDuration = (t: string) => {
            const lower = t.toLowerCase();
            if (lower.includes('min')) {
                const val = parseFloat(lower.replace('min','').trim());
                return val ? val / 60 : 1;
            }
            if (lower.includes('h')) {
                const val = parseFloat(lower.replace('h','').trim());
                return val || 1;
            }
            return parseFloat(t) || 1;
        };

        const taskData = {
            id: modal.task?.id && modal.task.id.includes('-') ? modal.task.id : undefined,
            type: mType,
            date: mDay,
            startHour: mStartHour,
            durationHours: parseDuration(mTime),
            operatorId: mOpId,
            orderId: mOrderId || undefined,
            label: mLabel,
            time: mTime
        };

        try {
            const res = await savePlannerTask(taskData);
            if (!res.success || !res.data) {
                alert(res.error || 'Asegúrate de haber creado la tabla planner_tasks en Supabase primero.');
            } else {
                const ct = res.data;
                const updatedTask: Task = {
                    id: ct.id,
                    time: ct.time_label || `${ct.duration_hours}h`,
                    label: ct.description,
                    type: ct.task_type as TaskType,
                    orderId: ct.order_id,
                    sortValue: ct.start_hour * 60,
                    startHour: ct.start_hour,
                    durationHours: ct.duration_hours
                };

                setPlanner(prev => {
                    const next: PlannerData = { ...prev };
                    // Si estaba editando, remover de la celda anterior por si cambió de fecha u operaria
                    if (modal.task?.id) {
                        const oldOp = modal.opId;
                        const oldDay = modal.day;
                        if (next[oldOp]?.[oldDay]) {
                            next[oldOp] = {
                                ...next[oldOp],
                                [oldDay]: {
                                    ...next[oldOp][oldDay],
                                    tasks: next[oldOp][oldDay].tasks.filter(t => t.id !== modal.task!.id)
                                }
                            };
                        }
                    }

                    const targetOp = ct.operator_id;
                    const targetDay = ct.task_date;
                    if (next[targetOp]?.[targetDay]) {
                        const filtered = next[targetOp][targetDay].tasks.filter(t => t.id !== ct.id);
                        const merged = adjustOverlappingProductionTasks([...filtered, updatedTask]);
                        merged.sort((a, b) => {
                            const valA = a.sortValue ?? 9999;
                            const valB = b.sortValue ?? 9999;
                            if (valA !== valB) return valA - valB;
                            const priority: Record<TaskType, number> = { costura: 1, bloqueo: 2, entrega: 3, cita: 4 };
                            const pA = priority[a.type] ?? 5;
                            const pB = priority[b.type] ?? 5;
                            if (pA !== pB) return pA - pB;
                            return a.label.localeCompare(b.label);
                        });
                        next[targetOp] = {
                            ...next[targetOp],
                            [targetDay]: {
                                ...next[targetOp][targetDay],
                                blocked: false,
                                tasks: merged
                            }
                        };
                    }
                    return next;
                });
                rangeCacheRef.current.clear();
                getProductionOrders().then((freshOrders) => {
                    const activeOrds = (freshOrders || []).filter((o: any) =>
                        o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'cancelado'
                    );
                    setOrders(activeOrds);
                    if (baseDataRef.current) {
                        baseDataRef.current.activeOrds = activeOrds;
                    }
                }).catch(() => {});
                setModal(null);
            }
        } catch (e: any) {
            console.error("Error saving task:", e);
            alert("Hubo un error inesperado al guardar la tarea. " + e.message);
            setModal(null);
        }
    }
    
    async function deleteTask(opId: string, day: string, taskId: string) {
        if (!taskId.toString().startsWith('order-') && !taskId.toString().startsWith('ag-')) {
            let removedTask: Task | undefined;
            // Eliminación optimista instantánea (0 ms, sin recargar las 7 consultas)
            setPlanner(prev => {
                const cell = prev[opId]?.[day];
                if (!cell) return prev;
                removedTask = cell.tasks.find(t => t.id === taskId);
                return {
                    ...prev,
                    [opId]: {
                        ...prev[opId],
                        [day]: {
                            ...cell,
                            tasks: cell.tasks.filter(t => t.id !== taskId)
                        }
                    }
                };
            });

            try {
                const res = await deletePlannerTask(taskId);
                if (res && !res.success) {
                    throw new Error(res.error || 'No se pudo eliminar');
                }
                rangeCacheRef.current.clear();
                getProductionOrders().then((freshOrders) => {
                    const activeOrds = (freshOrders || []).filter((o: any) =>
                        o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'cancelado'
                    );
                    setOrders(activeOrds);
                    if (baseDataRef.current) {
                        baseDataRef.current.activeOrds = activeOrds;
                    }
                }).catch(() => {});
            } catch (e) {
                console.error("Error deleting task:", e);
                // Revertir si falló en BD
                if (removedTask) {
                    const restore = removedTask;
                    setPlanner(prev => {
                        const cell = prev[opId]?.[day];
                        if (!cell) return prev;
                        return {
                            ...prev,
                            [opId]: {
                                ...prev[opId],
                                [day]: {
                                    ...cell,
                                    tasks: [...cell.tasks, restore]
                                }
                            }
                        };
                    });
                }
                alert("Hubo un error al eliminar.");
            }
        } else {
            // Tareas automáticas no se borran desde aquí
            alert("Las tareas automáticas de Novias/Citas no se pueden eliminar desde el planificador. Elimínalas desde sus respectivos módulos.");
        }
    }
    function toggleBlock(opId: string, day: string) {
        setPlanner(prev => {
            const cell = prev[opId]?.[day];
            if (!cell) return prev;
            return { ...prev, [opId]: { ...prev[opId], [day]: { ...cell, blocked: !cell.blocked } } };
        });
    }

    // Nav helpers
    function prevRange() { 
        const d = new Date(anchor); 
        if (viewMode === 'day') d.setDate(d.getDate()-1);
        if (viewMode === 'week') d.setDate(d.getDate()-7);
        if (viewMode === 'month') d.setMonth(d.getMonth()-1);
        if (viewMode === 'year') d.setFullYear(d.getFullYear()-1);
        setAnchor(d); 
    }
    function nextRange() { 
        const d = new Date(anchor); 
        if (viewMode === 'day') d.setDate(d.getDate()+1);
        if (viewMode === 'week') d.setDate(d.getDate()+7);
        if (viewMode === 'month') d.setMonth(d.getMonth()+1);
        if (viewMode === 'year') d.setFullYear(d.getFullYear()+1);
        setAnchor(d); 
    }

    const rangeLabel = useMemo(() => {
        if (viewMode === 'day') {
            return `${DAY_NAMES[anchor.getDay()]} ${anchor.getDate()} ${anchor.toLocaleDateString('es-CL',{month:'long'})}`;
        }
        if (viewMode === 'week') {
            const start = activeDays[0];
            const end = activeDays[5];
            if (!start || !end) return '';
            return `${start.getDate()} ${start.toLocaleDateString('es-CL',{month:'short'})} — ${end.getDate()} ${end.toLocaleDateString('es-CL',{month:'short',year:'numeric'})}`;
        }
        if (viewMode === 'month') {
            return anchor.toLocaleDateString('es-CL',{month:'long',year:'numeric'});
        }
        return anchor.getFullYear().toString();
    }, [anchor, viewMode, activeDays]);

    const modalOp   = operators.find(o => o.id === modal?.opId);
    const modalDay  = activeDays.find(d => dateStr(d) === modal?.day);

    // ─────────────────────────────────────────────────────────────────────────
    // RENDER
    // ─────────────────────────────────────────────────────────────────────────
    return (
        <>
        <div className="h-[calc(100vh-64px)] lg:h-screen bg-slate-50 text-slate-800 font-sans flex flex-col overflow-hidden">

            {/* ── NAV ───────────────────────────────────────────────────────── */}
            <nav className="relative w-full bg-white border-b border-slate-200 shadow-sm px-4 py-2 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2 shrink-0">
                <div className="flex items-center justify-between xl:justify-start gap-3">
                    <div className="flex items-center gap-2">
                        <Link href="/admin" className="text-slate-400 hover:text-slate-600 transition-colors flex items-center gap-1 text-xs font-semibold whitespace-nowrap">
                            <ArrowLeft className="w-3.5 h-3.5" /> Volver
                        </Link>
                        <div className="h-4 w-px bg-slate-200"></div>
                        <h1 className="m-0 text-sm md:text-base font-extrabold text-slate-800 tracking-tight flex items-center gap-1.5 whitespace-nowrap">
                            Planificación Semanal <span className="hidden sm:inline text-slate-400 font-medium">| Taller</span>
                        </h1>
                    </div>
                </div>

                <div className="flex items-center justify-between sm:justify-center gap-1.5 bg-slate-100 p-0.5 rounded-lg h-9">
                    <button onClick={prevRange} className="p-1 rounded-md text-slate-500 hover:bg-white hover:text-slate-800 hover:shadow-sm transition-all"><ChevronLeft className="w-3.5 h-3.5" /></button>
                    <span className="text-[11px] md:text-xs font-bold px-1.5 capitalize text-slate-700 min-w-[110px] md:min-w-[130px] text-center">{rangeLabel}</span>
                    <button onClick={nextRange} className="p-1 rounded-md text-slate-500 hover:bg-white hover:text-slate-800 hover:shadow-sm transition-all"><ChevronRight className="w-3.5 h-3.5" /></button>
                </div>

                <div className="flex bg-slate-100 p-0.5 rounded-lg justify-between sm:justify-start h-9 items-center">
                    {['day', 'week', 'month', 'year'].map((mode) => (
                        <button
                            key={mode}
                            onClick={() => setViewMode(mode as any)}
                            className={`flex-1 sm:flex-none px-2.5 py-1 text-[10px] md:text-xs font-bold rounded-md capitalize transition-all ${viewMode === mode ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500 hover:text-slate-700'}`}
                        >
                            {mode === 'day' ? 'Día' : mode === 'week' ? 'Semana' : mode === 'month' ? 'Mes' : 'Año'}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 shrink-0 w-full xl:w-auto justify-between xl:justify-start flex-wrap">
                    {/* Mobile Calendar (hidden on desktop) */}
                    <div className="flex md:hidden items-center gap-1 bg-slate-100 p-0.5 rounded-lg shrink-0 h-9">
                        <button onClick={prevRange} className="p-1 rounded-md text-slate-500 hover:bg-white hover:text-slate-800 transition-all"><ChevronLeft className="w-3" /></button>
                        <span className="text-[10px] font-bold px-1 capitalize text-slate-750 max-w-[95px] overflow-hidden text-ellipsis whitespace-nowrap text-center">{rangeLabel}</span>
                        <button onClick={nextRange} className="p-1 rounded-md text-slate-500 hover:bg-white hover:text-slate-800 transition-all"><ChevronRight className="w-3" /></button>
                    </div>

                    <div className="flex gap-1.5 items-center flex-wrap">
                        <button 
                            className={`h-9 px-3 border rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 shadow-sm whitespace-nowrap ${previewMode ? 'bg-[#0f172a] text-white border-[#0f172a] hover:bg-slate-800' : 'bg-amber-500 text-white border-amber-500 hover:bg-amber-600'}`}
                            onClick={() => setPreviewMode(!previewMode)}
                        >
                            {previewMode ? <><span className="hidden md:inline">✓ Vista Previa</span><span className="md:hidden">✓ Vista</span></> : '✎ Editar'}
                        </button>
                        <button 
                            onClick={() => setShowGanttSplit(!showGanttSplit)}
                            className={`h-9 px-3 rounded-lg text-xs font-bold transition-all border shadow-sm whitespace-nowrap flex items-center justify-center gap-1 ${showGanttSplit ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700' : 'bg-rose-50 text-rose-600 border border-rose-200/60 hover:bg-rose-100'}`}
                        >
                            <Activity className="w-3.5 h-3.5" /> <span>Seguimiento Gantt</span>
                        </button>
                        <Link 
                            href="/admin/production"
                            className="h-9 px-3 bg-amber-50 text-amber-700 border border-amber-200/60 hover:bg-amber-100 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap"
                            title="Gobernanza del Taller"
                        >
                            <Settings className="w-3.5 h-3.5" /> <span className="hidden md:inline">Gobernanza del Taller</span>
                        </Link>

                        {/* Operarias Filter */}
                        <div className="h-9 flex items-center gap-1 bg-slate-100 px-2.5 rounded-lg border border-slate-200/60">
                            <span className="text-[10px] uppercase tracking-widest font-extrabold text-slate-500">Ver:</span>
                            <select 
                                value={selectedOperatorId} 
                                onChange={(e) => setSelectedOperatorId(e.target.value)}
                                className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer h-full"
                            >
                                <option value="all">Todas las operarias</option>
                                {operators.map(op => (
                                    <option key={op.id} value={op.id}>{op.name}</option>
                                ))}
                            </select>
                        </div>

                        <button className="hidden md:flex px-2.5 py-1.5 md:px-4 md:py-2 bg-white border border-slate-200 rounded-lg text-[10px] md:text-sm font-bold text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-all items-center gap-1.5 shadow-sm whitespace-nowrap" onClick={() => load(true)} title="Recargar">
                            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-500' : ''}`} />
                            <span>Resetear</span>
                        </button>
                        <button className="hidden md:flex px-2.5 py-1.5 md:px-4 md:py-2 bg-[#0f172a] border border-[#0f172a] rounded-lg text-[10px] md:text-sm font-bold text-white hover:bg-slate-800 transition-all items-center gap-1.5 shadow-sm whitespace-nowrap" onClick={() => window.print()}>
                            <Printer className="w-3.5 h-3.5" /> <span>Imprimir</span>
                        </button>
                    </div>
                </div>
            </nav>

            {/* ── PRINT HEADER ─────────────────────────────────────────────── */}
            <div className="hidden print:block text-center mb-6 pt-4">
                <h1 className="text-2xl font-bold uppercase tracking-widest mb-1">Planificación de Taller</h1>
                <p className="text-sm text-slate-500 capitalize">{rangeLabel}</p>
            </div>

            {/* ── TABLE ─────────────────────────────────────────────────────── */}
            <div className={`w-full print:overflow-visible px-0 pt-0 pb-4 transition-all duration-300 ${showGanttSplit ? 'h-[50vh] overflow-y-auto' : 'flex-grow overflow-auto'}`}>
                {loading ? (
                    <div className="text-center py-24 text-slate-400 text-sm font-bold uppercase tracking-widest animate-pulse">
                        Cargando planificación...
                    </div>
                ) : (
                    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200">
                                        <th className="w-10 md:w-12 p-1.5 md:p-2.5 text-center border-r border-slate-200 font-extrabold text-slate-400 uppercase text-[9px] md:text-[10px] tracking-widest">
                                            Hora
                                        </th>
                                        {visibleOperators.map(op => (
                                            <th key={op.id} className="p-2 md:p-4 border-r border-slate-200 last:border-0 min-w-[220px] md:min-w-[280px]">
                                                <div className="flex flex-col">
                                                    <span className="font-extrabold text-slate-800 text-xs md:text-sm">{op.name}</span>
                                                    <span className="text-[9px] md:text-[11px] font-bold text-slate-400 md:mt-0.5 flex items-center gap-1">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                                                        {op.daily_hours_capacity || 8}h disponibles / día
                                                    </span>
                                                </div>
                                            </th>
                                        ))}
                                        {visibleOperators.length === 0 && (
                                            <th className="p-2 md:p-4 text-slate-400 italic font-medium text-xs md:text-sm">
                                                Sin costureras activas
                                            </th>
                                        )}
                                    </tr>
                                </thead>
                                <tbody>
                                    {(viewMode === 'day' || viewMode === 'week') && activeDays.map((day, idx) => {
                                        const ds      = dateStr(day);
                                        const dow     = day.getDay();
                                        const isToday = ds === todayStr;
                                        
                                        // Calculate dynamic max end hour for the day
                                        let dayMaxEndHour = workshopEnd ? Number(workshopEnd.split(':')[0]) : 18;
                                        visibleOperators.forEach(op => {
                                            const cell = planner[op.id]?.[ds];
                                            if (cell && cell.tasks) {
                                                cell.tasks.forEach(t => {
                                                    const taskEnd = (t.startHour || 9) + (t.durationHours || 1);
                                                    if (taskEnd > dayMaxEndHour) dayMaxEndHour = taskEnd;
                                                });
                                            }
                                        });
                                        const startH = workshopStart ? Number(workshopStart.split(':')[0]) : 9;
                                        const dayHoursArray: number[] = [];
                                        for (let h = startH; h < dayMaxEndHour; h++) {
                                            dayHoursArray.push(h);
                                        }

                                        return (
                                            <React.Fragment key={ds}>
                                                {/* Day Header Row */}
                                                <tr
                                                    ref={isToday ? todayRowRef : null}
                                                    className="bg-slate-50 border-b border-slate-200"
                                                >
                                                    <td colSpan={visibleOperators.length + 1} className="py-1.5 px-2 md:p-3 border-r border-slate-100">
                                                        <div className="flex items-center gap-2 md:gap-4 pl-1 md:pl-2">
                                                            <div className="flex items-baseline gap-1.5 md:gap-2">
                                                                <span className={`text-xs md:text-sm font-extrabold uppercase tracking-widest ${isToday ? 'text-amber-600' : 'text-slate-700'}`}>
                                                                    {DAY_NAMES[dow]}
                                                                </span>
                                                                <span className={`text-sm md:text-lg font-light ${isToday ? 'text-amber-600' : 'text-slate-600'}`}>
                                                                    {day.getDate()} {day.toLocaleDateString('es-CL',{month:'short'})}
                                                                </span>
                                                            </div>
                                                            {isToday && (
                                                                <span className="px-2 py-0.5 md:px-2.5 md:py-1 bg-amber-500 text-white text-[9px] md:text-[10px] font-bold uppercase tracking-widest rounded-full shadow-sm">
                                                                    Hoy
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                                
                                                <tr className="border-b border-slate-100 last:border-0 group">
                                                    
                                                    {/* TIMELINE CELL */}
                                                <td className="w-12 align-top border-r border-slate-100 bg-slate-50/30">
                                                    <div className="relative w-full" style={{ height: `${dayHoursArray.length * 40}px` }}>
                                                        {dayHoursArray.map((hour, i) => {
                                                            const isOvertime = hour > 18;
                                                            return (
                                                                <div 
                                                                    key={hour} 
                                                                    className={`absolute w-full h-[40px] flex items-center justify-center text-[10px] font-bold ${isOvertime ? 'bg-rose-50/50 text-rose-400 border-b border-rose-100/50' : 'text-slate-400'}`}
                                                                    style={{ top: `${i * 40}px` }}
                                                                >
                                                                    {hour.toString().padStart(2, '0')}:00
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </td>

                                                {/* Operator cells */}
                                                {visibleOperators.map(op => {
                                                    const cell = planner[op.id]?.[ds];
                                                    if (!cell) return <td key={op.id} className="border-r border-slate-100" />;

                                                    if (cell.blocked) {
                                                        return (
                                                            <td
                                                                key={op.id}
                                                                className="p-3 align-top border-r border-slate-100 bg-slate-100/50 relative cursor-pointer hover:bg-slate-200/50 transition-colors group/cell"
                                                                onClick={() => toggleBlock(op.id, ds)}
                                                                title="Clic para desbloquear"
                                                            >
                                                                <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4IiBoZWlnaHQ9IjgiPgo8cmVjdCB3aWR0aD0iOCIgaGVpZ2h0PSI4IiBmaWxsPSIjZmZmIiBmaWxsLW9wYWNpdHk9IjAiPjwvcmVjdD4KPHBhdGggZD0iTTAgMEw4IDhaTTAgOEw4IDBaIiBzdHJva2U9IiNlMmU4ZjAiIHN0cm9rZS13aWR0aD0iMSI+PC9wYXRoPgo8L3N2Zz4=')] opacity-50"></div>
                                                                <div className="relative h-full min-h-[100px] flex items-center justify-center">
                                                                    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 bg-white/80 backdrop-blur-sm px-3 py-1.5 rounded-lg shadow-sm group-hover/cell:text-slate-600 transition-colors">
                                                                        🔒 Sin atención / Bloqueado
                                                                    </span>
                                                                    {!previewMode && (
                                                                        <button className="absolute top-2 right-2 bg-white text-slate-500 border border-slate-200 px-2.5 py-1 rounded-md text-[10px] font-bold hover:bg-slate-50 hover:text-slate-800 transition-colors opacity-0 group-hover/cell:opacity-100 shadow-sm" onClick={(e) => { e.stopPropagation(); toggleBlock(op.id, ds); }}>
                                                                            Activar
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        );
                                                    }

                                                    return (
                                                        <td key={op.id} className="p-3 align-top border-r border-slate-100 hover:bg-slate-50/50 transition-colors min-h-[120px] relative">
                                                            
                                                            <div
                                                                className="relative w-full"
                                                                style={{ height: `${dayHoursArray.length * 40}px` }}
                                                                onDragOver={(e) => {
                                                                    if (!draggedPlannerTask || dayHoursArray.length === 0) return;
                                                                    e.preventDefault();
                                                                    e.dataTransfer.dropEffect = 'move';
                                                                    const rect = e.currentTarget.getBoundingClientRect();
                                                                    const slotIdx = Math.min(
                                                                        dayHoursArray.length - 1,
                                                                        Math.max(0, Math.floor((e.clientY - rect.top) / 40))
                                                                    );
                                                                    const targetHour = dayHoursArray[slotIdx];
                                                                    if (
                                                                        !dragOverSlot ||
                                                                        dragOverSlot.opId !== op.id ||
                                                                        dragOverSlot.day !== ds ||
                                                                        dragOverSlot.hour !== targetHour
                                                                    ) {
                                                                        setDragOverSlot({ opId: op.id, day: ds, hour: targetHour });
                                                                    }
                                                                }}
                                                                onDragLeave={(e) => {
                                                                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                                                        setDragOverSlot(null);
                                                                    }
                                                                }}
                                                                onDrop={(e) => {
                                                                    if (!draggedPlannerTask || dayHoursArray.length === 0) return;
                                                                    e.preventDefault();
                                                                    const rect = e.currentTarget.getBoundingClientRect();
                                                                    const slotIdx = Math.min(
                                                                        dayHoursArray.length - 1,
                                                                        Math.max(0, Math.floor((e.clientY - rect.top) / 40))
                                                                    );
                                                                    handleDropPlannerTask(op.id, ds, dayHoursArray[slotIdx]);
                                                                }}
                                                            >
                                                                {/* Grid Lines */}
                                                                {dayHoursArray.map((hour, i) => {
                                                                    const isOvertime = hour > 18;
                                                                    const isDropTarget =
                                                                        dragOverSlot?.opId === op.id &&
                                                                        dragOverSlot?.day === ds &&
                                                                        dragOverSlot?.hour === hour;
                                                                    return (
                                                                        <div 
                                                                            key={hour} 
                                                                            className={`absolute w-full border-t border-slate-100/70 transition-colors ${
                                                                                isDropTarget
                                                                                    ? 'bg-amber-100/80 ring-1 ring-inset ring-amber-400 z-[5]'
                                                                                    : isOvertime
                                                                                    ? 'bg-rose-50/30'
                                                                                    : ''
                                                                            }`}
                                                                            style={{ top: `${i * 40}px`, height: '40px', left: 0, right: 0 }}
                                                                        />
                                                                    );
                                                                })}
                                                                
                                                                {/* Tasks */}
                                                                {(() => {
                                                                    const overlays: any[] = [];
                                                                    const useSplitLayout = false;
                                                                    const layouts = computeTaskLayouts(cell.tasks);
                                                                    const overlayLayouts: Record<string, any> = {};

                                                                    return (
                                                                        <>
                                                                            {/* Production Tasks (Left Side if split) */}
                                                                            {cell.tasks.map((task, taskIdx) => {
                                                                                const layout = layouts[task.id] || { left: '4px', width: 'calc(100% - 8px)' };
                                                                                const startIdx = (task.startHour || 9) - (dayHoursArray[0] || 9);
                                                                                const top = Math.max(0, startIdx * 40);
                                                                                const height = (task.durationHours || 1) * 40;
                                                                                const style = TASK_ROW_STYLE[task.type] || { background: '#f1f5f9', borderLeft: '4px solid #64748b' };
                                                                                const isShort = (task.durationHours || 1) <= 1;
                                                                                const isLong = (task.durationHours || 1) >= 4;

                                                                                let finalLeft = layout.left;
                                                                                let finalWidth = layout.width;

                                                                                if (useSplitLayout) {
                                                                                    if (layout.left === '4px') {
                                                                                        finalLeft = '4px';
                                                                                        finalWidth = 'calc(50% - 6px)';
                                                                                    } else {
                                                                                        const leftPctMatch = layout.left.match(/calc\(([\d.]+)%/);
                                                                                        const widthPctMatch = layout.width.match(/calc\(([\d.]+)%/);
                                                                                        if (leftPctMatch && widthPctMatch) {
                                                                                            const leftPct = parseFloat(leftPctMatch[1]);
                                                                                            const widthPct = parseFloat(widthPctMatch[1]);
                                                                                            finalLeft = `calc(${leftPct * 0.5}% + 2px)`;
                                                                                            finalWidth = `calc(${widthPct * 0.5}% - 4px)`;
                                                                                        } else {
                                                                                            finalLeft = '4px';
                                                                                            finalWidth = 'calc(50% - 6px)';
                                                                                        }
                                                                                    }
                                                                                }

                                                                                return (
                                                                                    <div
                                                                                        key={task.id}
                                                                                        draggable
                                                                                        onDragStart={(e) => {
                                                                                            e.dataTransfer.effectAllowed = 'move';
                                                                                            e.dataTransfer.setData('text/plain', task.id);
                                                                                            setDraggedPlannerTask({ task, fromOpId: op.id, fromDay: ds });
                                                                                        }}
                                                                                        onDragEnd={() => {
                                                                                            setDraggedPlannerTask(null);
                                                                                            setDragOverSlot(null);
                                                                                        }}
                                                                                        className={`absolute rounded-lg border shadow-sm flex overflow-hidden bg-opacity-90 cursor-grab active:cursor-grabbing ${
                                                                                            draggedPlannerTask?.task.id === task.id ? 'opacity-40' : ''
                                                                                        } ${!previewMode ? 'hover:shadow-md hover:z-20 transition-all group/task' : 'hover:shadow-md transition-shadow'} ${isShort ? 'flex-row items-center px-2 py-1 gap-1.5' : 'flex-col p-2.5'}`}
                                                                                        style={{ 
                                                                                            top: `${top + 1}px`,
                                                                                            height: `${height - 2}px`,
                                                                                            backgroundColor: style.background, 
                                                                                            borderLeft: style.borderLeft,
                                                                                            borderColor: style.borderLeft,
                                                                                            left: finalLeft,
                                                                                            width: finalWidth,
                                                                                            zIndex: 10 + taskIdx
                                                                                        }}
                                                                                        onClick={() => !previewMode && openEdit(op.id, ds, task)}
                                                                                    >
                                                                                        <div className={`font-bold leading-tight text-slate-800 ${isShort ? 'text-[10.5px] truncate max-w-[50%]' : isLong ? 'text-sm mb-1' : 'text-xs mb-0.5'}`}>
                                                                                            {task.label}
                                                                                        </div>
                                                                                        <div className={`font-semibold text-slate-500/90 flex flex-wrap gap-x-1 ${isShort ? 'text-[9px] truncate flex-1' : 'text-[10px]'}`}>
                                                                                            {(() => {
                                                                                                const sH = task.startHour || 9;
                                                                                                const eH = sH + (task.durationHours || 1);
                                                                                                let text = `⏱ ${sH.toString().padStart(2, '0')}:00 - ${eH.toString().padStart(2, '0')}:00`;
                                                                                                if (!isShort) {
                                                                                                    text += ` (${task.durationHours || 1}h`;
                                                                                                    if (task.orderId) {
                                                                                                        const o = orders.find(ord => ord.id === task.orderId);
                                                                                                        if (o && o.estimated_hours) {
                                                                                                            text += ` / ${o.estimated_hours}h est.`;
                                                                                                        }
                                                                                                    }
                                                                                                    text += ')';
                                                                                                }
                                                                                                return text;
                                                                                            })()}
                                                                                        </div>
                                                                                        {isLong && (
                                                                                            <div className="mt-auto pt-2 border-t border-slate-200/50 text-[10px] text-slate-400 font-medium opacity-60">
                                                                                                Bloque extendido de {task.durationHours} horas
                                                                                            </div>
                                                                                        )}
                                                                                        {!previewMode && (
                                                                                            <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover/task:opacity-100 transition-opacity bg-white/80 rounded backdrop-blur-sm p-0.5">
                                                                                                <button className="p-1 text-slate-400 hover:text-slate-600 rounded" onClick={e => { e.stopPropagation(); openEdit(op.id, ds, task); }}><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg></button>
                                                                                                <button className="p-1 text-red-400 hover:text-red-600 rounded" onClick={e => { e.stopPropagation(); deleteTask(op.id, ds, task.id); }}><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg></button>
                                                                                            </div>
                                                                                        )}
                                                                                    </div>
                                                                                );
                                                                            })}

                                                                            {/* Overlay Appointments (Right Side) */}
                                                                            {overlays.map((o, oIdx) => {
                                                                                const oLayout = overlayLayouts[o.id] || { left: '4px', width: 'calc(100% - 8px)' };
                                                                                const startIdx = (o.startHour || 9) - (dayHoursArray[0] || 9);
                                                                                const top = Math.max(0, startIdx * 40);
                                                                                const height = (o.durationHours || 1) * 40;
                                                                                
                                                                                const OVERLAY_STYLE: Record<string, { background: string; borderLeft: string }> = {
                                                                                    cita: { background: 'rgba(219, 234, 254, 0.45)', borderLeft: '4px dashed #3b82f6' },
                                                                                    bloqueo: { background: 'rgba(254, 226, 226, 0.45)', borderLeft: '4px dashed #ef4444' },
                                                                                    entrega: { background: 'rgba(254, 243, 199, 0.45)', borderLeft: '4px dashed #f59e0b' }
                                                                                };
                                                                                const style = OVERLAY_STYLE[o.type] || { background: 'rgba(241, 245, 249, 0.45)', borderLeft: '4px dashed #64748b' };
                                                                                
                                                                                let finalLeft = oLayout.left;
                                                                                let finalWidth = oLayout.width;

                                                                                if (oLayout.left === '4px') {
                                                                                    finalLeft = 'calc(50% + 2px)';
                                                                                    finalWidth = 'calc(50% - 6px)';
                                                                                } else {
                                                                                    const leftPctMatch = oLayout.left.match(/calc\(([\d.]+)%/);
                                                                                    const widthPctMatch = oLayout.width.match(/calc\(([\d.]+)%/);
                                                                                    if (leftPctMatch && widthPctMatch) {
                                                                                        const leftPct = parseFloat(leftPctMatch[1]);
                                                                                        const widthPct = parseFloat(widthPctMatch[1]);
                                                                                        finalLeft = `calc(${50 + leftPct * 0.5}% + 2px)`;
                                                                                        finalWidth = `calc(${widthPct * 0.5}% - 4px)`;
                                                                                    } else {
                                                                                        finalLeft = 'calc(50% + 2px)';
                                                                                        finalWidth = 'calc(50% - 6px)';
                                                                                    }
                                                                                }

                                                                                const isShort = (o.durationHours || 1) <= 1;

                                                                                return (
                                                                                    <div
                                                                                        key={o.id}
                                                                                        className={`absolute rounded-lg border border-slate-200/50 shadow-sm flex overflow-hidden pointer-events-none ${isShort ? 'flex-row items-center px-2 py-1 gap-1.5' : 'flex-col p-2.5'}`}
                                                                                        style={{ 
                                                                                            top: `${top + 1}px`,
                                                                                            height: `${height - 2}px`,
                                                                                            backgroundColor: style.background, 
                                                                                            borderLeft: style.borderLeft,
                                                                                            borderColor: 'rgba(226, 232, 240, 0.3)',
                                                                                            left: finalLeft,
                                                                                            width: finalWidth,
                                                                                            zIndex: 5 + oIdx
                                                                                        }}
                                                                                        title={o.label}
                                                                                    >
                                                                                        <div className={`font-bold leading-tight text-slate-600/90 ${isShort ? 'text-[10px] truncate max-w-[50%]' : 'text-[11px] mb-0.5'}`}>
                                                                                            {o.label}
                                                                                        </div>
                                                                                        <div className={`font-semibold text-slate-500/80 ${isShort ? 'text-[8.5px] truncate flex-1' : 'text-[9.5px]'}`}>
                                                                                            ⏱ {o.time}
                                                                                        </div>
                                                                                    </div>
                                                                                );
                                                                            })}
                                                                        </>
                                                                    );
                                                                })()}
                                                            </div>
                                                            
                                                            {/* Actions */}
                                                            {!previewMode && (
                                                                <div className="mt-3 flex flex-col gap-1.5 relative z-10">
                                                                    <button 
                                                                        className="w-full py-2 border border-dashed border-slate-300 rounded-xl text-[10px] font-bold text-slate-400 hover:border-slate-400 hover:bg-slate-50 transition-all"
                                                                        onClick={() => openAdd(op.id, ds)}
                                                                    >
                                                                        ＋ Añadir tarea
                                                                    </button>
                                                                    <button 
                                                                        className="w-full text-center text-[9px] font-bold text-slate-300 uppercase tracking-widest hover:text-red-400 transition-colors"
                                                                        onClick={() => toggleBlock(op.id, ds)}
                                                                    >
                                                                        Bloquear día
                                                                    </button>
                                                                                </div>
                                                            )}
                                                        </td>
                                                    );
                                                })}
                                                </tr>
                                            </React.Fragment>
                                        );
                                    })}

                                    {/* ── MONTH VIEW ── */}
                                    {viewMode === 'month' && (
                                        <tr>
                                            <td colSpan={visibleOperators.length + 2} className="p-0">
                                                <div className="grid grid-cols-7 border-b border-slate-200">
                                                    {['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d => (
                                                        <div key={d} className="p-3 text-center border-r border-slate-200 last:border-0 font-extrabold text-slate-400 uppercase text-[11px] tracking-wider bg-slate-50">
                                                            {d}
                                                        </div>
                                                    ))}
                                                </div>
                                                <div className="grid grid-cols-7 grid-rows-5 bg-white">
                                                    {activeDays.map(day => {
                                                        const ds = dateStr(day);
                                                        const isToday = ds === todayStr;
                                                        const dow = day.getDay();
                                                        // Convert Sunday (0) to 7, so Monday is 1, Sunday is 7
                                                        const gridColumn = dow === 0 ? 7 : dow;
                                                        
                                                        // Collect all tasks for this day across all operators
                                                        const dayTasks: {op: Operator, task: Task}[] = [];
                                                        visibleOperators.forEach(op => {
                                                             const cell = planner[op.id]?.[ds];
                                                             if (cell && cell.tasks) {
                                                                 cell.tasks.forEach(t => dayTasks.push({op, task: t}));
                                                             }
                                                         });
                                                        
                                                        return (
                                                            <div 
                                                                key={ds} 
                                                                className={`min-h-[140px] p-2 border-r border-b border-slate-100 relative group/day cursor-pointer hover:bg-slate-50 transition-colors ${isToday ? 'bg-amber-50/30' : ''}`} 
                                                                style={day.getDate() === 1 ? { gridColumnStart: gridColumn } : {}}
                                                                onClick={() => { setAnchor(day); setViewMode('day'); }}
                                                            >
                                                                <div className={`text-sm font-bold mb-2 flex items-center justify-between ${isToday ? 'text-amber-600' : 'text-slate-400'}`}>
                                                                    <span>{day.getDate()}</span>
                                                                    {isToday && <span className="w-2 h-2 rounded-full bg-amber-500"></span>}
                                                                </div>
                                                                <div className="flex flex-col gap-1 overflow-y-auto max-h-[100px] custom-scrollbar">
                                                                    {dayTasks.map(({op, task}) => {
                                                                        const style = TASK_ROW_STYLE[task.type];
                                                                        return (
                                                                            <div 
                                                                                key={`${op.id}-${task.id}`} 
                                                                                className="text-[10px] p-1.5 rounded-md border border-slate-100 flex items-center gap-1.5 truncate cursor-pointer hover:shadow-sm" 
                                                                                style={{ backgroundColor: style.background, borderLeft: style.borderLeft }} 
                                                                                onClick={(e) => { 
                                                                                    e.stopPropagation(); 
                                                                                    if (!previewMode) openEdit(op.id, ds, task); 
                                                                                }}
                                                                            >
                                                                                <span className="font-extrabold truncate w-12 shrink-0">{op.name.split(' ')[0]}</span>
                                                                                <span className="truncate text-slate-600">{task.label}</span>
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                                {!previewMode && (
                                                                    <div className="absolute top-2 right-2 opacity-0 group-hover/day:opacity-100 transition-opacity">
                                                                        <button 
                                                                            className="p-1 bg-white border border-slate-200 rounded text-slate-400 hover:text-slate-600 shadow-sm" 
                                                                            onClick={(e) => { 
                                                                                e.stopPropagation(); 
                                                                                openAdd(operators[0]?.id, ds); 
                                                                            }} 
                                                                            title="Añadir a la primera operaria"
                                                                        >
                                                                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </td>
                                        </tr>
                                    )}

                                    {/* ── YEAR VIEW ── */}
                                    {viewMode === 'year' && (
                                        <tr>
                                            <td colSpan={operators.length + 1} className="p-6 bg-slate-50">
                                                <div className="grid grid-cols-3 gap-6">
                                                    {Array.from({ length: 12 }).map((_, m) => {
                                                        const monthDate = new Date(anchor.getFullYear(), m, 1);
                                                        const monthName = monthDate.toLocaleDateString('es-CL', { month: 'long' });
                                                        return (
                                                            <div key={m} className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 hover:shadow-md transition-shadow cursor-pointer" onClick={() => { setAnchor(monthDate); setViewMode('month'); }}>
                                                                <h3 className="font-bold text-slate-800 capitalize mb-3 text-center text-sm">{monthName}</h3>
                                                                <div className="grid grid-cols-7 gap-1 text-center">
                                                                    {['L','M','X','J','V','S','D'].map(d => <div key={d} className="text-[9px] font-extrabold text-slate-400">{d}</div>)}
                                                                    {/* Simple mini grid */}
                                                                    {Array.from({ length: new Date(anchor.getFullYear(), m + 1, 0).getDate() }).map((_, d) => {
                                                                        const dayDow = new Date(anchor.getFullYear(), m, d + 1).getDay();
                                                                        const gridCol = d === 0 ? (dayDow === 0 ? 7 : dayDow) : 'auto';
                                                                        return <div key={d} className="text-[10px] text-slate-500 py-1 hover:bg-slate-100 rounded" style={d === 0 ? { gridColumnStart: gridCol } : {}}>{d + 1}</div>
                                                                    })}
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

            </div>
                {/* ── PANEL DE TRABAJOS Y ENTREGAS EN TIEMPO REAL ───────────────────── */}
                {!loading && showGanttSplit && (
                    <ProjectGanttTimeline 
                        className="h-[38vh] shrink-0 mt-4 border-t border-x-0 border-b-0 border-slate-200 shadow-inner rounded-none" 
                        bodyHeightStyle={{ maxHeight: '100%' }}
                    />
                )}

            {/* ── MODAL (Tailwind) ─────────────────────────────────────────────────── */}
            {modal && (
                <div className="fixed inset-0 z-[999] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setModal(null)}>
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[680px] overflow-visible flex flex-col font-sans animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                        
                        {/* Header */}
                        <div className="bg-[#0f172a] text-white px-6 py-5 flex items-center justify-between rounded-t-2xl">
                            <h3 className="text-lg font-bold flex items-center gap-3 m-0">
                                <span className="text-orange-400">📅</span>
                                {modal.task ? 'Editar Tarea' : 'Nueva Tarea / Cita'}
                            </h3>
                        </div>

                        {/* Body */}
                        <div className="p-6 flex flex-col gap-5">
                            
                            {/* Type */}
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-3">
                                    Tipo de Actividad
                                </label>
                                <div className="grid grid-cols-4 gap-2">
                                    {TASK_TYPES.map(t => {
                                        const isActive = mType === t.key;
                                        let activeClasses = '';
                                        if (isActive) {
                                            if (t.key === 'costura') activeClasses = 'bg-[#0f172a] border-[#0f172a] text-white';
                                            else if (t.key === 'cita') activeClasses = 'bg-blue-600 border-blue-600 text-white';
                                            else if (t.key === 'entrega') activeClasses = 'bg-amber-500 border-amber-500 text-white';
                                            else if (t.key === 'bloqueo') activeClasses = 'bg-red-500 border-red-500 text-white';
                                        } else {
                                            activeClasses = 'bg-white border-slate-200 text-slate-600 hover:border-slate-300';
                                        }

                                        return (
                                            <button
                                                key={t.key}
                                                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border-2 text-xs font-semibold transition-all ${activeClasses}`}
                                                onClick={() => setMType(t.key)}
                                            >
                                                <span>{t.emoji}</span> <span className="hidden sm:inline">{t.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Operator and Day Selection */}
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                                        👩‍💼 Operaria
                                    </label>
                                    <select
                                        value={mOpId}
                                        onChange={e => setMOpId(e.target.value)}
                                        className="w-full border-2 border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:border-[#0f172a] transition-colors appearance-none bg-white cursor-pointer"
                                    >
                                        {operators.map(op => (
                                            <option key={op.id} value={op.id}>{op.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                                        📅 Día
                                    </label>
                                    <input
                                        type="date"
                                        value={mDay}
                                        onChange={e => setMDay(e.target.value)}
                                        className="w-full border-2 border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:border-[#0f172a] transition-colors bg-white cursor-pointer"
                                    />
                                </div>
                            </div>

                            {/* Duration and Start Hour */}
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                        <span className="text-slate-400">⏱</span> Tiempo (Ej: 2h, 45min)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Ej: 3h o 45min"
                                        value={mTime}
                                        onChange={e => setMTime(e.target.value)}
                                        onKeyDown={e => e.key === 'Enter' && mLabel.trim() && saveTask()}
                                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#0f172a] transition-colors"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                        <span className="text-slate-400">⏰</span> Hora de Inicio
                                    </label>
                                    <select
                                        value={mStartHour}
                                        onChange={e => setMStartHour(Number(e.target.value))}
                                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-700 focus:outline-none focus:border-[#0f172a] transition-colors appearance-none bg-white cursor-pointer"
                                    >
                                        {hoursArray.map(h => (
                                            <option key={h} value={h}>
                                                {h.toString().padStart(2, '0')}:00
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            {/* Label */}
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                                    Descripción del Trabajo / Cliente
                                </label>
                                <textarea
                                    placeholder="Ej: Blusa Amanda o Margarita: Vestido Negro, Bastas"
                                    value={mLabel}
                                    onChange={e => setMLabel(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && e.ctrlKey && saveTask()}
                                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#0f172a] transition-colors resize-y min-h-[90px]"
                                />
                            </div>

                            {/* Link Order */}
                            {mType === 'costura' && orders.length > 0 && (
                                <div className="relative" ref={dropdownRef}>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                                        🔗 Vincular a Orden del Sistema (opcional)
                                    </label>
                                    
                                    {/* Trigger Button */}
                                    <button
                                        type="button"
                                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm text-left text-slate-700 bg-white hover:border-[#0f172a] focus:outline-none transition-colors flex items-center justify-between"
                                        onClick={() => setDropdownOpen(!dropdownOpen)}
                                    >
                                        <span className="truncate">
                                            {(() => {
                                                if (!mOrderId) return '— Sin vincular (entrada manual) —';
                                                const o = orders.find(ord => ord.id === mOrderId);
                                                if (!o) return '— Sin vincular (entrada manual) —';
                                                const cust = o.customers?.full_name || 'Sin Cliente';
                                                const remaining = Number(Math.max(0, (o.estimated_hours || 0) - (o.scheduled_hours || 0)).toFixed(2));
                                                return `${cust} — ${o.description} (${remaining}h por agendar)`;
                                            })()}
                                        </span>
                                        <span className="text-slate-400 text-xs ml-2">▼</span>
                                    </button>

                                    {/* Custom Dropdown Content */}
                                    {dropdownOpen && (
                                        <div className="absolute bottom-full mb-2 left-0 right-0 bg-white border border-slate-200 rounded-2xl shadow-2xl z-[1002] flex flex-col overflow-hidden max-h-[500px] animate-in fade-in duration-100">
                                            {/* Search Bar & Tabs Header */}
                                            <div className="p-3 border-b border-slate-100 bg-slate-50 flex flex-col gap-2 shrink-0">
                                                <input
                                                    type="text"
                                                    placeholder="🔍 Buscar por cliente o prenda..."
                                                    value={searchQuery}
                                                    onChange={e => setSearchQuery(e.target.value)}
                                                    className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#0f172a]"
                                                />
                                                <div className="flex gap-1.5">
                                                    <button
                                                        type="button"
                                                        className={`flex-1 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md border transition-all ${filterMode === 'pending' ? 'bg-[#0f172a] border-[#0f172a] text-white' : 'bg-white border-slate-200 text-slate-500 hover:text-slate-750'}`}
                                                        onClick={() => setFilterMode('pending')}
                                                    >
                                                        ⚠️ Por Planificar
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={`flex-1 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md border transition-all ${filterMode === 'all' ? 'bg-[#0f172a] border-[#0f172a] text-white' : 'bg-white border-slate-200 text-slate-500 hover:text-slate-750'}`}
                                                        onClick={() => setFilterMode('all')}
                                                    >
                                                        ✓ Ver Todos
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Scrollable list grid */}
                                            <div className="overflow-y-auto flex-1 py-1">
                                                {/* Reset option */}
                                                <div
                                                    className="px-4 py-2 text-xs text-slate-500 font-bold hover:bg-slate-50 cursor-pointer border-b border-slate-100"
                                                    onClick={() => {
                                                        setMOrderId('');
                                                        setDropdownOpen(false);
                                                    }}
                                                >
                                                    — Sin vincular (entrada manual) —
                                                </div>

                                                {sortedAndFilteredOrders.map(o => {
                                                    const cust = o.customers?.full_name || 'Sin Cliente';
                                                    const desc = o.description || 'Prenda';
                                                    const est = o.estimated_hours || 0;
                                                    const rem = o.remaining;
                                                    const sched = Math.max(0, est - rem);
                                                    const progress = est > 0 ? (sched / est) * 100 : 0;
                                                    const isSelected = mOrderId === o.id;

                                                    // Color coding based on status
                                                    const progressColorClass = rem === 0 
                                                        ? 'bg-emerald-500' 
                                                        : rem === est 
                                                            ? 'bg-slate-300' 
                                                            : 'bg-amber-500';

                                                    return (
                                                        <div
                                                            key={o.id}
                                                            className={`px-4 py-2.5 hover:bg-slate-50 cursor-pointer border-b border-slate-50 last:border-b-0 transition-colors flex flex-col sm:grid sm:grid-cols-12 sm:gap-3 sm:items-center ${isSelected ? 'bg-slate-50 font-semibold' : ''}`}
                                                            onClick={() => {
                                                                setMOrderId(o.id);
                                                                const customer = o.customers?.full_name ? `${o.customers.full_name} - ` : '';
                                                                setMLabel(`${customer}${o.description || ''}`);
                                                                if (rem > 0) {
                                                                    setMTime(`${Math.min(rem, 8)}h`);
                                                                }
                                                                setDropdownOpen(false);
                                                            }}
                                                        >
                                                            {/* Desktop Columns Grid */}
                                                            <div className="sm:col-span-4 font-bold text-slate-800 text-[11px] sm:text-xs truncate" title={cust}>
                                                                {cust}
                                                            </div>
                                                            <div className="sm:col-span-4 text-slate-500 text-[10px] sm:text-[11px] truncate" title={desc}>
                                                                {desc}
                                                            </div>
                                                            <div className="sm:col-span-2 text-right text-slate-500 text-[10.5px] sm:text-xs font-mono whitespace-nowrap mt-0.5 sm:mt-0">
                                                                {rem}h de {est}h
                                                            </div>
                                                            <div className="sm:col-span-2 flex items-center justify-end gap-1.5 mt-1 sm:mt-0">
                                                                <div className="h-1.5 w-12 bg-slate-100 rounded-full overflow-hidden shrink-0 hidden sm:block">
                                                                    <div 
                                                                        className={`h-full rounded-full ${progressColorClass}`}
                                                                        style={{ width: `${progress}%` }}
                                                                    />
                                                                </div>
                                                                <span className={`text-[8.5px] font-bold px-1 py-0.5 rounded leading-none shrink-0 text-white ${progressColorClass}`}>
                                                                    {Math.round(progress)}%
                                                                </span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}

                                                {sortedAndFilteredOrders.length === 0 && (
                                                    <div className="p-4 text-center text-xs text-slate-400 italic">
                                                        No se encontraron órdenes
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                        </div>

                        {/* Footer */}
                        <div className="px-6 pb-6 flex gap-3 mt-auto">
                            {modal.task && (
                                <button
                                    className="flex-1 py-3.5 rounded-xl bg-red-50 text-red-600 border-2 border-red-100 font-bold hover:bg-red-100 transition-colors text-sm"
                                    onClick={() => { deleteTask(modal.opId, modal.day, modal.task!.id); setModal(null); }}
                                >
                                    Eliminar
                                </button>
                            )}
                            <button
                                className="flex-1 py-3.5 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 transition-colors text-sm"
                                onClick={() => setModal(null)}
                            >
                                Cancelar
                            </button>
                            <button
                                className="flex-1 py-3.5 rounded-xl bg-[#0f172a] text-white font-bold hover:bg-slate-800 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                onClick={saveTask}
                                disabled={!mLabel.trim()}
                            >
                                {modal.task ? 'Guardar' : 'Añadir'}
                            </button>
                        </div>

                    </div>
                </div>
            )}
        </div>

        <style>{`
            @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        `}</style>
        </>
    );
}
