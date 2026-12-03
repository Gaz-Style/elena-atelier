'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';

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
            if (sessionStorage.getItem('elena_xmas_popup_v13')) return;
        } catch {
            // ignore storage access issues
        }
        const timer = setTimeout(() => setOpen(true), 600);
        return () => clearTimeout(timer);
    }, [isExcluded, pathname]);

    const handleClose = () => {
        setOpen(false);
        try {
            sessionStorage.setItem('elena_xmas_popup_v13', '1');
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
                className="relative w-full max-w-[380px] md:max-w-3xl overflow-hidden rounded-sm border border-[#d4af37]/50 shadow-[0_30px_100px_rgba(0,0,0,0.9)] bg-[#faf5ec]"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    onClick={handleClose}
                    aria-label="Cerrar promoción de Navidad"
                    className="absolute top-3 right-3 z-30 w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 border border-white/25 flex items-center justify-center text-white transition-colors cursor-pointer shadow-lg"
                >
                    <X className="w-4 h-4" />
                </button>

                {/* Mobile composition: Christmas tree on left + crisp centered course info (NO Elena photo) */}
                <div className="relative md:hidden bg-gradient-to-br from-[#f6ede0] via-[#faf5ec] to-[#fdfaf4] text-[#2a1b16] p-3.5">
                    {/* Left Christmas tree fading smoothly into warm cream */}
                    <div className="pointer-events-none absolute inset-y-0 left-0 w-24 overflow-hidden">
                        <img
                            src="/popup-navidad-arbol.jpg"
                            alt=""
                            className="h-full w-full object-cover object-left opacity-85"
                        />
                        <div className="absolute inset-y-0 right-0 w-14 bg-gradient-to-r from-transparent to-[#faf5ec]" />
                    </div>

                    {/* Soft golden bokeh lights on right */}
                    <div className="pointer-events-none absolute top-6 right-6 w-16 h-16 rounded-full bg-[#f5e1a4]/35 blur-xl" />
                    <div className="pointer-events-none absolute bottom-10 right-10 w-20 h-20 rounded-full bg-[#f5e1a4]/30 blur-xl" />

                    {/* Inner thin gold architectural frame */}
                    <div className="relative z-10 border border-[#c5a880] px-5 py-8 text-center bg-[#faf5ec]/65 backdrop-blur-[1px]">
                        {/* Exact Official Brand Wordmark */}
                        <div className="mb-4 flex justify-center">
                            <div className="flex flex-col items-stretch justify-center w-max">
                                <div className="flex justify-between w-full font-serif text-2xl font-black uppercase text-[#2a1b16] leading-none">
                                    <span>E</span><span>L</span><span>E</span><span>N</span><span>A</span>
                                </div>
                                <div
                                    className="font-sans text-[0.6rem] font-bold uppercase text-[#3d2922] mt-1 text-center"
                                    style={{ letterSpacing: '0.35em', marginRight: '-0.35em' }}
                                >
                                    La Costurera
                                </div>
                            </div>
                        </div>

                        <p className="font-serif italic text-3xl text-[#a67c37] leading-none mb-2">
                            Esta Navidad
                        </p>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#2a1b16]">
                            Cursos de Costura
                        </p>

                        <div className="my-2.5 font-serif text-5xl font-bold text-[#6e1120] tracking-tight leading-none">
                            30% OFF
                        </div>

                        <div className="space-y-1 text-[13px] leading-snug text-[#3b2922] mt-3">
                            <p className="font-semibold">Desde $49.000 · Materiales incluidos</p>
                            <p className="text-[#5a443b]">Vitacura · Válido todo diciembre</p>
                        </div>

                        <div className="mt-6 flex justify-center">
                            <Link
                                href="/cursos#cursos"
                                onClick={handleClose}
                                className="w-full max-w-[240px] py-3.5 rounded-full bg-gradient-to-b from-[#7b1424] to-[#5a0d19] hover:from-[#92182b] hover:to-[#6d101f] text-white border border-[#d4af37]/85 shadow-[0_6px_20px_rgba(90,13,25,0.35)] active:scale-95 transition-all duration-200 flex items-center justify-center font-sans font-semibold text-xs uppercase tracking-[0.2em]"
                            >
                                Reserva tu cupo
                            </Link>
                        </div>
                    </div>
                </div>

                {/* Desktop horizontal editorial popup */}
                <div className="relative hidden md:block">
                    <img
                        src="/popup-navidad-cursos.jpg"
                        alt="Elena La Costurera - Esta Navidad Cursos de Costura 30% OFF"
                        className="w-full h-auto block select-none"
                    />
                    <div className="absolute left-[58%] right-[8.5%] top-[80.8%] bottom-[9.2%] flex items-center justify-center">
                        <Link
                            href="/cursos#cursos"
                            onClick={handleClose}
                            className="w-full h-full max-w-[290px] rounded-full bg-gradient-to-b from-[#7b1424] to-[#5a0d19] hover:from-[#92182b] hover:to-[#6d101f] text-white border border-[#d4af37]/85 shadow-[0_6px_20px_rgba(90,13,25,0.38)] hover:shadow-[0_10px_28px_rgba(123,20,36,0.55)] hover:-translate-y-0.5 hover:scale-[1.03] active:scale-95 transition-all duration-200 flex items-center justify-center gap-2 font-sans font-semibold text-xs lg:text-sm uppercase tracking-[0.18em] cursor-pointer"
                        >
                            <span>Reserva tu cupo</span>
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
