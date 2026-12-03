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
            if (sessionStorage.getItem('elena_xmas_popup_v3')) return;
        } catch {
            // ignore storage access issues
        }
        const timer = setTimeout(() => setOpen(true), 600);
        return () => clearTimeout(timer);
    }, [isExcluded, pathname]);

    const handleClose = () => {
        setOpen(false);
        try {
            sessionStorage.setItem('elena_xmas_popup_v3', '1');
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
                className="relative w-full max-w-xl overflow-hidden rounded-sm border border-[#C5A880]/40 bg-[#141414] shadow-[0_25px_80px_rgba(0,0,0,0.85)] text-white"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Editorial atelier background photo with dark luxury vignette */}
                <div className="absolute inset-0 z-0">
                    <img
                        src="/cursos-hero.png"
                        alt="Elena La Costurera Atelier"
                        className="w-full h-full object-cover opacity-25 scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-[#141414]/90 via-[#141414]/85 to-[#1b1210]/95" />
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_25%,#0d0d0d_100%)]" />
                </div>

                {/* Inner champagne-gold atelier frame */}
                <div className="relative z-10 m-3 sm:m-4 border border-[#C5A880]/30 px-6 py-8 sm:px-10 sm:py-10 text-center">
                    <button
                        onClick={handleClose}
                        aria-label="Cerrar promoción de Navidad"
                        className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-white/60 hover:text-white transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>

                    {/* Corner decorative stars / atelier accents */}
                    <span className="pointer-events-none absolute top-3 left-4 text-[#C5A880]/50 text-xs">✦</span>
                    <span className="pointer-events-none absolute bottom-3 left-4 text-[#C5A880]/50 text-xs">✦</span>
                    <span className="pointer-events-none absolute bottom-3 right-4 text-[#C5A880]/50 text-xs">✦</span>

                    {/* Brand Crest */}
                    <div className="mb-4 flex flex-col items-center">
                        <span className="font-serif text-xs tracking-[0.45em] uppercase text-[#C5A880] font-semibold">
                            ELENA
                        </span>
                        <span className="text-[8px] uppercase tracking-[0.35em] text-white/45 mt-0.5">
                            La Costurera · Vitacura
                        </span>
                    </div>

                    {/* Headline */}
                    <p className="font-serif italic text-3xl sm:text-4xl text-brand-sand leading-none mb-2">
                        Esta Navidad
                    </p>
                    <h2 className="font-serif text-lg sm:text-xl text-white font-normal leading-snug max-w-md mx-auto">
                        regala o regálate una experiencia y nuevo aprendizaje
                    </h2>

                    {/* Validity line */}
                    <div className="flex items-center justify-center gap-3 my-4 text-[10px] uppercase tracking-[0.28em] text-[#C5A880]">
                        <span className="h-px w-8 bg-[#C5A880]/40" />
                        <span>Válido por todo diciembre</span>
                        <span className="h-px w-8 bg-[#C5A880]/40" />
                    </div>

                    {/* Single 30% OFF Champagne-Gold Center Box */}
                    <div className="mx-auto max-w-[260px] rounded-sm border border-[#C5A880]/60 bg-black/45 px-6 py-4 backdrop-blur-sm shadow-inner">
                        <p className="text-[10px] uppercase tracking-[0.25em] text-white/70 font-semibold flex items-center justify-center gap-1.5">
                            <Scissors className="w-3 h-3 text-[#C5A880]" /> Cursos de Costura
                        </p>
                        <div className="mt-1 flex items-baseline justify-center gap-1.5">
                            <span className="font-serif text-5xl font-bold text-white tracking-tight">30%</span>
                            <span className="font-serif italic text-xl text-emerald-400">dcto.</span>
                        </div>
                        <p className="text-[11px] text-white/60 mt-1">
                            Iniciación <strong className="text-white">$49.000</strong> · Confección <strong className="text-white">$73.500</strong>
                        </p>
                    </div>

                    <p className="text-[11px] text-white/55 mt-3">
                        El descuento ya está aplicado en cada curso · Vigencia 6 meses para regalo.
                    </p>

                    {/* Pill CTA matching reference */}
                    <div className="mt-5">
                        <Link
                            href="/cursos#cursos"
                            onClick={handleClose}
                            className="inline-flex items-center justify-center px-10 py-3.5 rounded-full bg-brand-sand text-brand-charcoal font-bold text-xs uppercase tracking-[0.22em] hover:bg-white hover:scale-[1.02] transition-all shadow-lg"
                        >
                            VER CURSOS
                        </Link>
                    </div>

                    {/* Fine print */}
                    <p className="text-[10px] text-white/40 mt-5 leading-relaxed max-w-sm mx-auto">
                        Descuento válido en cursos presenciales seleccionados. No incluye Asesoría Personalizada ni cursos Próximamente.
                    </p>
                </div>
            </div>
        </div>
    );
}
