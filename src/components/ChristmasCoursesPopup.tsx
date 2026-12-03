'use client';

import React, { useEffect, useState } from 'react';
import { Gift, X, ChevronRight, Sparkles } from 'lucide-react';

export default function ChristmasCoursesPopup() {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        try {
            if (sessionStorage.getItem('elena_xmas_courses_popup_closed')) return;
        } catch {
            // ignore storage access issues
        }
        const timer = setTimeout(() => setOpen(true), 800);
        return () => clearTimeout(timer);
    }, []);

    const handleClose = () => {
        setOpen(false);
        try {
            sessionStorage.setItem('elena_xmas_courses_popup_closed', '1');
        } catch {
            // ignore
        }
    };

    if (!open) return null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-300"
            onClick={handleClose}
        >
            <div
                className="relative w-full max-w-lg overflow-hidden rounded-sm border border-emerald-500/35 bg-gradient-to-br from-emerald-950 via-[#1a1f1c] to-[#1A1A1A] p-7 md:p-9 shadow-2xl text-white"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    onClick={handleClose}
                    aria-label="Cerrar promoción de Navidad"
                    className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-white/60 hover:text-white transition-colors cursor-pointer"
                >
                    <X className="w-4 h-4" />
                </button>

                <div className="absolute -right-8 -bottom-8 opacity-10 pointer-events-none">
                    <Gift className="w-48 h-48 text-brand-sand" />
                </div>

                <div className="relative z-10 space-y-5">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-bold uppercase tracking-[0.25em]">
                        <Gift className="w-3.5 h-3.5" /> Especial Navidad · Vitacura
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-baseline gap-3">
                            <span className="font-serif text-5xl font-bold text-emerald-400">30% OFF</span>
                            <span className="text-xs uppercase tracking-widest text-brand-sand font-bold flex items-center gap-1">
                                <Sparkles className="w-3.5 h-3.5" /> En Cursos de Costura
                            </span>
                        </div>
                        <h2 className="font-serif text-2xl md:text-3xl text-white leading-snug">
                            Para ti o para regalar esta Navidad
                        </h2>
                    </div>

                    <p className="text-white/70 text-sm leading-relaxed">
                        Aprovecha el <strong className="text-white">30% de descuento</strong> en{' '}
                        <strong className="text-brand-sand">Iniciación a la Costura ($49.000)</strong> y{' '}
                        <strong className="text-brand-sand">Costura &amp; Confección ($73.500)</strong>.
                        Incluye todos los materiales y vigencia de 6 meses si lo compras como regalo.
                    </p>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                        <a
                            href="#cursos"
                            onClick={handleClose}
                            className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-4 bg-brand-sand text-brand-charcoal font-bold text-xs uppercase tracking-widest hover:bg-white transition-colors rounded-sm"
                        >
                            Ver Cursos con 30% OFF <ChevronRight className="w-4 h-4" />
                        </a>
                        <button
                            onClick={handleClose}
                            className="px-5 py-4 bg-white/5 border border-white/10 hover:bg-white/10 text-white/60 hover:text-white font-bold text-xs uppercase tracking-widest transition-colors rounded-sm cursor-pointer"
                        >
                            Cerrar
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
