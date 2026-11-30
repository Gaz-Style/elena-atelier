'use client';

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Sidebar from './Sidebar';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Menu, ArrowLeft } from 'lucide-react';

const moduleNames: Record<string, string> = {
  '/admin': 'Dashboard Central',
  '/admin/pos': 'Punto de Venta',
  '/admin/caja': 'Caja Diaria',
  '/admin/sales': 'Planilla de Ventas',
  '/admin/crm': 'CRM & Clienteling',
  '/admin/ai-agents': 'Orquestador de IA',
  '/admin/agenda': 'Agenda & Citas',
  '/admin/production': 'Gob. Producción',
  '/admin/catalog': 'Catálogo',
  '/admin/accounting': 'Contabilidad ERP',
  '/admin/logs': 'Sistema',
  '/admin/finance': 'Finanzas',
  '/admin/inventory': 'Inventario',
  '/admin/marketing': 'Marketing',
  '/admin/hr': 'Recursos Humanos',
  '/admin/quotes': 'Presupuestos',
  '/admin/planificador': 'Planificador',
  '/admin/taller-monitor': 'Monitor Taller'
};

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function AdminLayoutClient({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const isPlanificador = pathname?.startsWith('/admin/planificador');
  const isPOS = pathname === '/admin/pos';
  const isMonitor = pathname?.startsWith('/admin/taller-monitor');
  const isLogin = pathname === '/admin/login';
  const hideHeader = isPlanificador || isPOS || isMonitor || isLogin;

  useEffect(() => {
    // Add light background to body for admin pages to prevent dark background leakage
    document.body.classList.add('bg-zinc-50');
    document.body.classList.remove('bg-brand-charcoal');
    return () => {
      document.body.classList.remove('bg-zinc-50');
      document.body.classList.add('bg-brand-charcoal');
    };
  }, []);

  const currentModuleKey = Object.keys(moduleNames).find(key => 
    pathname === key || (key !== '/admin' && pathname?.startsWith(key))
  );
  const currentModuleName = currentModuleKey ? moduleNames[currentModuleKey] : 'Administración';
  
  return (
    <div className={cn(
      "flex min-h-screen w-full bg-zinc-50 text-zinc-800 font-sans selection:bg-zinc-200/60",
      !hideHeader && "lg:-mt-16"
    )}>
      
      {/* Mobile Top Bar */}
      {!isLogin && (
        <div className="lg:hidden fixed top-0 left-0 right-0 h-16 bg-white/95 backdrop-blur-md border-b border-zinc-200 z-40 flex items-center justify-between px-4">
        <div className="flex items-center gap-3">
          {pathname !== '/admin' && (
            <Link 
              href="/admin"
              aria-label="Volver al Dashboard Central"
              className="flex items-center justify-center w-11 h-11 -ml-2 rounded-lg text-zinc-700 hover:text-zinc-950 hover:bg-zinc-100 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
          )}
          <div className="flex flex-col">
            <span className="font-serif text-lg text-zinc-900 font-bold tracking-tight leading-none">ELENA</span>
            <span className="text-[11px] uppercase text-zinc-500 font-semibold tracking-wider mt-0.5">{currentModuleName}</span>
          </div>
        </div>
        <button 
          type="button"
          onClick={() => setIsMobileOpen(true)}
          aria-label="Abrir menú de navegación"
          className="w-11 h-11 flex items-center justify-center rounded-lg hover:bg-zinc-100 transition-colors"
        >
          <Menu size={22} className="text-zinc-800" />
        </button>
      </div>
      )}

      {!isLogin && (
        <Sidebar 
          isCollapsed={isCollapsed} 
          setIsCollapsed={setIsCollapsed} 
          isMobileOpen={isMobileOpen}
          setIsMobileOpen={setIsMobileOpen}
        />
      )}

      <div 
        className={cn(
            "flex-1 min-w-0 w-full transition-all duration-300 relative flex flex-col min-h-screen overflow-x-clip pt-16",
            hideHeader ? "lg:pt-0" : "lg:pt-16",
            !isLogin && (isCollapsed ? "ml-0 lg:ml-[80px]" : "ml-0 lg:ml-[280px]")
        )}
      >
        {children}
      </div>
    </div>
  );
}
