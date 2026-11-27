import { createClient as createSupabaseClient } from '@supabase/supabase-js';

export interface OrderFinancialSummary {
  baseOrderId: string;
  totalAmount: number;
  initialPaidAmount: number;
  balancePaymentsSum: number;
  totalPaid: number;
  remainingBalance: number;
  isFullyPaid: boolean;
  status: 'completed' | 'partial' | 'pending' | 'cancelled';
  paymentStatusForProd: 'paid' | 'partial' | 'pending';
  customerId: string | null;
  mainRowId: string | null;
  paymentMethod: string | null;
}

function getAdminSupabase() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/**
 * Normaliza un internal_id de orden POS eliminando el sufijo _balance_...
 */
export function getBaseOrderId(orderId: string): string {
  return orderId.split('_balance_')[0];
}

/**
 * Fuente Única de Verdad (Single Source of Truth) para el estado financiero de una orden POS.
 * Regla única (Option A estricta):
 *  - La fila madre (internal_id = baseOrderId) guarda el monto total de la orden y el pago inicial.
 *  - Cada pago posterior crea una fila hija (_balance_) con status = 'completed' y su monto pagado.
 *  - Total Pagado = suma de fila madre (si está aprobada/parcial) + todas las filas _balance_ completadas.
 *    (Con guarda de retrocompatibilidad: si por registros legacy la madre ya tuviera el acumulado,
 *     se limita al máximo coherente para no mostrar saldo negativo).
 */
export async function getOrderFinancialSummary(
  orderId: string,
  providedSupabase?: any
): Promise<OrderFinancialSummary | null> {
  const supabase = providedSupabase || getAdminSupabase();
  const baseOrderId = getBaseOrderId(orderId);

  const { data: rows, error } = await supabase
    .from('sales_ledger')
    .select('*')
    .or(`internal_id.eq.${baseOrderId},internal_id.like.${baseOrderId}_balance_%`)
    .order('created_at', { ascending: true });

  if (error || !rows || rows.length === 0) {
    return null;
  }

  const mainRow = rows.find((r: any) => r.internal_id === baseOrderId);
  if (!mainRow) return null;

  if (mainRow.status === 'cancelled' || mainRow.status === 'canceled' || mainRow.status === 'anulado') {
    return {
      baseOrderId,
      totalAmount: Number(mainRow.total_amount || 0),
      initialPaidAmount: Number(mainRow.paid_amount || 0),
      balancePaymentsSum: 0,
      totalPaid: Number(mainRow.paid_amount || 0),
      remainingBalance: 0,
      isFullyPaid: false,
      status: 'cancelled',
      paymentStatusForProd: 'pending',
      customerId: mainRow.customer_id || null,
      mainRowId: mainRow.id,
      paymentMethod: mainRow.payment_method || null,
    };
  }

  const totalAmount = Number(mainRow.total_amount || 0);
  const balanceRows = rows.filter(
    (r: any) =>
      r.internal_id.startsWith(`${baseOrderId}_balance_`) &&
      (r.status === 'completed' || r.status === 'paid')
  );

  const balancePaymentsSum = balanceRows.reduce(
    (sum: number, r: any) => sum + Number(r.paid_amount || r.total_amount || 0),
    0
  );

  const mainPaidRaw = Number(mainRow.paid_amount || 0);
  // Si es una orden bajo Option A estricta: totalPaid = mainPaidRaw + balancePaymentsSum.
  // Si por datos legacy mainPaidRaw ya incluía los balances (mainPaidRaw + balancePaymentsSum > totalAmount),
  // ajustamos initialPaidAmount con el mismo criterio que Contabilidad ERP.
  const initialPaidAmount =
    mainPaidRaw + balancePaymentsSum > totalAmount && totalAmount > 0
      ? Math.max(0, totalAmount - balancePaymentsSum)
      : mainPaidRaw;

  const totalPaid = Math.min(totalAmount, initialPaidAmount + balancePaymentsSum);
  const remainingBalance = Math.max(0, totalAmount - totalPaid);
  const isFullyPaid = totalAmount > 0 ? remainingBalance <= 0 : mainRow.status === 'completed';

  let status: 'completed' | 'partial' | 'pending' = 'pending';
  if (isFullyPaid) {
    status = 'completed';
  } else if (totalPaid > 0) {
    status = 'partial';
  }

  const paymentStatusForProd: 'paid' | 'partial' | 'pending' =
    status === 'completed' ? 'paid' : status === 'partial' ? 'partial' : 'pending';

  return {
    baseOrderId,
    totalAmount,
    initialPaidAmount,
    balancePaymentsSum,
    totalPaid,
    remainingBalance,
    isFullyPaid,
    status,
    paymentStatusForProd,
    customerId: mainRow.customer_id || null,
    mainRowId: mainRow.id,
    paymentMethod: mainRow.payment_method || null,
  };
}

/**
 * Reconcilia el estado de la fila madre en `sales_ledger` y las prendas en `production_orders`
 * usando la Fuente Única de Verdad (sin sobrescribir el monto inicial de la fila madre).
 */
export async function reconcileOrderFinancials(
  orderId: string,
  options?: { paymentMethodOverride?: string; externalTransactionId?: string },
  providedSupabase?: any
): Promise<OrderFinancialSummary | null> {
  const supabase = providedSupabase || getAdminSupabase();
  const summary = await getOrderFinancialSummary(orderId, supabase);
  if (!summary || summary.status === 'cancelled') return summary;

  const mainUpdate: Record<string, any> = {
    status: summary.status,
  };
  if (options?.paymentMethodOverride && summary.initialPaidAmount === 0) {
    mainUpdate.payment_method = options.paymentMethodOverride;
  }
  if (options?.externalTransactionId) {
    mainUpdate.external_transaction_id = options.externalTransactionId;
  }

  await supabase
    .from('sales_ledger')
    .update(mainUpdate)
    .eq('internal_id', summary.baseOrderId);

  const prodUpdate: Record<string, any> = {
    payment_status: summary.paymentStatusForProd,
    paid_amount: summary.totalPaid,
  };
  await supabase
    .from('production_orders')
    .update(prodUpdate)
    .eq('pos_order_id', summary.baseOrderId);

  return summary;
}
