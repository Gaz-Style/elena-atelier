'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export async function getProductionOrders() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('production_orders')
    .select(`
      *,
      customers (
        full_name
      ),
      atelier_operators (
        name
      )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching production orders:', error);
    return [];
  }

  const { data: tasks } = await supabase
    .from('planner_tasks')
    .select('order_id, duration_hours')
    .not('order_id', 'is', null);
    
  const hoursMap: Record<string, number> = {};
  if (tasks) {
      tasks.forEach(t => {
          if (t.order_id) {
              hoursMap[t.order_id] = (hoursMap[t.order_id] || 0) + Number(t.duration_hours || 0);
          }
      });
  }

  return (data || []).map(o => ({
      ...o,
      scheduled_hours: hoursMap[o.id] || 0
  }));
}

import { createClient as createSupabaseClient } from '@supabase/supabase-js';

const getAdminClient = () => {
    return createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
};

export async function updateOrderStatus(id: string, newStatus: string) {
  const supabase = getAdminClient();
  
  // 1. Verificar si tiene costurera asignada antes de cambiar de estado
  const { data: order, error: fetchError } = await supabase
    .from('production_orders')
    .select('assigned_operator_id, status')
    .eq('id', id)
    .single();

  if (fetchError) return { error: `No se encontrÃ³ la orden: ${fetchError.message}` };

  if (!order.assigned_operator_id && newStatus !== 'draft' && newStatus !== 'delivered') {
    return { error: 'No se puede avanzar el estado de producción sin asignar una costurera.' };
  }

  // Update the status
  const { error: updateError } = await supabase
    .from('production_orders')
    .update({ status: newStatus })
    .eq('id', id);

  if (updateError) return { error: updateError.message };

  // 1.5. If the order goes to 'cutting' phase, deduct inventory from the erp_order_bom
  if (newStatus === 'cutting' && order.status !== 'cutting') {
      const { data: bomRecords } = await supabase
          .from('erp_order_bom')
          .select('item_id, estimated_qty, used_qty')
          .eq('order_id', id);

      if (bomRecords && bomRecords.length > 0) {
          for (const bomItem of bomRecords) {
              const qtyToDeduct = Number(bomItem.used_qty || bomItem.estimated_qty || 0);
              if (qtyToDeduct > 0 && bomItem.item_id) {
                  // Fetch current stock
                  const { data: invItem } = await supabase
                      .from('erp_inventory')
                      .select('stock_qty')
                      .eq('id', bomItem.item_id)
                      .single();
                  
                  if (invItem) {
                      const newStock = Number(invItem.stock_qty || 0) - qtyToDeduct;
                      await supabase
                          .from('erp_inventory')
                          .update({ stock_qty: newStock })
                          .eq('id', bomItem.item_id);
                  }
              }
          }
      }
  }

  // Log the status change (for history/WhatsApp triggers)
  const { error: logError } = await supabase
    .from('order_status_logs')
    .insert([{
      order_id: id,
      new_status: newStatus
    }]);

  revalidatePath('/admin/production');
  revalidatePath('/admin/production-board');
  return { success: true };
}

export async function assignOperatorToOrder(orderId: string, operatorId: string | null) {
  const supabase = getAdminClient();
  const { error } = await supabase
    .from('production_orders')
    .update({ assigned_operator_id: operatorId })
    .eq('id', orderId);

  if (error) return { error: error.message };

  try {
    const { syncPlannerForUpdatedOrders } = await import('@/lib/planner/auto-scheduler');
    await syncPlannerForUpdatedOrders([orderId], supabase);
  } catch (syncErr) {
    console.error('Error syncing planner in assignOperatorToOrder:', syncErr);
  }

  revalidatePath('/admin/production');
  revalidatePath('/admin/planificador');
  return { success: true };
}

export async function updateEstimatedHours(orderId: string, hours: number) {
  const supabase = getAdminClient();
  const { error } = await supabase
    .from('production_orders')
    .update({ estimated_hours: hours })
    .eq('id', orderId);

  if (error) return { error: error.message };

  try {
    const { syncPlannerForUpdatedOrders } = await import('@/lib/planner/auto-scheduler');
    await syncPlannerForUpdatedOrders([orderId], supabase);
  } catch (syncErr) {
    console.error('Error syncing planner in updateEstimatedHours:', syncErr);
  }

  revalidatePath('/admin/production');
  revalidatePath('/admin/planificador');
  return { success: true };
}

export async function createProductionOrder(formData: FormData) {
    const customer_id = formData.get('customer_id') as string;
    const description = formData.get('description') as string;
    const order_type = formData.get('order_type') as string;
    const deadline = formData.get('deadline') as string;
    const notes = formData.get('notes') as string;

    const supabase = await createClient();
    const { error } = await supabase
        .from('production_orders')
        .insert([{
            customer_id,
            description,
            order_type,
            status: 'draft',
            deadline: deadline || null,
            notes
        }]);

    if (error) return { error: error.message };

    revalidatePath('/admin/production');
    return { success: true };
}

export async function getWorkloadForecastAction() {
    const supabase = await createClient();
    
    const { data: operators } = await supabase.from('atelier_operators').select('*').eq('status', 'active');
    const { data: config } = await supabase.from('atelier_config').select('*').single();
    const { data: activeOrders } = await supabase.from('production_orders').select('estimated_hours, deadline, production_start_date').in('status', ['draft', 'cutting', 'sewing', 'finishing']);
        
    const activeOpCount = operators ? operators.length : 0;
    const dailyCapacity = config ? config.labor_capacity_per_operator_daily : 8;
    const workingDays = 5;
    
    const weeklyCapacity = activeOpCount * dailyCapacity * workingDays;
    const monthlyCapacity = weeklyCapacity * 4;
    
    const now = new Date();
    const next7Days = new Date(now);
    next7Days.setDate(now.getDate() + 7);
    const next30Days = new Date(now);
    next30Days.setDate(now.getDate() + 30);
    
    let hoursNext7 = 0;
    let hoursNext30 = 0;
    
    if (activeOrders) {
        activeOrders.forEach(o => {
            const targetDateStr = o.production_start_date || o.deadline;
            if (targetDateStr) {
                const d = new Date(targetDateStr);
                if (d <= next7Days && d >= now) {
                    hoursNext7 += Number(o.estimated_hours || 0);
                }
                if (d <= next30Days && d >= now) {
                    hoursNext30 += Number(o.estimated_hours || 0);
                }
            } else {
                hoursNext7 += Number(o.estimated_hours || 0);
                hoursNext30 += Number(o.estimated_hours || 0);
            }
        });
    }
    
    let status = 'optimal';
    let recommendation = '';
    let requiredHeadcount = activeOpCount;
    
    if (weeklyCapacity > 0) {
        if (hoursNext7 > (weeklyCapacity * 0.9)) {
            status = 'deficit';
            requiredHeadcount = Math.ceil(hoursNext7 / (dailyCapacity * workingDays));
            recommendation = `Déficit crítico. Para cubrir ${hoursNext7} hrs en 7 días, se sugieren ${requiredHeadcount} operarias (tienes ${activeOpCount}).`;
        } else if (hoursNext7 < (weeklyCapacity * 0.4) && activeOpCount > 1) {
            status = 'surplus';
            requiredHeadcount = Math.max(1, Math.ceil(hoursNext7 / (dailyCapacity * workingDays)));
            recommendation = `Capacidad ociosa. Carga de ${hoursNext7} hrs en 7 días. Podrías reducir a ${requiredHeadcount} operaria(s).`;
        } else {
            status = 'optimal';
            recommendation = `Fuerza laboral balanceada. Carga: ${hoursNext7} hrs / Capacidad: ${weeklyCapacity} hrs.`;
        }
    }
    
    return {
        status,
        recommendation,
        metrics: {
            activeOpCount,
            dailyCapacity,
            weeklyCapacity,
            monthlyCapacity,
            hoursNext7,
            hoursNext30,
            requiredHeadcount
        }
    };
}

export type PerformancePeriod = 'current_month' | 'prev_month' | 'last_3_months' | 'all';

function getSantiagoDateStr(dateInput: string | Date): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santiago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(typeof dateInput === 'string' ? new Date(dateInput) : dateInput);
}

export async function getOperatorPerformanceAction(period: PerformancePeriod = 'current_month') {
    const supabase = await createClient();
    
    const { data: operators } = await supabase
        .from('atelier_operators')
        .select('id, name, status');
    const { data: orders } = await supabase
        .from('production_orders')
        .select('id, description, pos_order_id, assigned_operator_id, estimated_hours, price, status, created_at, final_delivery_date, customers(full_name)')
        .neq('status', 'cancelled');

    const todayStr = getSantiagoDateStr(new Date());
    const [curYearStr, curMonthStr] = todayStr.split('-');
    const curYear = Number(curYearStr);
    const curMonth = Number(curMonthStr);
    const currentMonthKey = `${curYearStr}-${curMonthStr}`;

    const prevDate = new Date(Date.UTC(curYear, curMonth - 2, 1));
    const prevMonthKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;

    const threeMonthsDate = new Date(Date.UTC(curYear, curMonth - 3, 1));
    const threeMonthsStartStr = `${threeMonthsDate.getUTCFullYear()}-${String(threeMonthsDate.getUTCMonth() + 1).padStart(2, '0')}-01`;
        
    const stats: Record<string, {
        id: string;
        total_tasks: number;
        total_hours: number;
        total_revenue: number;
        name: string;
        status: string;
        jobs: Array<{
            id: string;
            description: string;
            customerName: string;
            price: number;
            hours: number;
            date: string;
            posOrderId: string | null;
        }>;
    }> = {};
    
    if (operators) {
        operators.forEach(op => {
            stats[op.id] = { id: op.id, total_tasks: 0, total_hours: 0, total_revenue: 0, name: op.name, status: op.status || 'active', jobs: [] };
        });
    }
    stats['unassigned'] = { id: 'unassigned', total_tasks: 0, total_hours: 0, total_revenue: 0, name: 'Sin asignar', status: 'inactive', jobs: [] };
    
    let globalTotalTasks = 0;
    let globalTotalHours = 0;
    let globalTotalRevenue = 0;
    let inProgressRevenue = 0;
    let inProgressTasks = 0;
    
    if (orders) {
        orders.forEach((o: any) => {
            const rawDate = (o.status === 'ready' || o.status === 'delivered')
                ? (o.final_delivery_date || o.created_at)
                : o.created_at;
            const orderDateStr = rawDate ? getSantiagoDateStr(rawDate) : '';

            if (period === 'current_month' && !orderDateStr.startsWith(currentMonthKey)) return;
            if (period === 'prev_month' && !orderDateStr.startsWith(prevMonthKey)) return;
            if (period === 'last_3_months' && orderDateStr < threeMonthsStartStr) return;

            const rev = Number(o.price || 0);

            if (o.status !== 'ready' && o.status !== 'delivered') {
                inProgressRevenue += rev;
                inProgressTasks += 1;
                return;
            }

            const opKey = (o.assigned_operator_id && stats[o.assigned_operator_id]) ? o.assigned_operator_id : 'unassigned';
            const hrs = Number(o.estimated_hours || 0);
            const customerObj = Array.isArray(o.customers) ? o.customers[0] : o.customers;

            stats[opKey].total_tasks += 1;
            stats[opKey].total_hours += hrs;
            stats[opKey].total_revenue += rev;
            stats[opKey].jobs.push({
                id: o.id,
                description: o.description || 'Prenda sin descripción',
                customerName: customerObj?.full_name || 'Cliente',
                price: Math.round(rev),
                hours: Math.round(hrs * 10) / 10,
                date: orderDateStr,
                posOrderId: o.pos_order_id || null,
            });

            globalTotalTasks += 1;
            globalTotalHours += hrs;
            globalTotalRevenue += rev;
        });
    }
    
    const activeOps = operators ? operators.filter(o => o.status === 'active') : [];
    const activeOpCount = activeOps.length > 0 ? activeOps.length : 1;
    const avgTasks = globalTotalTasks / activeOpCount;
    const avgHours = globalTotalHours / activeOpCount;
    const avgRevenue = globalTotalRevenue / activeOpCount;
    
    const performanceList = Object.values(stats)
        .filter(s => s.status === 'active' || s.total_tasks > 0)
        .map(s => {
        const roundedHours = Math.round(s.total_hours * 10) / 10;
        const revenuePerHour = roundedHours > 0 ? Math.round(s.total_revenue / roundedHours) : 0;
        const avgTicket = s.total_tasks > 0 ? Math.round(s.total_revenue / s.total_tasks) : 0;

        let performance_index = 0;
        if (avgHours > 0) {
            performance_index = ((s.total_hours - avgHours) / avgHours) * 100;
        }
        
        let insight = "Rendimiento dentro del promedio del taller.";
        if (s.total_tasks === 0) {
            insight = "Sin prendas terminadas registradas en este período.";
        } else if (performance_index >= 15) {
            insight = `Alto rendimiento (${Math.round(performance_index)}% sobre la media). Ideal para tareas complejas.`;
        } else if (performance_index <= -15) {
            insight = `Rendimiento bajo (${Math.round(Math.abs(performance_index))}% bajo la media). Sugerimos revisión o apoyo.`;
        }

        const sortedJobs = [...s.jobs].sort((a, b) => b.date.localeCompare(a.date));
        
        return {
            ...s,
            jobs: sortedJobs,
            total_hours: roundedHours,
            revenue_per_hour: revenuePerHour,
            avg_ticket: avgTicket,
            performance_index: Math.round(performance_index),
            insight
        };
    }).sort((a, b) => b.total_revenue - a.total_revenue || b.total_hours - a.total_hours);
    
    return {
        period,
        list: performanceList,
        avgTasks: Math.round(avgTasks * 10) / 10,
        avgHours: Math.round(avgHours * 10) / 10,
        avgRevenue: Math.round(avgRevenue),
        totalRevenue: Math.round(globalTotalRevenue),
        inProgressRevenue: Math.round(inProgressRevenue),
        inProgressTasks
    };
}

export async function bulkUpdateProductionOrdersAction(
    orderIds: string[],
    updates: {
        status?: string;
        assigned_operator_id?: string | null;
        estimated_hours?: number;
    }
) {
    if (!orderIds || orderIds.length === 0) return { success: false, error: 'Sin órdenes seleccionadas' };
    const supabase = getAdminClient();

    const payload: Record<string, any> = {};
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.assigned_operator_id !== undefined) payload.assigned_operator_id = updates.assigned_operator_id;
    if (updates.estimated_hours !== undefined) payload.estimated_hours = updates.estimated_hours;

    const { error } = await supabase
        .from('production_orders')
        .update(payload)
        .in('id', orderIds);

    if (error) {
        return { success: false, error: error.message };
    }

    if (updates.status) {
        try {
            await supabase
                .from('order_status_logs')
                .insert(orderIds.map(id => ({ order_id: id, new_status: updates.status })));
        } catch (logErr) {}
    }

    if (updates.assigned_operator_id !== undefined || updates.estimated_hours !== undefined || updates.status === 'cancelled' || updates.status === 'cancelado') {
        try {
            const { syncPlannerForUpdatedOrders } = await import('@/lib/planner/auto-scheduler');
            await syncPlannerForUpdatedOrders(orderIds, supabase);
        } catch (syncErr) {
            console.error('Error syncing planner in bulkUpdateProductionOrdersAction:', syncErr);
        }
    }

    revalidatePath('/admin/production');
    revalidatePath('/admin/planificador');
    return { success: true };
}