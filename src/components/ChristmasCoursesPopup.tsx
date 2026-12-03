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
            if (sessionStorage.getItem('elena_xmas_popup_v8')) return;
        } catch {
            // ignore storage access issues
        }
        const timer = setTimeout(() => setOpen(true), 600);
        return () => clearTimeout(timer);
    }, [isExcluded, pathname]);

    const handleClose = () => {
        setOpen(false);
        try {
            sessionStorage.setItem('elena_xmas_popup_v8', '1');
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
                className="relative w-full max-w-3xl overflow-hidden rounded-sm border border-[#d4af37]/50 shadow-[0_30px_100px_rgba(0,0,0,0.9)] bg-[#141414]"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    onClick={handleClose}
                    aria-label="Cerrar promoción de Navidad"
                    className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 border border-white/25 flex items-center justify-center text-white transition-colors cursor-pointer shadow-lg"
                >
                    <X className="w-4 h-4" />
                </button>

                <Link
                    href="/cursos#cursos"
                    onClick={handleClose}
                    className="relative block group cursor-pointer"
                >
                    <img
                        src="/popup-navidad-cursos.jpg"
                        alt="Elena La Costurera - Esta Navidad Cursos de Costura 30% OFF"
                        className="w-full h-auto block"
                    />
                    {/* Interactive tactile highlight over "RESERVA TU CUPO" */}
                    <span
                        aria-hidden="true"
                        className="absolute left-[59.3%] top-[77.5%] w-[25.5%] h-[9.2%] rounded-full border border-[#f5e1a4]/60 shadow-[0_0_20px_rgba(212,175,55,0.35)] bg-white/0 group-hover:bg-white/15 group-hover:scale-[1.06] group-hover:border-[#f5e1a4] group-hover:shadow-[0_0_30px_rgba(245,225,164,0.7)] active:scale-95 transition-all duration-300"
                    />
                </Link>
            </div>
        </div>
    );
}
