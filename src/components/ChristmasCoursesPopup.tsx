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
            if (sessionStorage.getItem('elena_xmas_popup_v7')) return;
        } catch {
            // ignore storage access issues
        }
        const timer = setTimeout(() => setOpen(true), 600);
        return () => clearTimeout(timer);
    }, [isExcluded, pathname]);

    const handleClose = () => {
        setOpen(false);
        try {
            sessionStorage.setItem('elena_xmas_popup_v7', '1');
        } catch {
            // ignore
        }
    };

    if (!open || isExcluded) return null;

    return (
        <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-300"
            onClick={handleClose}
        >
            <div
                className="relative w-full max-w-lg overflow-hidden rounded-sm border border-[#d4af37]/45 bg-gradient-to-br from-[#470d16] via-[#24060c] to-[#0f1f18] shadow-[0_30px_100px_rgba(0,0,0,0.9)] text-white"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Signature Elena Luxury Pass silhouette background */}
                <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden">
                    <img
                        src="/elena-torso-hd.png"
                        alt=""
                        className="h-full w-full object-cover object-center opacity-25 mix-blend-luminosity scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-[#470d16]/75 via-[#24060c]/65 to-[#0f1f18]/85" />
                </div>

                {/* Soft luxury velvet ambient glow */}
                <div className="pointer-events-none absolute -top-28 -left-28 w-72 h-72 rounded-full bg-[#9e1b2b]/25 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-28 -right-28 w-72 h-72 rounded-full bg-[#1b4332]/30 blur-3xl" />
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(212,175,55,0.08),transparent_60%)]" />

                {/* Inner architectural champagne-gold frame */}
                <div className="relative z-10 m-3.5 sm:m-5 border border-[#d4af37]/30 px-6 py-9 sm:px-10 sm:py-11 text-center bg-black/25">
                    {/* Delicate geometric gold corner brackets */}
                    <span className="pointer-events-none absolute top-0 left-0 w-4 h-4 border-t border-l border-[#d4af37]" />
                    <span className="pointer-events-none absolute top-0 right-0 w-4 h-4 border-t border-r border-[#d4af37]" />
                    <span className="pointer-events-none absolute bottom-0 left-0 w-4 h-4 border-b border-l border-[#d4af37]" />
                    <span className="pointer-events-none absolute bottom-0 right-0 w-4 h-4 border-b border-r border-[#d4af37]" />

                    <button
                        onClick={handleClose}
                        aria-label="Cerrar promoción de Navidad"
                        className="absolute top-3.5 right-3.5 z-20 w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 border border-white/15 flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>

                    {/* Exact Official Brand Wordmark (copied from Navbar.tsx) */}
                    <div className="mb-6 flex justify-center">
                        <div className="flex flex-col items-stretch justify-center w-max">
                            <div className="flex justify-between w-full font-serif text-2xl sm:text-3xl font-black uppercase text-white leading-none drop-shadow-sm">
                                <span>E</span><span>L</span><span>E</span><span>N</span><span>A</span>
                            </div>
                            <div
                                className="font-sans text-[0.65rem] sm:text-[0.72rem] font-bold uppercase text-white/75 mt-1 text-center"
                                style={{ letterSpacing: '0.35em', marginRight: '-0.35em' }}
                            >
                                La Costurera
                            </div>
                        </div>
                    </div>

                    {/* Headline */}
                    <p className="font-serif italic text-4xl sm:text-[42px] text-[#f5e1a4] leading-none mb-2.5 tracking-wide">
                        Esta Navidad
                    </p>
                    <h2 className="font-serif text-base sm:text-lg text-white/95 font-normal leading-relaxed max-w-sm mx-auto">
                        regala o regálate una experiencia y nuevo aprendizaje
                    </h2>

                    {/* Validity divider */}
                    <div className="flex items-center justify-center gap-3 my-5 text-[10px] uppercase tracking-[0.3em] text-[#d4af37]">
                        <span className="h-px w-8 bg-[#d4af37]/45" />
                        <span>Válido por todo diciembre</span>
                        <span className="h-px w-8 bg-[#d4af37]/45" />
                    </div>

                    {/* Single 30% OFF Gold Center Box */}
                    <div className="mx-auto max-w-[270px] rounded-sm border border-[#d4af37]/60 bg-[#140508]/80 px-6 py-5 backdrop-blur-sm shadow-[0_10px_35px_rgba(0,0,0,0.45)]">
                        <p className="text-[10px] uppercase tracking-[0.26em] text-[#e8cf88] font-medium flex items-center justify-center gap-1.5">
                            <Scissors className="w-3 h-3 text-[#d4af37]" /> Cursos de Costura
                        </p>
                        <div className="mt-1.5 flex items-baseline justify-center gap-2">
                            <span className="font-serif text-5xl font-bold text-white tracking-tight">30%</span>
                            <span className="font-serif italic text-xl text-emerald-400">dcto.</span>
                        </div>
                        <p className="text-[11px] text-white/75 mt-1.5">
                            Iniciación <strong className="text-white">$49.000</strong> · Confección <strong className="text-white">$73.500</strong>
                        </p>
                    </div>

                    <p className="text-[11px] text-white/65 mt-4">
                        El descuento ya está aplicado · Vigencia de 6 meses para regalo.
                    </p>

                    {/* Editorial Pill CTA */}
                    <div className="mt-6">
                        <Link
                            href="/cursos#cursos"
                            onClick={handleClose}
                            className="inline-flex items-center justify-center px-10 py-3.5 rounded-full bg-brand-sand text-brand-charcoal font-bold text-[11px] uppercase tracking-[0.25em] hover:bg-white hover:scale-[1.02] transition-all shadow-lg"
                        >
                            VER CURSOS
                        </Link>
                    </div>

                    {/* Fine print */}
                    <p className="text-[10px] text-white/45 mt-5 leading-relaxed max-w-xs mx-auto">
                        Válido en cursos presenciales seleccionados. No incluye Asesoría Personalizada ni cursos Próximamente.
                    </p>
                </div>
            </div>
        </div>
    );
}
