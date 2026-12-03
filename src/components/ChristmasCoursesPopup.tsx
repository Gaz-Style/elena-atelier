'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X, Scissors } from 'lucide-react';

const EXCLUDED_PREFIXES = [
    '/admin',
    '/taller',
    '/portal-novias',
    '/portal-fiesta',
    '/pagar',
    '/presupuesto',
    '/cursos/inscripcion',
    '/login',
    '/opiniones',
];

function CornerPineOrnament({ className }: { className?: string }) {
    return (
        <svg
            viewBox="0 0 120 120"
            fill="none"
            className={className}
            aria-hidden="true"
        >
            {/* Pine needles */}
            <path d="M8 8 C32 14, 52 26, 70 46" stroke="#2d6a4f" strokeWidth="3" strokeLinecap="round" />
            <path d="M18 12 L26 2 M28 16 L38 6 M40 22 L52 13 M52 30 L64 23" stroke="#40916c" strokeWidth="2" strokeLinecap="round" />
            <path d="M14 20 L4 30 M24 26 L14 38 M36 34 L28 46 M48 42 L42 54" stroke="#2d6a4f" strokeWidth="2" strokeLinecap="round" />
            {/* Secondary branch */}
            <path d="M6 28 C18 46, 30 62, 46 76" stroke="#1b4332" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M16 42 L6 52 M24 52 L14 64 M34 62 L26 74" stroke="#40916c" strokeWidth="1.8" strokeLinecap="round" />
            {/* Gold ornament bauble */}
            <circle cx="52" cy="48" r="10" fill="url(#goldBauble)" stroke="#f3d98b" strokeWidth="1.2" />
            <rect x="49.5" y="35.5" width="5" height="3.5" rx="1" fill="#d4af37" />
            {/* Holly berries */}
            <circle cx="28" cy="24" r="4" fill="#c1121f" />
            <circle cx="35" cy="28" r="3.5" fill="#e63946" />
            <circle cx="29" cy="31" r="3.2" fill="#9b0d19" />
            {/* Sparkle */}
            <path d="M76 20 L78 26 L84 28 L78 30 L76 36 L74 30 L68 28 L74 26 Z" fill="#f3d98b" />
            <defs>
                <radialGradient id="goldBauble" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stopColor="#fff1b8" />
                    <stop offset="55%" stopColor="#d4af37" />
                    <stop offset="100%" stopColor="#8a6614" />
                </radialGradient>
            </defs>
        </svg>
    );
}

export default function ChristmasCoursesPopup() {
    const pathname = usePathname() || '/';
    const [open, setOpen] = useState(false);

    const isExcluded = EXCLUDED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

    useEffect(() => {
        if (isExcluded) {
            setOpen(false);
            return;
        }
        try {
            if (sessionStorage.getItem('elena_xmas_popup_v5')) return;
        } catch {
            // ignore storage access issues
        }
        const timer = setTimeout(() => setOpen(true), 600);
        return () => clearTimeout(timer);
    }, [isExcluded, pathname]);

    const handleClose = () => {
        setOpen(false);
        try {
            sessionStorage.setItem('elena_xmas_popup_v5', '1');
        } catch {
            // ignore
        }
    };

    if (!open || isExcluded) return null;

    return (
        <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300"
            onClick={handleClose}
        >
            <div
                className="relative w-full max-w-xl overflow-hidden rounded-sm border border-[#d4af37]/55 bg-gradient-to-br from-[#5c111d] via-[#350a12] to-[#132a1f] shadow-[0_25px_90px_rgba(92,17,29,0.65)] text-white"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Warm festive ambient glows */}
                <div className="pointer-events-none absolute -top-24 -left-24 w-64 h-64 rounded-full bg-[#c1121f]/30 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-24 -right-24 w-64 h-64 rounded-full bg-[#2d6a4f]/35 blur-3xl" />
                <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-[#d4af37]/10 blur-3xl" />

                {/* Subtle twinkling gold/snow dots */}
                <span className="pointer-events-none absolute top-12 left-16 w-1.5 h-1.5 rounded-full bg-[#f3d98b]/70 animate-pulse" />
                <span className="pointer-events-none absolute top-24 right-14 w-2 h-2 rounded-full bg-white/40 animate-pulse" />
                <span className="pointer-events-none absolute bottom-20 left-12 w-2 h-2 rounded-full bg-[#f3d98b]/50 animate-pulse" />
                <span className="pointer-events-none absolute bottom-14 right-20 w-1.5 h-1.5 rounded-full bg-white/50 animate-pulse" />

                {/* Inner champagne-gold double border */}
                <div className="relative z-10 m-3 sm:m-4 border border-[#d4af37]/45 px-6 py-8 sm:px-10 sm:py-10 text-center bg-black/20">
                    {/* Festive Pine & Gold Bauble Corners */}
                    <CornerPineOrnament className="pointer-events-none absolute -top-1 -left-1 w-24 h-24 sm:w-28 sm:h-28 opacity-95" />
                    <CornerPineOrnament className="pointer-events-none absolute -bottom-1 -right-1 w-24 h-24 sm:w-28 sm:h-28 rotate-180 opacity-95" />

                    <button
                        onClick={handleClose}
                        aria-label="Cerrar promoción de Navidad"
                        className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-black/40 hover:bg-black/70 border border-[#d4af37]/40 flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>

                    {/* Official Brand Wordmark (White, dominant over tagline) */}
                    <div className="mb-5 flex flex-col items-center">
                        <div className="flex flex-col items-stretch w-max mx-auto">
                            <div className="flex justify-between font-serif text-2xl sm:text-3xl font-black uppercase text-white leading-none tracking-[0.25em]">
                                <span>E</span><span>L</span><span>E</span><span>N</span><span>A</span>
                            </div>
                            <div className="font-sans text-[8px] sm:text-[9px] font-bold uppercase text-white/80 mt-1 text-center tracking-[0.38em]">
                                La Costurera
                            </div>
                        </div>
                    </div>

                    {/* Headline */}
                    <p className="font-serif italic text-4xl sm:text-5xl text-[#f7e7b4] leading-none mb-2 drop-shadow-[0_2px_12px_rgba(212,175,55,0.35)]">
                        Esta Navidad
                    </p>
                    <h2 className="font-serif text-lg sm:text-xl text-white font-normal leading-snug max-w-md mx-auto">
                        regala o regálate una experiencia y nuevo aprendizaje
                    </h2>

                    {/* Validity line */}
                    <div className="flex items-center justify-center gap-3 my-4 text-[10px] uppercase tracking-[0.28em] text-[#f3d98b]">
                        <span className="h-px w-8 bg-[#d4af37]/60" />
                        <span>Válido por todo diciembre</span>
                        <span className="h-px w-8 bg-[#d4af37]/60" />
                    </div>

                    {/* Single 30% OFF Gold Center Box */}
                    <div className="mx-auto max-w-[270px] rounded-sm border border-[#d4af37]/75 bg-[#1b070b]/80 px-6 py-4 backdrop-blur-sm shadow-[0_0_30px_rgba(212,175,55,0.15)]">
                        <p className="text-[10px] uppercase tracking-[0.25em] text-[#f3d98b] font-semibold flex items-center justify-center gap-1.5">
                            <Scissors className="w-3 h-3 text-[#d4af37]" /> Cursos de Costura
                        </p>
                        <div className="mt-1 flex items-baseline justify-center gap-1.5">
                            <span className="font-serif text-5xl font-bold text-white tracking-tight">30%</span>
                            <span className="font-serif italic text-xl text-emerald-400">dcto.</span>
                        </div>
                        <p className="text-[11px] text-white/80 mt-1">
                            Iniciación <strong className="text-[#f7e7b4]">$49.000</strong> · Confección <strong className="text-[#f7e7b4]">$73.500</strong>
                        </p>
                    </div>

                    <p className="text-[11px] text-white/75 mt-3">
                        El descuento ya está aplicado en cada curso · Vigencia 6 meses para regalo.
                    </p>

                    {/* Pill CTA */}
                    <div className="mt-5">
                        <Link
                            href="/cursos#cursos"
                            onClick={handleClose}
                            className="inline-flex items-center justify-center px-10 py-3.5 rounded-full bg-white text-[#350a12] font-bold text-xs uppercase tracking-[0.22em] hover:bg-[#f7e7b4] hover:scale-[1.02] transition-all shadow-lg"
                        >
                            VER CURSOS
                        </Link>
                    </div>

                    {/* Fine print */}
                    <p className="text-[10px] text-white/55 mt-5 leading-relaxed max-w-sm mx-auto">
                        Descuento válido en cursos presenciales seleccionados. No incluye Asesoría Personalizada ni cursos Próximamente.
                    </p>
                </div>
            </div>
        </div>
    );
}
