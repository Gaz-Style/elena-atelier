'use client';

import React, { useState, useEffect } from 'react';
import { Settings, X, Check, AlertCircle, RefreshCw, Save, Plus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

const supabase = createClient();
import { updateAtelierConfigAction, getOperatorsAction, updateOperatorAction } from '../../pos/actions';

const DAYS_OF_WEEK = [
    { value: 1, label: 'Lunes' },
    { value: 2, label: 'Martes' },
    { value: 3, label: 'Miércoles' },
    { value: 4, label: 'Jueves' },
    { value: 5, label: 'Viernes' },
    { value: 6, label: 'Sábado' },
    { value: 0, label: 'Domingo' }
];

interface TallerGovernanceModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSaved?: () => void;
}

export default function TallerGovernanceModal({ isOpen, onClose, onSaved }: TallerGovernanceModalProps) {
    const [configTab, setConfigTab] = useState<'general' | 'operators'>('general');
    const [operators, setOperators] = useState<any[]>([]);
    const [config, setConfig] = useState({
        laborCapacity: 7,
        activeOperators: 3,
        bufferDays: 2,
        windowStart: '15:00:00',
        windowEnd: '18:00:00',
        allowedDays: [2, 4],
        workingDays: [1, 2, 3, 4, 5, 6],
        workshopHourStart: '09:00:00',
        workshopHourEnd: '18:00:00'
    });

    const [editingOperator, setEditingOperator] = useState<any | null>(null);
    const [operatorForm, setOperatorForm] = useState({
        id: '',
        name: '',
        dailyCapacity: 7,
        workingDays: [1, 2, 3, 4, 5, 6],
        status: 'active'
    });

    const [savingConfig, setSavingConfig] = useState(false);
    const [savingOperator, setSavingOperator] = useState(false);
    const [configMessage, setConfigMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    async function loadGovernanceData() {
        const [{ data: configData }, opsData] = await Promise.all([
            supabase.from('atelier_config').select('*').limit(1),
            getOperatorsAction()
        ]);
        if (configData && configData.length > 0) {
            const c = configData[0];
            setConfig({
                laborCapacity: Number(c.labor_capacity_per_operator_daily ?? 7),
                activeOperators: Number(c.total_active_operators ?? 3),
                bufferDays: Number(c.logistic_buffer_days ?? 2),
                windowStart: c.delivery_window_start ?? '15:00:00',
                windowEnd: c.delivery_window_end ?? '18:00:00',
                allowedDays: c.delivery_allowed_days ?? [2, 4],
                workingDays: c.workshop_working_days ?? [1, 2, 3, 4, 5, 6],
                workshopHourStart: c.workshop_working_hour_start ?? '09:00:00',
                workshopHourEnd: c.workshop_working_hour_end ?? '18:00:00'
            });
        }
        setOperators(Array.isArray(opsData) ? opsData : []);
    }

    useEffect(() => {
        if (isOpen) {
            loadGovernanceData();
            setConfigMessage(null);
            setEditingOperator(null);
        }
    }, [isOpen]);

    if (!isOpen) return null;

    async function handleSaveConfig(e: React.FormEvent) {
        e.preventDefault();
        setSavingConfig(true);
        setConfigMessage(null);

        const res = await updateAtelierConfigAction({
            laborCapacity: config.laborCapacity,
            activeOperators: config.activeOperators,
            bufferDays: config.bufferDays,
            windowStart: config.windowStart,
            windowEnd: config.windowEnd,
            allowedDays: config.allowedDays,
            workingDays: config.workingDays,
            workshopHourStart: config.workshopHourStart,
            workshopHourEnd: config.workshopHourEnd
        });

        setSavingConfig(false);
        if (res.success) {
            setConfigMessage({ type: 'success', text: 'Gobernanza guardada con éxito en base de datos' });
            setTimeout(() => setConfigMessage(null), 4000);
            if (onSaved) onSaved();
        } else {
            setConfigMessage({ type: 'error', text: 'Error al actualizar: ' + res.error });
        }
    }

    async function handleSaveOperator(e: React.FormEvent) {
        e.preventDefault();
        setSavingOperator(true);
        setConfigMessage(null);

        const res = await updateOperatorAction({
            id: operatorForm.id || undefined,
            name: operatorForm.name,
            dailyCapacity: operatorForm.dailyCapacity,
            workingDays: operatorForm.workingDays,
            status: operatorForm.status
        });

        setSavingOperator(false);
        if (res.success) {
            setConfigMessage({ type: 'success', text: `Costurera '${operatorForm.name}' guardada correctamente` });
            setTimeout(() => setConfigMessage(null), 4000);
            setEditingOperator(null);
            await loadGovernanceData();
            if (onSaved) onSaved();
        } else {
            setConfigMessage({ type: 'error', text: 'Error al guardar costurera: ' + res.error });
        }
    }

    const toggleWorkingDay = (day: number) => {
        const isSelected = config.workingDays.includes(day);
        const newDays = isSelected
            ? config.workingDays.filter(d => d !== day)
            : [...config.workingDays, day].sort();
        setConfig({ ...config, workingDays: newDays });
    };

    const toggleAllowedDay = (day: number) => {
        const isSelected = config.allowedDays.includes(day);
        const newDays = isSelected
            ? config.allowedDays.filter(d => d !== day)
            : [...config.allowedDays, day].sort();
        setConfig({ ...config, allowedDays: newDays });
    };

    const toggleOperatorFormDay = (day: number) => {
        const isSelected = operatorForm.workingDays.includes(day);
        const newDays = isSelected
            ? operatorForm.workingDays.filter(d => d !== day)
            : [...operatorForm.workingDays, day].sort();
        setOperatorForm({ ...operatorForm, workingDays: newDays });
    };

    const openEditOperator = (op: any) => {
        setOperatorForm({
            id: op.id,
            name: op.name,
            dailyCapacity: op.daily_hours_capacity,
            workingDays: op.working_days || [1, 2, 3, 4, 5, 6],
            status: op.status
        });
        setEditingOperator(op);
    };

    const openNewOperator = () => {
        setOperatorForm({
            id: '',
            name: '',
            dailyCapacity: 7,
            workingDays: [1, 2, 3, 4, 5, 6],
            status: 'active'
        });
        setEditingOperator({});
    };

    return (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm transition-opacity duration-300">
            <div className="absolute inset-0" onClick={onClose} />
            <div className="relative w-full max-w-2xl h-full bg-white border-l border-slate-200 shadow-2xl p-8 overflow-y-auto flex flex-col justify-between z-10">
                <div className="space-y-6">
                    <div className="flex justify-between items-start border-b border-slate-200 pb-5">
                        <div>
                            <div className="flex items-center gap-2 text-amber-600">
                                <Settings className="w-4 h-4" />
                                <span className="text-[10px] uppercase tracking-widest font-bold">Consola de Gobernanza</span>
                            </div>
                            <h2 className="font-serif text-2xl text-brand-charcoal font-bold mt-1">Configuración del Atelier</h2>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-slate-50 rounded-full transition-all"
                        >
                            <X className="w-6 h-6" />
                        </button>
                    </div>

                    <div className="flex border-b border-slate-200 gap-4">
                        <button
                            onClick={() => { setConfigTab('general'); setEditingOperator(null); }}
                            className={`pb-3 text-xs font-bold uppercase tracking-widest border-b-2 transition-all ${
                                configTab === 'general'
                                    ? 'border-amber-500 text-brand-charcoal'
                                    : 'border-transparent text-slate-400 hover:text-slate-700'
                            }`}
                        >
                            Gobernanza General
                        </button>
                        <button
                            onClick={() => setConfigTab('operators')}
                            className={`pb-3 text-xs font-bold uppercase tracking-widest border-b-2 transition-all ${
                                configTab === 'operators'
                                    ? 'border-amber-500 text-brand-charcoal'
                                    : 'border-transparent text-slate-400 hover:text-slate-700'
                            }`}
                        >
                            Fuerza Laboral (Costureras)
                        </button>
                    </div>

                    {configMessage && (
                        <div className={`p-4 rounded-lg text-xs font-medium border flex items-center gap-2 ${
                            configMessage.type === 'success'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                        }`}>
                            {configMessage.type === 'success' ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                            {configMessage.text}
                        </div>
                    )}

                    {configTab === 'general' && (
                        <form onSubmit={handleSaveConfig} className="space-y-6 pt-2">
                            <div className="space-y-4">
                                <h3 className="text-xs uppercase font-bold text-slate-700 tracking-wider border-b border-slate-100 pb-1">
                                    📆 Jornada Laboral del Taller
                                </h3>
                                <p className="text-[10px] text-slate-500">
                                    Selecciona los días laborables del taller para la confección. Los días no marcados serán omitidos en el cálculo progresivo de la fecha estimada.
                                </p>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {DAYS_OF_WEEK.map(day => {
                                        const isSelected = config.workingDays.includes(day.value);
                                        return (
                                            <button
                                                key={day.value}
                                                type="button"
                                                onClick={() => toggleWorkingDay(day.value)}
                                                className={`py-2 px-3 text-[10px] font-bold uppercase tracking-widest border transition-all rounded-lg flex items-center justify-between ${
                                                    isSelected
                                                        ? 'bg-amber-50 border-amber-300 text-amber-700'
                                                        : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                                                }`}
                                            >
                                                {day.label}
                                                {isSelected && <Check className="w-3.5 h-3.5" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="space-y-3 pt-2">
                                <label className="text-[10px] uppercase font-bold text-slate-700 tracking-wide block">
                                    ⏰ Horario Laboral del Taller (Inicio / Fin)
                                </label>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <span className="text-[8px] uppercase font-bold text-slate-400 block font-sans">Hora de Entrada</span>
                                        <input
                                            type="text"
                                            placeholder="09:00:00"
                                            value={config.workshopHourStart || '09:00:00'}
                                            onChange={(e) => setConfig({ ...config, workshopHourStart: e.target.value })}
                                            className="w-full bg-white border border-slate-200 focus:border-amber-500 outline-none text-slate-800 text-xs font-semibold px-4 py-2.5 rounded-lg transition-all"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <span className="text-[8px] uppercase font-bold text-slate-400 block font-sans">Hora de Salida</span>
                                        <input
                                            type="text"
                                            placeholder="18:00:00"
                                            value={config.workshopHourEnd || '18:00:00'}
                                            onChange={(e) => setConfig({ ...config, workshopHourEnd: e.target.value })}
                                            className="w-full bg-white border border-slate-200 focus:border-amber-500 outline-none text-slate-800 text-xs font-semibold px-4 py-2.5 rounded-lg transition-all"
                                            required
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-4 pt-2">
                                <h3 className="text-xs uppercase font-bold text-slate-700 tracking-wider border-b border-slate-100 pb-1">
                                    🛍️ Días de Despacho en Showroom
                                </h3>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {DAYS_OF_WEEK.map(day => {
                                        const isSelected = config.allowedDays.includes(day.value);
                                        return (
                                            <button
                                                key={day.value}
                                                type="button"
                                                onClick={() => toggleAllowedDay(day.value)}
                                                className={`py-2 px-3 text-[10px] font-bold uppercase tracking-widest border transition-all rounded-lg flex items-center justify-between ${
                                                    isSelected
                                                        ? 'bg-rose-50 border-rose-300 text-rose-700'
                                                        : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                                                }`}
                                            >
                                                {day.label}
                                                {isSelected && <Check className="w-3.5 h-3.5" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="space-y-4 pt-2">
                                <h3 className="text-xs uppercase font-bold text-slate-700 tracking-wider border-b border-slate-100 pb-1">
                                    Logística y Bloques Horarios de Showroom
                                </h3>
                                <div className="space-y-4">
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] uppercase font-bold text-slate-700 tracking-wide block">
                                            Buffer Logístico (Días Hábiles)
                                        </label>
                                        <input
                                            type="number"
                                            min="0"
                                            max="15"
                                            value={config.bufferDays}
                                            onChange={(e) => setConfig({ ...config, bufferDays: Number(e.target.value) })}
                                            className="w-full bg-white border border-slate-200 focus:border-amber-500 outline-none text-slate-800 text-xs font-semibold px-4 py-2.5 rounded-lg transition-all"
                                            required
                                        />
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] uppercase font-bold text-slate-700 tracking-wide block">
                                                Horario de Despacho (Inicio)
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="15:00:00"
                                                value={config.windowStart}
                                                onChange={(e) => setConfig({ ...config, windowStart: e.target.value })}
                                                className="w-full bg-white border border-slate-200 focus:border-amber-500 outline-none text-slate-800 text-xs font-semibold px-4 py-2.5 rounded-lg transition-all"
                                                required
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] uppercase font-bold text-slate-700 tracking-wide block">
                                                Horario de Despacho (Fin)
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="18:00:00"
                                                value={config.windowEnd}
                                                onChange={(e) => setConfig({ ...config, windowEnd: e.target.value })}
                                                className="w-full bg-white border border-slate-200 focus:border-amber-500 outline-none text-slate-800 text-xs font-semibold px-4 py-2.5 rounded-lg transition-all"
                                                required
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={savingConfig}
                                className="w-full bg-amber-500 hover:bg-amber-600 disabled:bg-amber-500/50 text-white py-3.5 rounded-lg text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-sm mt-8"
                            >
                                {savingConfig ? (
                                    <>
                                        <RefreshCw className="w-4 h-4 animate-spin" /> Guardando Cambios...
                                    </>
                                ) : (
                                    <>
                                        <Save className="w-4 h-4" /> Guardar Reglas de Operación
                                    </>
                                )}
                            </button>
                        </form>
                    )}

                    {configTab === 'operators' && (
                        <div className="space-y-6 pt-2">
                            {editingOperator === null ? (
                                <div className="space-y-4">
                                    <div className="flex justify-between items-center">
                                        <h3 className="text-xs uppercase font-bold text-slate-500 tracking-wider">
                                            Costureras Registradas ({operators.length})
                                        </h3>
                                        <button
                                            onClick={openNewOperator}
                                            className="bg-amber-50 border border-amber-300 text-amber-700 hover:bg-amber-100 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center gap-1 transition-all"
                                        >
                                            <Plus className="w-3.5 h-3.5" /> Agregar Costurera
                                        </button>
                                    </div>

                                    <div className="space-y-3">
                                        {operators.map(op => (
                                            <div key={op.id} className="bg-slate-50 border border-slate-200 p-4 rounded-lg flex justify-between items-center">
                                                <div>
                                                    <h4 className="font-semibold text-slate-800 text-sm">{op.name}</h4>
                                                    <p className="text-[10px] text-slate-500 mt-1">
                                                        Capacidad: <strong className="text-amber-700">{op.daily_hours_capacity}h/día</strong> • Jornada: {op.working_days ? `${op.working_days.length} días` : '0 días'}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <span className={`text-[9px] uppercase font-bold tracking-widest px-2.5 py-1 rounded-lg ${
                                                        op.status === 'active'
                                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                            : 'bg-orange-50 text-orange-700 border border-orange-200'
                                                    }`}>
                                                        {op.status === 'active' ? 'Activa' : op.status === 'inactive' ? 'Inactiva' : 'Vacaciones'}
                                                    </span>
                                                    <button
                                                        onClick={() => openEditOperator(op)}
                                                        className="text-xs font-bold uppercase tracking-widest text-amber-600 hover:text-amber-700"
                                                    >
                                                        Editar
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <form onSubmit={handleSaveOperator} className="space-y-5 bg-slate-50 p-5 border border-slate-200 rounded-lg">
                                    <div className="flex justify-between items-center border-b border-slate-200 pb-3 mb-2">
                                        <h4 className="text-sm font-serif font-bold text-slate-800">
                                            {operatorForm.id ? `Editar Costurera: ${operatorForm.name}` : 'Registrar Nueva Costurera'}
                                        </h4>
                                        <button
                                            type="button"
                                            onClick={() => setEditingOperator(null)}
                                            className="text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-slate-700"
                                        >
                                            Cancelar
                                        </button>
                                    </div>

                                    <div className="space-y-4">
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] uppercase font-bold text-slate-700 tracking-wide block">Nombre Completo</label>
                                            <input
                                                type="text"
                                                value={operatorForm.name}
                                                onChange={(e) => setOperatorForm({ ...operatorForm, name: e.target.value })}
                                                className="w-full bg-white border border-slate-200 focus:border-amber-500 outline-none text-slate-800 text-xs font-semibold px-4 py-2.5 rounded-lg transition-all"
                                                required
                                            />
                                        </div>

                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <label className="text-[10px] uppercase font-bold text-slate-700 tracking-wide block">Horas de Costura (por día)</label>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max="24"
                                                    value={operatorForm.dailyCapacity}
                                                    onChange={(e) => setOperatorForm({ ...operatorForm, dailyCapacity: Number(e.target.value) })}
                                                    className="w-full bg-white border border-slate-200 focus:border-amber-500 outline-none text-slate-800 text-xs font-semibold px-4 py-2.5 rounded-lg transition-all"
                                                    required
                                                />
                                            </div>

                                            <div className="space-y-1.5">
                                                <label className="text-[10px] uppercase font-bold text-slate-700 tracking-wide block">Estado del Perfil</label>
                                                <select
                                                    value={operatorForm.status}
                                                    onChange={(e) => setOperatorForm({ ...operatorForm, status: e.target.value })}
                                                    className="w-full bg-white border border-slate-200 focus:border-amber-500 outline-none text-slate-800 text-xs font-semibold px-4 py-2.5 rounded-lg transition-all cursor-pointer"
                                                >
                                                    <option value="active">Activa (Disponible)</option>
                                                    <option value="vacation">Vacaciones</option>
                                                    <option value="inactive">Inactiva / Omitir de cálculos</option>
                                                </select>
                                            </div>
                                        </div>

                                        <div className="space-y-3.5 pt-2">
                                            <label className="text-[10px] uppercase font-bold text-slate-700 tracking-wide block">📆 Jornada Laboral Propia de la Costurera</label>
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                {DAYS_OF_WEEK.map(day => {
                                                    const isSelected = operatorForm.workingDays.includes(day.value);
                                                    return (
                                                        <button
                                                            key={day.value}
                                                            type="button"
                                                            onClick={() => toggleOperatorFormDay(day.value)}
                                                            className={`py-1.5 px-2 text-[9px] font-bold uppercase tracking-widest border transition-all rounded-lg flex items-center justify-between ${
                                                                isSelected
                                                                    ? 'bg-amber-50 border-amber-300 text-amber-700'
                                                                    : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                                                            }`}
                                                        >
                                                            {day.label.slice(0, 3)}
                                                            {isSelected && <Check className="w-3.5 h-3.5" />}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={savingOperator}
                                        className="w-full bg-amber-500 hover:bg-amber-600 disabled:bg-amber-500/50 text-white py-3 rounded-lg text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all mt-4 shadow-sm"
                                    >
                                        {savingOperator ? (
                                            <>
                                                <RefreshCw className="w-4 h-4 animate-spin" /> Guardando Costurera...
                                            </>
                                        ) : (
                                            <>
                                                <Save className="w-4 h-4" /> Guardar Perfil de Costurera
                                            </>
                                        )}
                                    </button>
                                </form>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
