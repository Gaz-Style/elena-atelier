import { createClient as createSupabaseClient } from '@supabase/supabase-js';

export interface AutoScheduleItem {
  orderId: string;
  description: string;
  customerName: string;
  operatorId?: string | null;
  hours: number;
  startDate?: string | null;
}

function getAdminSupabase() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

function getChileTodayParts(): { year: number; month: number; day: number; hour: number; dateStr: string } {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, dateStr };
}

function formatDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Agenda automáticamente en `planner_tasks` las prendas recién creadas desde el POS,
 * respetando la capacidad diaria de cada costurera, sus días laborales, su carga previa
 * y garantizando un mínimo de 1 hora por prenda.
 */
export async function autoScheduleProductionOrders(
  items: AutoScheduleItem[],
  providedSupabase?: any
): Promise<{ scheduledCount: number }> {
  if (!items || items.length === 0) return { scheduledCount: 0 };

  const supabase = providedSupabase || getAdminSupabase();
  const chileNow = getChileTodayParts();

  // 1. Cargar configuración del taller y operarias activas
  const [{ data: configRows }, { data: operatorsData }, { data: existingTasks }] = await Promise.all([
    supabase.from('atelier_config').select('*').limit(1),
    supabase.from('atelier_operators').select('id, name, daily_hours_capacity, working_days, status').eq('status', 'active'),
    supabase
      .from('planner_tasks')
      .select('operator_id, task_date, start_hour, duration_hours, order_id')
      .gte('task_date', chileNow.dateStr),
  ]);

  const activeOps = Array.isArray(operatorsData) ? operatorsData : [];
  if (activeOps.length === 0) return { scheduledCount: 0 };

  const c = configRows?.[0] || {};
  const workshopStartHour = Number(String(c.workshop_working_hour_start || '09:00:00').split(':')[0]) || 9;
  const defaultWorkingDays: number[] = c.workshop_working_days || [1, 2, 3, 4, 5, 6];

  // 2. Mapear ocupación actual por operaria y día
  const occupiedHours: Record<string, Record<string, number>> = {};
  const nextStartHour: Record<string, Record<string, number>> = {};
  const totalBacklogByOp: Record<string, number> = {};
  const alreadyScheduledOrderIds = new Set<string>();

  for (const op of activeOps) {
    occupiedHours[op.id] = {};
    nextStartHour[op.id] = {};
    totalBacklogByOp[op.id] = 0;
  }

  for (const t of existingTasks || []) {
    if (t.order_id) alreadyScheduledOrderIds.add(t.order_id);
    const opId = t.operator_id;
    const ds = t.task_date;
    if (!opId || !ds || !occupiedHours[opId]) continue;

    const dur = Number(t.duration_hours || 0);
    const start = Number(t.start_hour || workshopStartHour);
    occupiedHours[opId][ds] = (occupiedHours[opId][ds] || 0) + dur;
    nextStartHour[opId][ds] = Math.max(nextStartHour[opId][ds] || workshopStartHour, start + dur);
    totalBacklogByOp[opId] = (totalBacklogByOp[opId] || 0) + dur;
  }

  // Helper para elegir la operaria más disponible si no vino asignada
  const pickBestOperatorId = (): string => {
    const sorted = [...activeOps].sort((a, b) => {
      const freeA = (Number(a.daily_hours_capacity || 7) * 5) - (totalBacklogByOp[a.id] || 0);
      const freeB = (Number(b.daily_hours_capacity || 7) * 5) - (totalBacklogByOp[b.id] || 0);
      return freeB - freeA;
    });
    return sorted[0].id;
  };

  const tasksToInsert: any[] = [];
  const orderStartDatesToUpdate: { id: string; start: string; end: string; operatorId: string; hours: number }[] = [];

  // 3. Agendar secuencialmente cada prenda
  for (const rawItem of items) {
    if (!rawItem.orderId || alreadyScheduledOrderIds.has(rawItem.orderId)) continue;

    const hours = Math.max(1, Number(rawItem.hours || 0));
    let opId = rawItem.operatorId && rawItem.operatorId !== 'unassigned' ? rawItem.operatorId : null;
    if (!opId || !activeOps.some((op) => op.id === opId)) {
      opId = pickBestOperatorId();
    }

    const op = activeOps.find((o) => o.id === opId)!;
    const dailyCapacity = Math.max(1, Number(op.daily_hours_capacity || 7));
    const opWorkingDays: number[] = Array.isArray(op.working_days) && op.working_days.length > 0 ? op.working_days : defaultWorkingDays;

    // Fecha de inicio base: hoy en Chile (o startDate si es futura)
    let cursor = new Date(chileNow.year, chileNow.month - 1, chileNow.day, 12, 0, 0);
    if (rawItem.startDate) {
      const parsed = new Date(rawItem.startDate);
      if (!isNaN(parsed.getTime())) {
        const parsedDay = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0);
        if (parsedDay > cursor) cursor = parsedDay;
      }
    }

    // Si es hoy y ya pasó la jornada laboral, comenzar mañana
    if (formatDateYMD(cursor) === chileNow.dateStr && chileNow.hour >= workshopStartHour + dailyCapacity) {
      cursor.setDate(cursor.getDate() + 1);
    }

    let remaining = hours;
    let firstDateStr: string | null = null;
    let lastDateStr: string | null = null;
    let safeguard = 0;

    while (remaining > 0 && safeguard < 120) {
      safeguard++;
      const dow = cursor.getDay() === 0 ? 7 : cursor.getDay(); // 1=Lun .. 7=Dom (algunas configs usan 0 para Dom, soportemos ambos)
      const worksToday = opWorkingDays.includes(dow) || (cursor.getDay() === 0 && opWorkingDays.includes(0));

      if (!worksToday) {
        cursor.setDate(cursor.getDate() + 1);
        continue;
      }

      const ds = formatDateYMD(cursor);
      const usedToday = occupiedHours[opId][ds] || 0;
      const availableToday = Math.max(0, dailyCapacity - usedToday);

      if (availableToday <= 0.01) {
        cursor.setDate(cursor.getDate() + 1);
        continue;
      }

      const chunk = Math.min(remaining, availableToday);
      const startHour = Math.round(nextStartHour[opId][ds] || workshopStartHour);

      if (!firstDateStr) firstDateStr = ds;
      lastDateStr = ds;

      const labelDuration = Number.isInteger(chunk) ? `${chunk}h` : `${Math.round(chunk * 10) / 10}h`;
      tasksToInsert.push({
        task_type: 'costura',
        task_date: ds,
        start_hour: startHour,
        duration_hours: chunk,
        operator_id: opId,
        order_id: rawItem.orderId,
        description: `${rawItem.customerName || 'Cliente'} - ${rawItem.description}`,
        time_label: labelDuration,
      });

      occupiedHours[opId][ds] = usedToday + chunk;
      nextStartHour[opId][ds] = Math.ceil(startHour + chunk);
      totalBacklogByOp[opId] = (totalBacklogByOp[opId] || 0) + chunk;
      remaining = Math.round((remaining - chunk) * 100) / 100;

      if (remaining > 0) {
        cursor.setDate(cursor.getDate() + 1);
      }
    }

    if (firstDateStr && lastDateStr) {
      orderStartDatesToUpdate.push({
        id: rawItem.orderId,
        start: `${firstDateStr}T09:00:00`,
        end: `${lastDateStr}T18:00:00`,
        operatorId: opId,
        hours,
      });
    }
  }

  if (tasksToInsert.length > 0) {
    const { error: insertErr } = await supabase.from('planner_tasks').insert(tasksToInsert);
    if (insertErr) {
      console.error('Error auto-scheduling tasks in planner_tasks:', insertErr);
      return { scheduledCount: 0 };
    }

    // Asegurar que production_orders refleje mínimo 1h, operaria asignada y fechas reales
    await Promise.all(
      orderStartDatesToUpdate.map((u) =>
        supabase
          .from('production_orders')
          .update({
            assigned_operator_id: u.operatorId,
            estimated_hours: u.hours,
            production_start_date: u.start,
            production_end_date: u.end,
          })
          .eq('id', u.id)
      )
    );
  }

  return { scheduledCount: tasksToInsert.length };
}

/**
 * Elimina de `planner_tasks` todos los bloques asociados a una lista de order_ids
 * (usado al anular/eliminar órdenes o antes de re-planificar).
 */
export async function removePlannerTasksByOrderIds(
  orderIds: string[],
  providedSupabase?: any
): Promise<void> {
  if (!orderIds || orderIds.length === 0) return;
  const supabase = providedSupabase || getAdminSupabase();
  await supabase.from('planner_tasks').delete().in('order_id', orderIds);
}

/**
 * Re-sincroniza el planificador cuando se edita la costurera o las horas de una orden en Gobernanza.
 */
export async function syncPlannerForUpdatedOrders(
  orderIds: string[],
  providedSupabase?: any
): Promise<void> {
  if (!orderIds || orderIds.length === 0) return;
  const supabase = providedSupabase || getAdminSupabase();

  const { data: orders } = await supabase
    .from('production_orders')
    .select('id, description, assigned_operator_id, estimated_hours, status, production_start_date, customers(full_name)')
    .in('id', orderIds);

  if (!orders || orders.length === 0) return;

  // 1. Limpiar los bloques actuales en planner_tasks para estas órdenes
  await removePlannerTasksByOrderIds(orderIds, supabase);

  // 2. Re-planificar únicamente las que sigan activas y tengan costurera asignada
  const toReschedule: AutoScheduleItem[] = orders
    .filter((o: any) =>
      o.status !== 'delivered' &&
      o.status !== 'cancelled' &&
      o.status !== 'cancelado' &&
      o.assigned_operator_id
    )
    .map((o: any) => {
      const custName = Array.isArray(o.customers) ? o.customers[0]?.full_name : o.customers?.full_name;
      return {
        orderId: o.id,
        description: o.description || 'Prenda',
        customerName: custName || 'Cliente',
        operatorId: o.assigned_operator_id,
        hours: Math.max(1, Number(o.estimated_hours || 0)),
        startDate: o.production_start_date || null,
      };
    });

  if (toReschedule.length > 0) {
    await autoScheduleProductionOrders(toReschedule, supabase);
  }
}
