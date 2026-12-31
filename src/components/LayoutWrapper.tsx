'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import Navbar from './Navbar';
import Footer from './Footer';

export default function LayoutWrapper({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const isPagar = pathname?.startsWith('/pagar');
    const isPortal = pathname?.startsWith('/portal-novias') || pathname?.startsWith('/portal-fiesta');
    const isAdmin = pathname?.startsWith('/admin');
    const isOpiniones = pathname?.startsWith('/opiniones');
    const isTaller = pathname?.startsWith('/taller');
    const isBitacora = pathname?.startsWith('/bitacora-julieta');
    const hideNavFooter = isPagar || isPortal || isAdmin || isOpiniones || isTaller || isBitacora;

    return (
        <>
            {!hideNavFooter && <Navbar />}
            <main className={!hideNavFooter ? "pt-20 flex-grow" : "flex-grow"}>
                {children}
            </main>
            {!hideNavFooter && <Footer />}
        </>
    );
}
