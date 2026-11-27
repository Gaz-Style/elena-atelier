import React from 'react';
import Navbar from '@/components/Navbar';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CheckCircle, Clock, CreditCard, ArrowLeft, Download, FileText, User } from 'lucide-react';
import CobrarEnCajaButton from './CobrarEnCajaButton';

export const revalidate = 0; // Disable caching

function formatCurrency(amount: number) {
    return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(amount);
}

function formatDate(dateStr: string) {
    return new Date(dateStr).toLocaleString('es-CL', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
        timeZone: 'America/Santiago'
    });
}

export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const supabase = await createClient();

    // 1. Fetch sale
    const { data: sale, error: saleError } = await supabase
        .from('sales_ledger')
        .select(`*`)
        .eq('id', id)
        .single();

    if (saleError || !sale) {
        return notFound();
    }

    // 2. Fetch customer if any
    let customer = null;
    if (sale.customer_id) {
        const { data: customerData } = await supabase
            .from('customers')
            .select('*')
            .eq('id', sale.customer_id)
            .single();
        customer = customerData;
    }

    // 3. Fetch production orders (items)
    let projectId = null;
    if (sale.internal_id && sale.internal_id.startsWith('bridal_')) {
        const cleanId = sale.internal_id.replace('bridal_', '');
        const parts = cleanId.split('_');
        projectId = parts[0];
    }

    let itemsQuery = supabase.from('production_orders').select('*');
    if (projectId) {
        itemsQuery = itemsQuery.or(`sale_id.eq.${sale.id},pos_order_id.eq.${projectId}`);
    } else {
        itemsQuery = itemsQuery.eq('sale_id', sale.id);
    }
    const { data: items } = await itemsQuery;

    const safeItems = items || [];

    return (
        <div className="min-h-screen bg-gray-50 font-sans">
            <Navbar />
            <main className="max-w-4xl mx-auto px-4 md:px-8 pt-32 pb-24 space-y-8">
                
                {/* Header */}
                <header className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 border-b border-gray-200 pb-8">
                    <div>
                        <Link href="/admin/sales" className="text-[10px] uppercase tracking-widest text-gray-400 font-bold hover:text-brand-terracotta transition-colors flex items-center gap-2 mb-4">
                            <ArrowLeft className="w-3 h-3" /> Volver a Planilla de Ventas
                        </Link>
                        <h1 className="font-serif text-4xl text-brand-charcoal">Detalle de Venta</h1>
                        <p className="text-gray-500 mt-2 font-mono text-sm">{sale.internal_id}</p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                        {sale.status === 'completed' || sale.status === 'paid' ? (
                            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold uppercase tracking-widest">
                                <CheckCircle className="w-4 h-4" /> Pagado Completo
                            </span>
                        ) : sale.status === 'partial' ? (
                            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-100 text-amber-800 text-xs font-bold uppercase tracking-widest">
                                <Clock className="w-4 h-4" /> Abono Parcial
                            </span>
                        ) : sale.status === 'pending' ? (
                            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-orange-100 text-orange-700 text-xs font-bold uppercase tracking-widest">
                                <Clock className="w-4 h-4" /> Pendiente
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gray-100 text-gray-600 text-xs font-bold uppercase tracking-widest">
                                {sale.status}
                            </span>
                        )}
                        <span className="text-xs text-gray-400">{formatDate(sale.created_at)}</span>
                    </div>
                </header>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    
                    {/* Left Column - Main Details */}
                    <div className="md:col-span-2 space-y-8">
                        {/* Items Section */}
                        <section className="bg-white border border-gray-200 rounded-sm shadow-sm overflow-hidden">
                            <div className="p-6 border-b border-gray-100 bg-gray-50/50">
                                <h2 className="font-serif text-xl text-brand-charcoal">Artículos de la Orden</h2>
                            </div>
                            <div className="p-6">
                                {safeItems.length === 0 ? (
                                    <p className="text-gray-400 italic text-sm text-center py-4">No hay artículos vinculados a esta venta.</p>
                                ) : (
                                    <ul className="space-y-4">
                                        {safeItems.map((item, idx) => {
                                            const itemCount = safeItems.length;
                                            const averagePrice = Math.round((sale.total_amount || 0) / itemCount);
                                            const itemPrice = (item.price && Number(item.price) > 0)
                                                ? Number(item.price)
                                                : (idx === itemCount - 1 ? ((sale.total_amount || 0) - averagePrice * (itemCount - 1)) : averagePrice);
                                            return (
                                                <li key={item.id} className="flex justify-between items-center pb-4 border-b border-gray-100 last:border-0 last:pb-0">
                                                    <div>
                                                        <p className="font-medium text-brand-charcoal">{item.description}</p>
                                                        <p className="text-[10px] uppercase tracking-widest text-brand-terracotta mt-1">{item.order_type === 'bespoke' ? 'Confección a Medida' : 'Producto Batch'}</p>
                                                        {item.notes && <p className="text-xs text-gray-500 mt-2 italic">"{item.notes}"</p>}
                                                    </div>
                                                    <span className="font-serif font-bold text-brand-charcoal text-sm">
                                                        {formatCurrency(itemPrice)}
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        </section>

                        {/* Customer Section */}
                        <section className="bg-white border border-gray-200 rounded-sm shadow-sm p-6">
                            <h2 className="font-serif text-xl text-brand-charcoal mb-4 flex items-center gap-2">
                                <User className="w-5 h-5 text-gray-400" /> Información del Cliente
                            </h2>
                            {customer ? (
                                <div className="space-y-2 text-sm text-gray-600">
                                    <p><strong className="text-brand-charcoal font-medium w-24 inline-block">Nombre:</strong> {customer.full_name || 'Sin nombre'}</p>
                                    <p><strong className="text-brand-charcoal font-medium w-24 inline-block">Teléfono:</strong> {customer.phone || 'No registrado'}</p>
                                    <p><strong className="text-brand-charcoal font-medium w-24 inline-block">Email:</strong> {customer.email || 'No registrado'}</p>
                                    <p><strong className="text-brand-charcoal font-medium w-24 inline-block">RUT:</strong> {customer.rut || 'No registrado'}</p>
                                </div>
                            ) : (
                                <p className="text-gray-500 italic text-sm">Cliente general o no asignado.</p>
                            )}
                        </section>
                    </div>

                    {/* Right Column - Financial Summary */}
                    <div className="space-y-8">
                        <section className="bg-brand-charcoal text-white rounded-sm shadow-sm p-6">
                            <h2 className="text-[10px] uppercase tracking-widest text-brand-sand font-bold mb-6">Resumen Financiero</h2>
                            
                            <div className="space-y-4 text-sm font-light text-gray-300">
                                <div className="flex justify-between">
                                    <span>Subtotal</span>
                                    <span>{formatCurrency(sale.net_amount)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>Impuestos (IVA 19%)</span>
                                    <span>{formatCurrency(sale.tax_amount)}</span>
                                </div>
                                <div className="flex justify-between font-medium text-gray-200 pt-2 border-t border-gray-700/60">
                                    <span>Total Orden</span>
                                    <span>{formatCurrency(sale.total_amount)}</span>
                                </div>
                                <div className="flex justify-between font-medium text-emerald-400">
                                    <span>Total Abonado / Pagado</span>
                                    <span>{formatCurrency(sale.paid_amount || 0)}</span>
                                </div>
                                {(sale.total_amount - (sale.paid_amount || 0)) > 0 && (
                                    <div className="flex justify-between font-bold text-amber-400">
                                        <span>Saldo Pendiente Restante</span>
                                        <span>{formatCurrency(sale.total_amount - (sale.paid_amount || 0))}</span>
                                    </div>
                                )}
                                <div className="pt-4 border-t border-gray-700 flex justify-between font-bold text-white text-lg">
                                    <span>{(sale.total_amount - (sale.paid_amount || 0)) > 0 ? 'Saldo por Pagar' : 'Total Pagado'}</span>
                                    <span className="text-brand-sand">
                                        {formatCurrency((sale.total_amount - (sale.paid_amount || 0)) > 0 ? (sale.total_amount - (sale.paid_amount || 0)) : (sale.paid_amount || sale.total_amount))}
                                    </span>
                                </div>
                            </div>

                            <div className="mt-8 pt-6 border-t border-gray-700">
                                <p className="text-[10px] uppercase tracking-widest text-brand-sand font-bold mb-2">Método de Pago</p>
                                <div className="flex items-center gap-2 text-sm">
                                    <CreditCard className="w-4 h-4 text-gray-400" />
                                    <span className="capitalize">{sale.payment_method?.replace(/_/g, ' ') || 'No registrado'}</span>
                                </div>
                            </div>
                        </section>

                        <section className="bg-white border border-gray-200 rounded-sm shadow-sm p-6 space-y-4">
                            <h2 className="text-[10px] uppercase tracking-widest text-gray-400 font-bold mb-4">Acciones de Venta</h2>
                            
                            {(sale.status === 'pending' || sale.status === 'partial') && (
                                <CobrarEnCajaButton
                                    saleId={sale.id}
                                    internalId={sale.internal_id}
                                    totalAmount={sale.total_amount}
                                    currentStatus={sale.status}
                                />
                            )}
                            
                            <button disabled className="w-full flex items-center justify-center gap-2 py-3 bg-gray-50 text-gray-400 border border-gray-200 rounded-sm text-[10px] uppercase tracking-widest font-bold cursor-not-allowed transition-all">
                                <Download className="w-3 h-3" /> Descargar Recibo
                            </button>
                            
                            <button disabled className="w-full flex items-center justify-center gap-2 py-3 bg-gray-50 text-gray-400 border border-gray-200 rounded-sm text-[10px] uppercase tracking-widest font-bold cursor-not-allowed transition-all">
                                <FileText className="w-3 h-3" /> Emitir Boleta (SII)
                            </button>

                            <p className="text-[10px] text-gray-400 text-center italic pt-2">Funciones documentales en construcción</p>
                        </section>
                    </div>

                </div>
            </main>
        </div>
    );
}
