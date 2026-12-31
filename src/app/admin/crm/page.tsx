import React from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import Navbar from '@/components/Navbar';
import { Users, Plus, ChevronRight, MessageCircle, Gift, Cake, CheckCircle2 } from 'lucide-react';
import CrmSearchBar from './CrmSearchBar';
import { getNewYearGiftCardStatus, formatBirthdayShort } from '@/lib/promos';

export const revalidate = 0; // Disable caching for CRM

export default async function CRMPage({
  searchParams,
}: {
  searchParams?: Promise<{ filtro?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const activeFilter = params?.filtro || 'todos';
  const supabase = await createClient();
  
  // Fetch customers and their sales from Supabase
  const { data: customersData, error } = await supabase
    .from('customers')
    .select('*, sales_ledger(id, total_amount, status, internal_id)')
    .order('created_at', { ascending: false });

  let customers = customersData?.map(c => {
      const sales = Array.isArray(c.sales_ledger) 
          ? c.sales_ledger.filter((s: any) => !s.internal_id?.includes('_balance_'))
          : [];
      const totalSpent = sales.reduce((acc: number, sale: any) => {
          return acc + (sale.total_amount || 0);
      }, 0);
      const totalOrders = sales.length;
      return { ...c, totalSpent, totalOrders };
  }) || [];

  // Rank customers by total spent descending
  customers.sort((a, b) => b.totalSpent - a.totalSpent);

  const countGiftActive = customers.filter((c) => getNewYearGiftCardStatus(c).isActive).length;
  const countGiftRedeemed = customers.filter((c) => getNewYearGiftCardStatus(c).isRedeemed).length;
  const countBirthday = customers.filter((c) => Boolean(c.birthday)).length;

  const displayedCustomers = customers.filter((c) => {
    if (activeFilter === 'regalo2027') return getNewYearGiftCardStatus(c).isActive;
    if (activeFilter === 'canjeado2027') return getNewYearGiftCardStatus(c).isRedeemed;
    if (activeFilter === 'cumpleanos') return Boolean(c.birthday);
    return true;
  });

  const formatCurrency = (val: number) => {
      return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(val);
  };

  const formatPhoneForDisplay = (phone: string | null) => {
      if (!phone) return 'Sin teléfono';
      let digits = phone.replace(/\D/g, '');
      if (digits.startsWith('56')) digits = digits.slice(2);
      if (digits.startsWith('9') && digits.length === 9) {
          return `+56 9 ${digits.slice(1, 5)} ${digits.slice(5)}`;
      }
      if (digits.length === 8) {
          return `+56 9 ${digits.slice(0, 4)} ${digits.slice(4)}`;
      }
      return phone; // Fallback
  };

  return (
    <div className="min-h-screen bg-gray-50 font-sans pb-24">

      <main className="max-w-7xl mx-auto px-4 md:px-8 pt-20 space-y-8">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 border-b border-gray-200 pb-8">
          <div>
            <div className="flex items-center gap-2 mb-2 text-rose-600">
              <Users className="w-4 h-4" />
              <span className="text-[10px] uppercase tracking-widest font-bold">Módulo Clienteling</span>
            </div>
            <h1 className="font-serif text-3xl md:text-5xl text-brand-charcoal">Directorio CRM</h1>
            <p className="text-gray-500 mt-2 text-sm md:text-base">Gestión de clientas, historial y registro de medidas corporales.</p>
          </div>
          
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-4 w-full md:w-auto">
            <CrmSearchBar />
            <Link 
              href="/admin/crm/nueva" 
              className="bg-brand-charcoal text-white hover:bg-brand-terracotta px-6 py-3 md:py-2.5 text-xs uppercase tracking-widest font-bold rounded-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Nueva Clienta
            </Link>
          </div>
        </header>

        {/* Filtros rápidos: Gift Card Año Nuevo 2027 & Cumpleaños */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/admin/crm"
            className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all flex items-center gap-1.5 ${
              activeFilter === 'todos'
                ? 'bg-brand-charcoal text-white border-brand-charcoal'
                : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
            }`}
          >
            Todos ({customers.length})
          </Link>
          <Link
            href="/admin/crm?filtro=regalo2027"
            className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all flex items-center gap-1.5 ${
              activeFilter === 'regalo2027'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-amber-50 text-amber-900 border-amber-200 hover:border-amber-400'
            }`}
          >
            <Gift className="w-3.5 h-3.5" /> Gift Card 20% Activa ({countGiftActive})
          </Link>
          <Link
            href="/admin/crm?filtro=canjeado2027"
            className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all flex items-center gap-1.5 ${
              activeFilter === 'canjeado2027'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:border-emerald-400'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Canjeadas ({countGiftRedeemed})
          </Link>
          <Link
            href="/admin/crm?filtro=cumpleanos"
            className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all flex items-center gap-1.5 ${
              activeFilter === 'cumpleanos'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-rose-50 text-rose-800 border-rose-200 hover:border-rose-400'
            }`}
          >
            <Cake className="w-3.5 h-3.5" /> Con Cumpleaños ({countBirthday})
          </Link>
        </div>

        {error ? (
          <div className="bg-red-50 text-red-600 p-6 rounded-sm border border-red-100 text-sm">
            Error al conectar con la base de datos de Supabase. Por favor, verifica las variables de entorno.
            <br />
            <span className="font-mono text-xs mt-2 block">{error.message}</span>
          </div>
        ) : (
          <div className="bg-white rounded-sm border border-gray-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-500 font-bold">
                    <th className="py-4 px-6 font-medium whitespace-nowrap">Nombre Completo</th>
                    <th className="py-4 px-6 font-medium whitespace-nowrap">Contacto</th>
                    <th className="py-4 px-6 font-medium whitespace-nowrap">Estilo / Ocasión</th>
                    <th className="py-4 px-6 font-medium whitespace-nowrap">Total Comprado</th>
                    <th className="py-4 px-6 font-medium text-right whitespace-nowrap">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {!displayedCustomers || displayedCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-16 text-center text-gray-500 text-sm">
                        No hay clientas en este filtro aún.
                      </td>
                    </tr>
                  ) : (
                    displayedCustomers.map((customer, index) => {
                      const gc = getNewYearGiftCardStatus(customer);
                      return (
                      <tr key={customer.id} className={`hover:bg-gray-50/50 transition-colors group ${index < 3 && activeFilter === 'todos' ? 'bg-brand-sand/10' : ''}`}>
                        <td className="py-4 px-6 relative">
                          {index < 3 && activeFilter === 'todos' && (
                              <div className="absolute top-4 -left-2 w-1 h-12 bg-brand-terracotta rounded-r-md"></div>
                          )}
                          <div className="flex items-center gap-3">
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${index === 0 ? 'bg-yellow-100 text-yellow-700 border border-yellow-300' : index === 1 ? 'bg-gray-200 text-gray-700 border border-gray-300' : index === 2 ? 'bg-orange-100 text-orange-800 border border-orange-300' : 'bg-gray-100 text-gray-500'}`}>
                                  #{index + 1}
                              </div>
                              <div>
                                  <div className="font-serif text-lg text-brand-charcoal flex flex-wrap items-center gap-2">
                                      {customer.full_name}
                                      {index < 5 && activeFilter === 'todos' && <span className="px-1.5 py-0.5 bg-brand-charcoal text-white text-[8px] uppercase tracking-widest rounded-sm font-bold">VIP</span>}
                                      {gc.isActive && (
                                        <span className="px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 text-[10px] uppercase tracking-wider rounded-full font-bold inline-flex items-center gap-1">
                                          <Gift className="w-3 h-3 text-amber-600" /> 20% OFF · {gc.code}
                                        </span>
                                      )}
                                      {gc.isRedeemed && (
                                        <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] uppercase tracking-wider rounded-full font-semibold inline-flex items-center gap-1">
                                          <CheckCircle2 className="w-3 h-3" /> Canjeada{gc.redeemedAt ? ` (${gc.redeemedAt})` : ''}
                                        </span>
                                      )}
                                  </div>
                                  <div className="text-xs text-gray-400 font-mono mt-1">ID: {customer.id.split('-')[0]}</div>
                              </div>
                          </div>
                        </td>
                        <td className="py-4 px-6">
                          <div className="text-sm text-brand-charcoal">{customer.email}</div>
                          <div className="text-sm text-gray-500 font-mono tracking-wider">{formatPhoneForDisplay(customer.phone)}</div>
                          {customer.birthday && (
                            <div className="text-xs text-rose-600 font-medium mt-1 inline-flex items-center gap-1">
                              <Cake className="w-3 h-3" /> Cumpleaños: {formatBirthdayShort(customer.birthday)}
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-6">
                          <span className="inline-block px-2 py-1 bg-gray-100 text-gray-600 text-[10px] uppercase tracking-widest rounded-sm mb-1 mr-2 whitespace-nowrap">
                            {customer.style_preference || 'Sin definir'}
                          </span>
                          <div className="text-xs text-gray-500">{customer.typical_occasion}</div>
                        </td>
                        <td className="py-4 px-6">
                          <div className="font-serif font-bold text-brand-charcoal">{formatCurrency(customer.totalSpent)}</div>
                        </td>
                        <td className="py-4 px-6 text-right space-x-4">
                          {customer.phone && (
                            <a 
                              href={`https://wa.me/${customer.phone.replace(/\D/g, '')}?text=Hola%20${customer.full_name.split(' ')[0]},%20te%20saludamos%20de%20Elena%20Atelier...`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-green-600 hover:text-green-700 transition-colors inline-flex items-center gap-1 text-xs font-bold uppercase tracking-widest"
                            >
                              <MessageCircle className="w-4 h-4" /> <span className="hidden md:inline">WhatsApp</span>
                            </a>
                          )}
                          <Link href={`/admin/crm/${customer.id}/editar`} className="text-xs font-bold uppercase tracking-widest text-gray-500 hover:text-brand-terracotta transition-colors inline-flex items-center gap-1">
                            Editar
                          </Link>
                          <Link href={`/admin/crm/${customer.id}`} className="text-xs font-bold uppercase tracking-widest text-brand-terracotta hover:text-brand-charcoal transition-colors inline-flex items-center gap-1">
                            Ver <span className="hidden md:inline">Perfil</span> <ChevronRight className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    );})
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
