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

    // Mostrar únicamente en la página principal de clases (/cursos) para no interrumpir arreglos, novias ni portada
    const isExcluded = pathname !== '/cursos';

    useEffect(() => {
        if (isExcluded) {
            setOpen(false);
            return;
        }
        try {
            if (sessionStorage.getItem('elena_xmas_popup_v18')) return;
        } catch {
            // ignore storage access issues
        }
        const timer = setTimeout(() => setOpen(true), 600);
        return () => clearTimeout(timer);
    }, [isExcluded, pathname]);

    const handleClose = () => {
        setOpen(false);
        try {
            sessionStorage.setItem('elena_xmas_popup_v18', '1');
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

                {/* Mobile crisp PDF-rendered popup + real interactive CTA button */}
                <div className="relative md:hidden">
                    <img
                        src="/popup-navidad-cursos-mobile.jpg"
                        alt="Elena La Costurera - Esta Navidad Cursos de Costura 30% OFF"
                        className="w-full h-auto block select-none"
                    />
                    <div className="absolute left-[18%] right-[12%] top-[80.5%] bottom-[8.5%] flex items-center justify-center">
                        <Link
                            href="/cursos#cursos"
                            onClick={handleClose}
                            className="w-full h-full max-w-[260px] max-h-[50px] rounded-full bg-gradient-to-b from-[#7b1424] to-[#5a0d19] hover:from-[#92182b] hover:to-[#6d101f] text-white border border-[#d4af37]/85 shadow-[0_6px_20px_rgba(90,13,25,0.38)] active:scale-95 transition-all duration-200 flex items-center justify-center font-sans font-semibold text-xs uppercase tracking-[0.18em] cursor-pointer"
                        >
                            <span>Reserva tu cupo</span>
                        </Link>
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
