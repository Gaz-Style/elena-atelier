'use client';

import React, { useState, useTransition } from 'react';
import { BotLearning, addBotLearning, deleteBotLearning } from './actions';
import { Sparkles, Plus, Trash2, BookOpen, AlertCircle, CheckCircle, Lightbulb } from 'lucide-react';

interface Props {
    initialLearnings: BotLearning[];
}

export default function BotLearningsManager({ initialLearnings }: Props) {
    const [learnings, setLearnings] = useState<BotLearning[]>(initialLearnings);
    const [content, setContent] = useState('');
    const [category, setCategory] = useState<'regla_negocio' | 'aprendizaje' | 'servicio_domicilio'>('regla_negocio');
    const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [isPending, startTransition] = useTransition();

    const handleAddRule = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!content.trim()) return;

        const formData = new FormData();
        formData.append('content', content);
        formData.append('category', category);

        startTransition(async () => {
            const res = await addBotLearning(formData);
            if (res.error) {
                setFeedbackMessage({ type: 'error', text: res.error });
            } else {
                setFeedbackMessage({ type: 'success', text: 'Regla agregada exitosamente al conocimiento del bot.' });
                // Optimistic UI update
                const newRule: BotLearning = {
                    id: Date.now(),
                    category,
                    content,
                    created_at: new Date().toISOString()
                };
                setLearnings(prev => [newRule, ...prev]);
                setContent('');
                setTimeout(() => setFeedbackMessage(null), 4000);
            }
        });
    };

    const handleDelete = async (id: number) => {
        if (!confirm('¿Seguro que deseas eliminar esta regla del conocimiento de Elena?')) return;

        startTransition(async () => {
            const res = await deleteBotLearning(id);
            if (res.error) {
                setFeedbackMessage({ type: 'error', text: res.error });
            } else {
                setLearnings(prev => prev.filter(item => item.id !== id));
                setFeedbackMessage({ type: 'success', text: 'Regla eliminada del bot.' });
                setTimeout(() => setFeedbackMessage(null), 3000);
            }
        });
    };

    const quickTemplates = [
        {
            title: '🚗 Domicilio ($10.000)',
            cat: 'servicio_domicilio' as const,
            text: 'Las citas a domicilio tienen un valor promocional de $10.000, se atienden exclusivamente de Lunes a Viernes en bloques de 11:00, 14:30 o 17:00 hrs, y la modista asiste a tomar medidas y probar prendas.'
        },
        {
            title: '📍 No Tabancura si es domicilio',
            cat: 'regla_negocio' as const,
            text: 'Si el cliente entrega su dirección o solicita visita en su casa/depto, agendar como domicilio y NUNCA entregar la dirección de Av. Tabancura 1091.'
        },
        {
            title: '👗 Vestidos de Fiesta / Novia',
            cat: 'aprendizaje' as const,
            text: 'Para ajustes en vestidos de novia o fiesta de alta complejidad, indicar que se requiere una prueba inicial y agendar con al menos 20 a 30 días de anticipación.'
        }
    ];

    const getBadgeStyle = (cat: string) => {
        switch (cat) {
            case 'servicio_domicilio':
                return 'bg-purple-100 text-purple-800 border-purple-200';
            case 'aprendizaje':
                return 'bg-amber-100 text-amber-800 border-amber-200';
            case 'regla_negocio':
            default:
                return 'bg-blue-100 text-blue-800 border-blue-200';
        }
    };

    const getCategoryLabel = (cat: string) => {
        switch (cat) {
            case 'servicio_domicilio':
                return '🚗 Servicio a Domicilio';
            case 'aprendizaje':
                return '💡 Aprendizaje de Chat';
            case 'regla_negocio':
            default:
                return '📋 Regla de Negocio';
        }
    };

    return (
        <div className="bg-white rounded-xl border border-zinc-200/80 shadow-sm p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-100 pb-5">
                <div>
                    <div className="flex items-center gap-2 text-zinc-900">
                        <Sparkles className="w-5 h-5 text-amber-600" />
                        <h2 className="text-lg font-bold font-serif">Base de Aprendizaje y Reglas en Vivo</h2>
                    </div>
                    <p className="text-xs text-zinc-500 mt-1">
                        Todo lo que escribas aquí se inyecta en tiempo real al cerebro de Elena (DeepSeek y Gemini) antes de responder en WhatsApp.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-xs bg-zinc-100 text-zinc-700 px-3 py-1 rounded-full font-bold">
                        {learnings.length} {learnings.length === 1 ? 'regla activa' : 'reglas activas'}
                    </span>
                </div>
            </div>

            {feedbackMessage && (
                <div className={`p-3 rounded-lg text-xs font-medium flex items-center gap-2 ${
                    feedbackMessage.type === 'success' 
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}>
                    {feedbackMessage.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    <span>{feedbackMessage.text}</span>
                </div>
            )}

            {/* Quick Templates */}
            <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                    Plantillas rápidas para enseñar al bot:
                </span>
                <div className="flex flex-wrap gap-2">
                    {quickTemplates.map((qt, idx) => (
                        <button
                            key={idx}
                            type="button"
                            onClick={() => {
                                setContent(qt.text);
                                setCategory(qt.cat);
                            }}
                            className="text-xs bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 text-zinc-700 px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5"
                        >
                            <span>{qt.title}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* Add Rule Form */}
            <form onSubmit={handleAddRule} className="space-y-4 bg-zinc-50/70 p-4 rounded-xl border border-zinc-200/70">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-1">
                        <label className="block text-xs font-bold text-zinc-700 mb-1">Categoría</label>
                        <select
                            value={category}
                            onChange={(e) => setCategory(e.target.value as any)}
                            className="w-full text-xs bg-white border border-zinc-300 rounded-lg px-3 py-2 text-zinc-800 focus:outline-none focus:ring-2 focus:ring-brand-charcoal"
                        >
                            <option value="regla_negocio">📋 Regla de Negocio</option>
                            <option value="servicio_domicilio">🚗 Servicio Domicilio</option>
                            <option value="aprendizaje">💡 Aprendizaje Chat</option>
                        </select>
                    </div>

                    <div className="sm:col-span-3">
                        <label className="block text-xs font-bold text-zinc-700 mb-1">
                            Instrucción o lección para el bot
                        </label>
                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={content}
                                onChange={(e) => setContent(e.target.value)}
                                placeholder="Ej: Si la clienta pide delivery en fin de semana, explicar que solo se atiende Lun-Vie a $10.000."
                                className="flex-1 text-xs bg-white border border-zinc-300 rounded-lg px-3 py-2 text-zinc-800 focus:outline-none focus:ring-2 focus:ring-brand-charcoal"
                            />
                            <button
                                type="submit"
                                disabled={isPending || !content.trim()}
                                className="px-4 py-2 bg-brand-charcoal hover:bg-zinc-800 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1 whitespace-nowrap"
                            >
                                <Plus className="w-4 h-4" />
                                <span>{isPending ? 'Guardando...' : 'Enseñar Regla'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            </form>

            {/* Rules List */}
            <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Reglas en Memoria Activa ({learnings.length})
                </h3>

                {learnings.length === 0 ? (
                    <div className="text-center py-8 bg-zinc-50 rounded-xl border border-dashed border-zinc-200">
                        <BookOpen className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
                        <p className="text-xs text-zinc-500 font-medium">Aún no hay reglas personalizadas.</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">Usa una plantilla o escribe una instrucción arriba para entrenar a Elena.</p>
                    </div>
                ) : (
                    <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 overflow-hidden bg-white">
                        {learnings.map((item) => (
                            <div key={item.id} className="p-4 flex items-start justify-between gap-4 hover:bg-zinc-50/50 transition-colors">
                                <div className="space-y-1.5 flex-1">
                                    <div className="flex items-center gap-2">
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getBadgeStyle(item.category)}`}>
                                            {getCategoryLabel(item.category)}
                                        </span>
                                        <span className="text-[10px] text-zinc-400">
                                            {new Date(item.created_at).toLocaleDateString('es-CL', {
                                                day: 'numeric',
                                                month: 'short',
                                                year: 'numeric'
                                            })}
                                        </span>
                                    </div>
                                    <p className="text-xs text-zinc-800 leading-relaxed font-normal">
                                        {item.content}
                                    </p>
                                </div>
                                <button
                                    onClick={() => handleDelete(item.id)}
                                    title="Eliminar regla"
                                    className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
