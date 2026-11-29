'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, ArrowLeft, Plus } from 'lucide-react';

import { logoutAction } from '@/app/admin/login/actions';

interface AdminHeaderProps {
  hasUser: boolean;
}

const moduleNames: Record<string, string> = {
  '/admin': 'Dashboard Central',
  '/admin/pos': 'Punto de Venta',
  '/admin/caja': 'Caja Diaria',
  '/admin/sales': 'Planilla de Ventas',
  '/admin/crm': 'CRM & Clienteling',
  '/admin/ai-agents': 'Orquestador de IA',
  '/admin/agenda': 'Agenda & Citas',
  '/admin/production': 'Gobernanza de Producción',
  '/admin/catalog': 'Catálogo de Servicios',
  '/admin/accounting': 'Contabilidad ERP',
  '/admin/logs': 'Sistema y Logs',
  '/admin/finance': 'Finanzas & Contabilidad',
  '/admin/inventory': 'Inventario General',
  '/admin/marketing': 'Crecimiento & Marketing',
  '/admin/hr': 'Recursos Humanos',
  '/admin/quotes': 'Presupuestos y Cotizaciones',
  '/admin/planificador': 'Planificador Semanal'
};

export default function AdminHeader({ hasUser }: AdminHeaderProps) {
  const pathname = usePathname();
  const isSubpage = pathname !== '/admin';
  const isPlanificador = pathname?.startsWith('/admin/planificador');
  const isPOS = pathname === '/admin/pos';
  const isLogin = pathname === '/admin/login';

  // Find matching module name
  if (isPlanificador || isPOS || isLogin) return null;
  const currentModuleKey = Object.keys(moduleNames).find(key => 
    pathname === key || (key !== '/admin' && pathname?.startsWith(key))
  );
  const currentModuleName = currentModuleKey ? moduleNames[currentModuleKey] : 'Administración';


  return (
    <header className="hidden lg:flex sticky top-0 w-full h-16 bg-white/95 backdrop-blur-md border-b border-zinc-200 z-40 items-center justify-between px-6 md:px-8">
      <div className="flex items-center gap-3">
        {hasUser && isSubpage && (
          <Link 
            href="/admin"
            aria-label="Volver al Dashboard Central"
            className="flex items-center justify-center w-9 h-9 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 hover:text-zinc-950 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
        )}
        <div className="flex flex-col">
          <span className="text-[11px] uppercase text-zinc-500 font-semibold tracking-wider leading-none">Elena La Costurera</span>
          <span className="text-sm font-semibold text-zinc-900 mt-0.5">{currentModuleName}</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {hasUser && (
          <>
            <Link
              href="/admin/pos"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nueva Venta</span>
            </Link>

            <form action={logoutAction}>
              <button 
                type="submit"
                aria-label="Cerrar Sesión"
                className="flex items-center gap-2 h-9 text-xs font-semibold text-zinc-700 hover:text-zinc-950 transition-colors px-3 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100"
              >
                <span className="hidden md:inline">Cerrar Sesión</span>
                <LogOut className="w-3.5 h-3.5 text-zinc-500" />
              </button>
            </form>
          </>
        )}
      </div>
    </header>
  );
}
