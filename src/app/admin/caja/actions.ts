'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export async function getCurrentCashRegisterAction() {
    const supabase = await createClient();
    
    // Buscar la última caja abierta
    const { data: register, error } = await supabase
        .from('cash_registers')
        .select('*')
        .eq('status', 'open')
        .order('opened_at', { ascending: false })
        .limit(1)
        .single();
        
    if (error && error.code !== 'PGRST116') { // PGRST116 is "No rows found"
        console.error('Error fetching current cash register:', error);
        return { success: false, error: error.message };
    }
    
    if (!register) {
        return { success: true, register: null };
    }
    
    // Si hay una caja abierta, necesitamos sumar las ventas del día desde que se abrió
    // Solo tomamos en cuenta las órdenes pagadas de la planilla de ventas.
    const { data: sales, error: salesError } = await supabase
        .from('sales_ledger')
        .select('id, internal_id, payment_method, total_amount, paid_amount')
        .gte('created_at', register.opened_at)
        .eq('status', 'completed');
        
    if (salesError) {
        console.error('Error fetching sales for register:', salesError);
    }
    
    // Obtener movimientos manuales
    const { data: movements, error: movementsError } = await supabase
        .from('cash_movements')
        .select('*')
        .eq('register_id', register.id)
        .order('created_at', { ascending: true });
        
    if (movementsError) {
        console.error('Error fetching movements for register:', movementsError);
    }
    
    let expectedCash = Number(register.opening_amount);
    let expectedCard = 0;
    
    // Sumar ventas con lógica de agrupación para evitar pagos duplicados
    if (sales && sales.length > 0) {
        // Agrupar por internal_id base
        const salesGrouped = new Map<string, typeof sales>();
        
        sales.forEach(sale => {
            const baseId = sale.internal_id?.split('_balance_')[0] || sale.id;
            if (!salesGrouped.has(baseId)) {
                salesGrouped.set(baseId, []);
            }
            salesGrouped.get(baseId)!.push(sale);
        });

        salesGrouped.forEach((groupSales, baseId) => {
            // Check if the original order row is in this shift
            const originalSale = groupSales.find(s => !s.internal_id?.includes('_balance_'));
            
            if (originalSale) {
                // If original sale is here, its paid_amount already includes all payments made
                const method = originalSale.payment_method?.toLowerCase() || '';
                if (method.includes('efectivo') || method.includes('transferencia')) {
                    expectedCash += Number(originalSale.paid_amount || originalSale.total_amount);
                } else if (method.includes('mixto')) {
                    const cardMatch = method.match(/m\u00e1quina:\s*\$(\d+)/i) || method.match(/maquina:\s*\$(\d+)/i);
                    const cashMatch = method.match(/efectivo:\s*\$(\d+)/i);
                    if (cardMatch) expectedCard += Number(cardMatch[1]);
                    if (cashMatch) expectedCash += Number(cashMatch[1]);
                } else {
                    expectedCard += Number(originalSale.paid_amount || originalSale.total_amount);
                }
            } else {
                // Original sale is from a previous shift, so count the balance rows
                groupSales.forEach(balanceSale => {
                    const method = balanceSale.payment_method?.toLowerCase() || '';
                    if (method.includes('efectivo') || method.includes('transferencia')) {
                        expectedCash += Number(balanceSale.paid_amount || balanceSale.total_amount);
                    } else if (method.includes('mixto')) {
                        const cardMatch = balanceSale.payment_method?.match(/m\u00e1quina:\s*\$(\d+)/i) || balanceSale.payment_method?.match(/maquina:\s*\$(\d+)/i);
                        const cashMatch = balanceSale.payment_method?.match(/efectivo:\s*\$(\d+)/i);
                        if (cardMatch) expectedCard += Number(cardMatch[1]);
                        if (cashMatch) expectedCash += Number(cashMatch[1]);
                    } else {
                        expectedCard += Number(balanceSale.paid_amount || balanceSale.total_amount);
                    }
                });
            }
        });
    }
    
    // Sumar/restar movimientos manuales
    if (movements) {
        movements.forEach(mov => {
            if (mov.type === 'in') {
                expectedCash += Number(mov.amount);
            } else if (mov.type === 'out') {
                expectedCash -= Number(mov.amount);
            }
        });
    }
    
    return { 
        success: true, 
        register, 
        calculated: {
            expectedCash,
            expectedCard,
            salesCount: sales?.length || 0,
            movementsCount: movements?.length || 0
        },
        movements: movements || []
    };
}

export async function openCashRegisterAction(openingAmount: number, userName: string = 'Admin') {
    const supabase = await createClient();
    
    // Verificar que no haya una caja abierta
    const { data: existing } = await supabase
        .from('cash_registers')
        .select('id')
        .eq('status', 'open')
        .single();
        
    if (existing) {
        return { success: false, error: 'Ya existe una caja abierta actualmente.' };
    }
    
    const { data, error } = await supabase
        .from('cash_registers')
        .insert([{
            opening_amount: openingAmount,
            opened_by: userName,
            status: 'open'
        }])
        .select()
        .single();
        
    if (error) {
        console.error('Error opening cash register:', error);
        return { success: false, error: error.message };
    }
    
    revalidatePath('/admin/caja');
    revalidatePath('/admin/pos');
    return { success: true, register: data };
}

export async function closeCashRegisterAction(registerId: string, closingAmount: number, userName: string = 'Admin', notes: string = '') {
    const supabase = await createClient();
    
    // Primero, recalculamos los totales esperados para guardarlos
    const { register, calculated } = await getCurrentCashRegisterAction();
    
    if (!register || register.id !== registerId) {
        return { success: false, error: 'Caja no encontrada o ya cerrada.' };
    }
    
    const difference = closingAmount - (calculated?.expectedCash || 0);
    
    const { error } = await supabase
        .from('cash_registers')
        .update({
            status: 'closed',
            closed_at: new Date().toISOString(),
            closed_by: userName,
            closing_amount: closingAmount,
            expected_cash: calculated?.expectedCash || 0,
            expected_card: calculated?.expectedCard || 0,
            difference: difference,
            notes: notes
        })
        .eq('id', registerId);
        
    if (error) {
        console.error('Error closing cash register:', error);
        return { success: false, error: error.message };
    }
    
    revalidatePath('/admin/caja');
    revalidatePath('/admin/pos');
    return { success: true };
}

export async function addCashMovementAction(registerId: string, type: 'in' | 'out', amount: number, reason: string, userName: string = 'Admin') {
    const supabase = await createClient();
    
    const { error } = await supabase
        .from('cash_movements')
        .insert([{
            register_id: registerId,
            type,
            amount,
            reason,
            created_by: userName
        }]);
        
    if (error) {
        console.error('Error adding cash movement:', error);
        return { success: false, error: error.message };
    }
    
    revalidatePath('/admin/caja');
    return { success: true };
}

export async function getCashRegisterHistoryAction() {
    const supabase = await createClient();
    
    const { data, error } = await supabase
        .from('cash_registers')
        .select('*')
        .eq('status', 'closed')
        .order('closed_at', { ascending: false })
        .limit(30);
        
    if (error) {
        console.error('Error fetching cash history:', error);
        return { success: false, error: error.message };
    }
    
    return { success: true, history: data || [] };
}

export async function getAllPendingOrdersAction() {
    const supabase = await createClient();
    
    let query = supabase
        .from('production_orders')
        .select(`
            *,
            customers:customer_id(full_name, phone, email),
            sales_ledger:sale_id(total_amount, paid_amount, status)
        `)
        .not('pos_order_id', 'is', null);
        
    const { data, error } = await query;
    
    if (error) {
        console.error('Error fetching pending orders:', error);
        return { success: false, error: error.message };
    }

    // Fetch completed _balance_ rows to calculate true total paid under Option A
    const { data: balanceRows } = await supabase
        .from('sales_ledger')
        .select('internal_id, paid_amount, total_amount')
        .like('internal_id', '%_balance_%')
        .eq('status', 'completed');

    const balanceSumMap: Record<string, number> = {};
    (balanceRows || []).forEach(b => {
        const baseId = b.internal_id.split('_balance_')[0];
        balanceSumMap[baseId] = (balanceSumMap[baseId] || 0) + (Number(b.paid_amount) || Number(b.total_amount) || 0);
    });
    
    const uniqueOrders = new Map();
    
    (data || []).forEach(order => {
        if (!order.sales_ledger || !order.pos_order_id) return;
        
        // Exclude if already completed, cancelled, refunded or annulled in sales ledger
        if (order.sales_ledger.status === 'completed' || order.sales_ledger.status === 'paid' || order.sales_ledger.status === 'cancelled' || order.sales_ledger.status === 'refunded' || order.sales_ledger.status === 'anulado') return;
        
        const total = Number(order.sales_ledger.total_amount || 0);
        const mainPaidRaw = Number(order.sales_ledger.paid_amount || 0);
        const balSum = balanceSumMap[order.pos_order_id] || 0;
        const initialPaid = (mainPaidRaw + balSum > total && total > 0) ? Math.max(0, total - balSum) : mainPaidRaw;
        const effectivePaid = Math.min(total, initialPaid + balSum);
        
        if (total > effectivePaid) {
            order.paid_amount = effectivePaid;
            if (!uniqueOrders.has(order.pos_order_id)) {
                uniqueOrders.set(order.pos_order_id, order);
            }
        }
    });
    
    return { success: true, orders: Array.from(uniqueOrders.values()) };
}

export async function payOrderBalanceAction(
    posOrderId: string, 
    amountToPay: number, 
    method: string, 
    isPendingTerminal: boolean = false,
    discountAmount: number = 0
) {
    const supabase = await createClient();
    const { reconcileOrderFinancials, getOrderFinancialSummary, getBaseOrderId } = await import('@/lib/orders/order-financial-service');
    const baseOrderId = getBaseOrderId(posOrderId);
    
    // Always read the balance from sales_ledger since it is the single source of truth for payments
    const { data: sale, error: saleError } = await supabase
        .from('sales_ledger')
        .select('*')
        .eq('internal_id', baseOrderId)
        .single();
        
    if (saleError || !sale) {
        return { success: false, error: saleError?.message || 'Venta no encontrada en registros' };
    }
    
    let cashImmediate = 0;
    if (isPendingTerminal && method.toLowerCase().includes('mixto')) {
        const cashMatch = method.match(/efectivo:\s*\$(\d+)/i);
        if (cashMatch) {
            cashImmediate = Number(cashMatch[1]);
        }
    }

    // 1. Si hay descuento aplicado, actualizar el total de la orden en la fila madre y en production_orders
    if (discountAmount > 0) {
        const currentTotal = Number(sale.total_amount || 0);
        const newTotalAmount = Math.max(0, currentTotal - discountAmount);
        const newNetAmount = Math.round(newTotalAmount / 1.19);
        const newTaxAmount = newTotalAmount - newNetAmount;

        await supabase
            .from('sales_ledger')
            .update({
                total_amount: newTotalAmount,
                net_amount: newNetAmount,
                tax_amount: newTaxAmount
            })
            .eq('internal_id', baseOrderId);

        await supabase
            .from('production_orders')
            .update({ price: newTotalAmount })
            .eq('pos_order_id', baseOrderId);
    }

    // 2. Clean up any previously uncompleted pending balance attempts for this base order
    await supabase
        .from('sales_ledger')
        .delete()
        .like('internal_id', `${baseOrderId}_balance_%`)
        .eq('status', 'pending');

    // 3. Insert new record in Sales Ledger for the balance payment (Option A: fila hija para el pago de hoy)
    const { error: newSaleError } = await supabase
        .from('sales_ledger')
        .insert([{
            internal_id: `${baseOrderId}_balance_${Date.now()}`,
            status: isPendingTerminal ? 'pending' : 'completed',
            total_amount: amountToPay,
            paid_amount: isPendingTerminal ? cashImmediate : amountToPay,
            payment_method: method,
            customer_id: sale.customer_id
        }]);
        
    if (newSaleError) console.error('Error inserting balance payment in sales ledger:', newSaleError);

    // 4. Reconciliar estado financiero usando la Fuente Única de Verdad (no modifica paid_amount inicial de la fila madre)
    const summary = await reconcileOrderFinancials(baseOrderId, undefined, supabase);
    const isFullyPaid = summary?.isFullyPaid ?? false;
    const newPaidAmount = summary?.totalPaid ?? amountToPay;

    revalidatePath('/admin/caja');
    revalidatePath('/admin/pos');
    revalidatePath('/admin/sales');

    if (isFullyPaid) {
        try {
            const { sendOrderConfirmationEmailByOrderIdAction } = await import('../pos/actions');
            await sendOrderConfirmationEmailByOrderIdAction(baseOrderId);
        } catch (emailErr) {
            console.error('Error al enviar correo de confirmación de saldo saldado:', emailErr);
        }
    }

    // Enviar notificaciones de WhatsApp para la porción de pago inmediata
    // OJO: Si es un pago Mixto y está pendiente la maquinita, NO enviar la notificación aún (lo hará el webhook).
    const isMixedPending = isPendingTerminal && method.toLowerCase().includes('mixto');
    const actualPaidNow = isPendingTerminal ? cashImmediate : amountToPay;
    
    if (actualPaidNow > 0 && !isMixedPending) {
        try {
            const { sendWhatsAppPaymentConfirmationAction } = await import('../pos/actions');
            await sendWhatsAppPaymentConfirmationAction(baseOrderId, actualPaidNow, method);
        } catch (wspErr) {
            console.error('Error al enviar WhatsApp de confirmación de saldo saldado:', wspErr);
        }
    }

    // Sync to accounting ERP (atómico de la orden actual, ultrarrápido y no bloqueante)
    if (actualPaidNow > 0) {
        import('../accounting/actions')
            .then(({ recordSaleInAccounting }) => recordSaleInAccounting(posOrderId, actualPaidNow, true))
            .catch(accErr => console.error('Error syncing sales ledger to accounting in payOrderBalanceAction:', accErr));
    }

    return { success: true, isFullyPaid, newPaidAmount };
}
