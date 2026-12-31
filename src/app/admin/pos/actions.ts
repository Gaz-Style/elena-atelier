'use server';

import nodemailer from 'nodemailer';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { getCurrentCashRegisterAction } from '../caja/actions';
import { getColacionConfig, generateTallerSlots } from '@/lib/horarios';

// INTERRUPTOR DE SEGURIDAD: Cambiar a 'true' para reactivar el envío automático de confirmaciones de pago a clientes por WhatsApp
const ENABLE_CLIENT_PAYMENT_WHATSAPP = true;

const getAdminClient = () => {
    return createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
};

export async function getPendingBalancesAction() {
    const supabase = await createClient();
    const { data: sales, error } = await supabase
        .from('sales_ledger')
        .select('id, internal_id, customer_id, total_amount, paid_amount')
        .in('status', ['pending', 'partial'])
        .not('customer_id', 'is', null);

    if (error) return { success: false, error: error.message };
    
    // Obtener pagos de balance completados para asegurar que el pagado sea 100% exacto
    const { data: balancePayments } = await supabase
        .from('sales_ledger')
        .select('internal_id, paid_amount, total_amount')
        .like('internal_id', '%_balance_%')
        .eq('status', 'completed');

    const balancePaidMap: Record<string, number> = {};
    if (balancePayments) {
        for (const bp of balancePayments) {
            const baseId = bp.internal_id.split('_balance_')[0];
            const p = Number(bp.paid_amount) || Number(bp.total_amount) || 0;
            balancePaidMap[baseId] = (balancePaidMap[baseId] || 0) + p;
        }
    }

    const { data: prodOrders } = await supabase
        .from('production_orders')
        .select('pos_order_id, paid_amount')
        .not('pos_order_id', 'is', null);

    const prodPaidMap: Record<string, number> = {};
    if (prodOrders) {
        for (const po of prodOrders) {
            if (po.pos_order_id) {
                prodPaidMap[po.pos_order_id] = Math.max(prodPaidMap[po.pos_order_id] || 0, Number(po.paid_amount || 0));
            }
        }
    }

    const balancesByCustomer: Record<string, { internal_id: string, balance: number, sale_id: number }[]> = {};
    if (sales) {
        for (const sale of sales) {
            // Ignorar sub-registros de intentos de abono para evitar tarjetas duplicadas
            if (sale.internal_id?.includes('_balance_')) continue;

            const baseId = sale.internal_id;
            const mainPaidRaw = Number(sale.paid_amount || 0);
            const balancePaidSum = balancePaidMap[baseId] || 0;
            const total = Number(sale.total_amount || 0);

            // Fórmula canónica (Option A): fila madre (abono inicial) + filas _balance_ completadas,
            // con guarda retrocompatible por si registros legacy ya tenían el acumulado en la fila madre.
            const initialPaid = (mainPaidRaw + balancePaidSum > total && total > 0)
                ? Math.max(0, total - balancePaidSum)
                : mainPaidRaw;
            const effectivePaid = Math.min(total, Math.max(initialPaid + balancePaidSum, prodPaidMap[baseId] || 0));
            const balance = Math.max(0, total - effectivePaid);

            if (balance > 0 && sale.customer_id) {
                if (!balancesByCustomer[sale.customer_id]) balancesByCustomer[sale.customer_id] = [];
                balancesByCustomer[sale.customer_id].push({
                    sale_id: sale.id,
                    internal_id: sale.internal_id,
                    balance
                });
            }
        }
    }
    
    return { success: true, balancesByCustomer };
}

import fs from 'fs';
import path from 'path';
const backgroundImgBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAGUlEQVR4nO3BMQEAAADCoPVPbQ0PoAAAAAAAAAAA8F8bGgABxZqVdgAAAABJRU5ErkJggg==';

// ── LOGO REUTILIZABLE (editar solo aquí) ──
const emailLogoHtml = `
    <table align="center" border="0" cellpadding="0" cellspacing="0" style="margin: 0 auto; width: 150px; text-align: center;">
      <tr>
        <td style="font-family:'Playfair Display', Georgia, serif; font-size: 26px; font-weight: 900; color: #FFFFFF; letter-spacing: 10px; text-transform: uppercase; text-align: center; line-height: 1; padding: 0 0 0 10px;">
          ELENA
        </td>
      </tr>
      <tr>
        <td style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; letter-spacing: 4.2px; text-transform: uppercase; text-align: center; padding-top: 8px; line-height: 1; padding-left: 4.2px;">
          LA COSTURERA
        </td>
      </tr>
    </table>`;

export async function sendBudgetEmailAction(payload: {
    customerEmail: string;
    customerName: string;
    budgetLink: string;
    items: { name: string; price: number; category: string; notes?: string }[];
    total: number;
}) {
    try {
        const { customerEmail, customerName, items, total, budgetLink } = payload;
        
        const smtpUser = process.env.SMTP_USER || '';
        const smtpPassword = process.env.SMTP_PASSWORD || '';

        if (!smtpUser || !smtpPassword) {
            console.error('Faltan variables SMTP_USER o SMTP_PASSWORD en el entorno.');
            return { success: false, error: 'Credenciales de correo no configuradas en el servidor.' };
        }

        const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: {
                user: smtpUser,
                pass: smtpPassword,
            },
        });

        const formatCurrency = (val: number) => {
            return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(val);
        };

        const attachments = [];
        let cardBgUrl = '';

        const filePath = path.join(process.cwd(), 'public', 'trabajos', 'model_desnuda_bw.png');
        if (fs.existsSync(filePath)) {
            attachments.push({
                filename: 'model_desnuda_bw.png',
                path: filePath,
                cid: 'luxuryPassBg'
            });
            cardBgUrl = 'cid:luxuryPassBg';
        } else {
            cardBgUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAGUlEQVR4nO3BMQEAAADCoPVPbQ0PoAAAAAAAAAAA8F8bGgABxZqVdgAAAABJRU5ErkJggg==';
        }

        const itemsRowsHtml = items.map((item) => {
            const truncatedNotes = item.notes ? (item.notes.length > 1200 ? item.notes.substring(0, 1200) + '...' : item.notes) : '';
            return `
            <tr style="border-bottom: 1px solid rgba(245, 242, 235, 0.08);">
                <td style="padding: 10px 0; text-align: left; vertical-align: top; font-family: 'Inter', sans-serif;">
                    <p style="margin: 0; font-size: 11px; font-weight: 500; color: #FFFFFF; line-height: 1.3; letter-spacing: 0.5px;">${item.name}</p>
                    <span style="font-size: 8px; text-transform: uppercase; color: #8A857D; font-weight: 500; letter-spacing: 1.5px; display: inline-block; margin-top: 2px;">${item.category}</span>
                    ${truncatedNotes ? `<p style="margin: 4px 0 0 0; font-size: 9px; color: #A09B93; font-style: italic; font-weight: 300; line-height: 1.4;">"${truncatedNotes}"</p>` : ''}
                </td>
                <td style="padding: 10px 0; text-align: right; vertical-align: top; font-family: 'Playfair Display', Georgia, serif; font-size: 12px; font-weight: bold; color: #C17F5F;">
                    ${formatCurrency(item.price)}
                </td>
            </tr>
        `}).join('');

        const htmlContent = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Elena La Costurera — Presupuesto</title>
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,300;0,400;0,700;1,300&family=Inter:wght@200;300;400;500;600&display=swap" rel="stylesheet">
</head>
<body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; background-color: #F0EDE8; margin: 0; padding: 24px; -webkit-font-smoothing: antialiased;">
  <!-- Card Container -->
  <div style="max-width: 360px; margin: 0 auto; background-color: #1A1A1A; background-image: linear-gradient(to bottom, rgba(26, 26, 26, 0.25) 0%, rgba(26, 26, 26, 0.85) 60%, #1A1A1A 100%), url('${cardBgUrl}'); background-size: cover; background-position: center; border-radius: 24px; box-shadow: 0 25px 50px rgba(0,0,0,0.2); border: 1px solid rgba(245, 242, 235, 0.15); overflow: hidden; color: #F5F5F0;">
    
    <!-- Tag Hole -->
    <div style="width: 12px; height: 12px; background-color: #F0EDE8; border-radius: 50%; margin: 28px auto 0 auto; opacity: 0.9;"></div>
    
    <!-- Header -->
    <div style="text-align: center; padding: 28px 20px 24px 20px;">
      <table align="center" border="0" cellpadding="0" cellspacing="0" style="margin: 0 auto; width: 130px; border-collapse: collapse;">
        <tr>
          <td>
            <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td align="left" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">L</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">N</td>
                <td align="right" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding-top: 8px; line-height: 1; font-size: 1px;">&nbsp;</td>
        </tr>
        <tr>
          <td>
            <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">L</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0; width: 6px;">&nbsp;</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">C</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">O</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">S</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">T</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">U</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">R</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">R</td>
                <td align="right" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>
    
    <!-- Table-based Ticket Divider -->
    <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; margin: 0; border-collapse: collapse;">
      <tr>
        <td style="width: 8px; height: 16px; background-color: #F0EDE8; border-radius: 0 8px 8px 0;"></td>
        <td style="border-bottom: 1px dashed rgba(245, 242, 235, 0.12); vertical-align: middle; height: 8px; line-height: 1px; font-size: 1px;">&nbsp;</td>
        <td style="width: 8px; height: 16px; background-color: #F0EDE8; border-radius: 8px 0 0 8px;"></td>
      </tr>
    </table>
    
    <!-- Body -->
    <div style="padding: 36px 30px 40px 30px; text-align: center;">
      <p style="font-size: 8px; font-weight: 600; color: #C17F5F; letter-spacing: 5px; text-transform: uppercase; margin: 0 0 4px 0; font-family: 'Inter', sans-serif;">Propuesta Atelier</p>
      
      <p style="font-family: 'Playfair Display', Georgia, serif; font-size: 24px; font-style: italic; font-weight: 400; color: #F5F5F0; margin: 0 0 36px 0; letter-spacing: 0.5px;">¡Hola ${customerName}!</p>
      
      <div style="margin-bottom: 30px;">
        <p style="color: #F5F5F0; font-size: 13px; line-height: 1.6; font-weight: 300; margin-bottom: 30px; opacity: 0.9;">
          Adjuntamos la propuesta formal y presupuesto para el servicio de costura solicitado en nuestro atelier.
        </p>

        <div style="margin-bottom: 24px; text-align: left;">
            <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">
                ${itemsRowsHtml}
            </table>
            <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">
                <tr>
                    <td style="padding: 4px 0; text-align: left; font-size: 8px; font-weight: 600; color: #8A857D; letter-spacing: 2px; text-transform: uppercase; font-family: 'Inter', sans-serif;">Total Presupuestado</td>
                    <td style="padding: 4px 0; text-align: right; font-family: 'Playfair Display', Georgia, serif; font-size: 18px; font-weight: 300; color: #C17F5F;">
                        ${formatCurrency(total)}
                    </td>
                </tr>
            </table>
        </div>
        
        <!-- Botón de Pago -->
        <div style="margin: 30px 0 20px 0; text-align: center;">
          <a href="${budgetLink}" target="_blank" style="display: block; background-color: #C17F5F; color: #FFFFFF !important; text-decoration: none; padding: 15px 24px; font-size: 9px; font-weight: bold; text-transform: uppercase; letter-spacing: 2.5px; border-radius: 2px; border: 1px solid #C17F5F; font-family: 'Inter', sans-serif; box-shadow: 0 4px 12px rgba(193, 127, 95, 0.25);">
            REVISAR Y AGENDAR
          </a>
        </div>
      </div>
      
      <!-- Barcode -->
      <div style="margin: 36px 0 12px 0; text-align: center; opacity: 0.7;">
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 2px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 3px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 2px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 4px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1.5px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <div style="font-size: 7.5px; color: #8A857D; letter-spacing: 4px; margin-top: 6px; text-transform: uppercase; font-family: 'Inter', sans-serif;">ELENA*PRESUPUESTO*LA*COSTURERA</div>
      </div>
      
      <p style="font-size: 8px; color: #8A857D; letter-spacing: 2.5px; margin-top: 28px; font-weight: 400; font-family: 'Inter', sans-serif;">Av. Tabancura 1091 · Vitacura</p>
    </div>
  </div>
</body>
</html>`;

        const fromAddress = smtpUser.includes('gmail.com') ? 'contacto@elenalacosturera.cl' : smtpUser;
        const info = await transporter.sendMail({
            from: `"ELENA La Costurera" <${fromAddress}>`,
            to: customerEmail,
            subject: 'Presupuesto Formal - ELENA La Costurera',
            html: htmlContent,
            attachments: attachments,
        });

        console.log('Correo enviado de forma exitosa:', info.messageId);
        return { success: true };
    } catch (err: unknown) {
        console.error('Error al enviar correo por SMTP de Google:', err);
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function sendOrderConfirmationEmailAction(payload: {
    customerEmail: string;
    customerName: string;
    orderId: number;
    items: { 
        name: string; 
        price: number; 
        category: string; 
        notes?: string;
        images?: { url: string; notes?: string }[];
    }[];
    total: number;
    paidAmount?: number;
    discountAmount?: number;
    paymentMethod: string;
    date: string;
    deliveryDate: string;
    deliveryWindowStart?: string;
    deliveryWindowEnd?: string;
    paymentUrl?: string;
    splitCashAmount?: number;
    splitCardAmount?: number;
    subject?: string;
}) {
    try {
        const { customerEmail, customerName, orderId, items, total, paidAmount, discountAmount, paymentMethod, date, deliveryDate, deliveryWindowStart, deliveryWindowEnd, paymentUrl: providedPaymentUrl, splitCashAmount, splitCardAmount, subject } = payload;

        let finalItems = items;
        let originalTotal = total;
        let isBalancePayment = subject?.toLowerCase().includes('saldo') || false;
        let dbPaidAmount = paidAmount !== undefined ? paidAmount : total;
        let dbBalance = Math.max(0, originalTotal - dbPaidAmount);

        const supabase = getAdminClient();
        const { getOrderFinancialSummary } = await import('@/lib/orders/order-financial-service');
        const financialSummary = await getOrderFinancialSummary(`order_${orderId}`, supabase);

        if (financialSummary) {
            originalTotal = financialSummary.totalAmount;
            dbPaidAmount = paidAmount !== undefined
                ? Math.max(paidAmount, financialSummary.totalPaid)
                : financialSummary.totalPaid;
            dbBalance = Math.max(0, originalTotal - dbPaidAmount);
        }

        // Detect if it's a balance payment by checking the cart items
        if (items.length === 1 && (items[0].category === 'pago_saldo' || items[0].name.toLowerCase().includes('pago saldo'))) {
            isBalancePayment = true;

            // Get original items
            const { data: prodOrders } = await supabase.from('production_orders').select('*').eq('pos_order_id', `order_${orderId}`);
            if (prodOrders && prodOrders.length > 0) {
                const itemCount = prodOrders.length;
                const averagePrice = Math.round(originalTotal / itemCount);
                finalItems = prodOrders.map((item, idx) => ({
                    name: item.description || 'Prenda de Vestir',
                    price: idx === itemCount - 1 ? (originalTotal - averagePrice * (itemCount - 1)) : averagePrice,
                    category: item.order_type === 'bespoke' ? 'Alta Costura' : 'Prenda',
                    notes: item.notes || ''
                }));
            } else if (orderId > 0 && dbBalance === 0) {
                // Si el saldo saldado corresponde a una venta solo de cursos,
                // payOrderBalanceAction -> sendOrderConfirmationEmailByOrderIdAction ya envió el correo de bienvenida.
                const baseRef = `order_${orderId}`;
                const { data: courseCandidates } = await supabase
                    .from('course_leads')
                    .select('id, message, chat_transcript')
                    .ilike('message', `%${baseRef}%`)
                    .limit(5);
                const isCourseOnlyBalance = (courseCandidates || []).some((lead: any) => {
                    const ref = lead?.chat_transcript?.enrollment?.payment_ref;
                    const msg = String(lead?.message || '');
                    return ref === baseRef || msg.includes(`[POS ${baseRef} `) || msg.includes(`[POS ${baseRef}·`) || msg.includes(`[POS ${baseRef}]`);
                });
                if (isCourseOnlyBalance) {
                    return { success: true };
                }
            }
        }

        // Format delivery date for display
        const deliveryDateObj = new Date(deliveryDate);
        const isInvalidDate = isNaN(deliveryDateObj.getTime());
        const deliveryDateFormatted = isInvalidDate
            ? deliveryDate
            : deliveryDateObj.toLocaleDateString('es-CL', {
                weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
            });
        const deliveryTimeFormatted = isInvalidDate
            ? ''
            : deliveryDateObj.toLocaleTimeString('es-CL', {
                hour: '2-digit', minute: '2-digit', hour12: false
            });

        const smtpUser = process.env.SMTP_USER || '';
        const smtpPassword = process.env.SMTP_PASSWORD || '';

        if (!smtpUser || !smtpPassword) {
            console.error('Faltan variables SMTP_USER o SMTP_PASSWORD en el entorno.');
            return { success: false, error: 'Credenciales de correo no configuradas en el servidor.' };
        }

        const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: {
                user: smtpUser,
                pass: smtpPassword,
            },
        });

        const formatCurrency = (val: number) => {
            return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(val);
        };

        const firstName = customerName.split(' ')[0];
        const paymentLabel = paymentMethod === 'card' ? 'Mercado Pago' : 'Efectivo / Transferencia';

        // Usar link de pago si fue provisto (ej. Transbank)
        let paymentUrl = providedPaymentUrl || '';

        const itemsRowsHtml = items.map((item) => `
            <tr style="border-bottom: 1px solid #EDE8DF;">
                <td style="padding: 12px 8px; text-align: left; vertical-align: top; font-family:'Inter', sans-serif;">
                    <p style="margin: 0; font-size: 13px; font-weight: 500; color: #1A1A1A;">${item.name}</p>
                    <span style="font-size: 9px; text-transform: uppercase; color: #C17F5F; font-weight: 600; letter-spacing: 1px;">${item.category}</span>
                    ${item.notes ? `<p style="margin: 4px 0 0 0; font-size: 11px; color: #7A7268; font-style: italic; font-weight: 300;">"${item.notes}"</p>` : ''}
                </td>
                <td style="padding: 12px 8px; text-align: right; vertical-align: top; font-family:'Playfair Display', Georgia, serif; font-size: 13px; font-weight: bold; color: #1A1A1A;">
                    ${formatCurrency(item.price)}
                </td>
            </tr>
        `).join('');

        const attachments = [];
        let cardBgUrl = '';

        const filePath = path.join(process.cwd(), 'public', 'trabajos', 'model_desnuda_bw.png');
        if (fs.existsSync(filePath)) {
            attachments.push({
                filename: 'model_desnuda_bw.png',
                path: filePath,
                cid: 'luxuryPassBg'
            });
            cardBgUrl = 'cid:luxuryPassBg';
        } else {
            // Transparent 1x1 fallback so it doesn't break URL loading
            cardBgUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAGUlEQVR4nO3BMQEAAADCoPVPbQ0PoAAAAAAAAAAA8F8bGgABxZqVdgAAAABJRU5ErkJggg==';
        }

        const itemsSubtotal = finalItems.reduce((sum, it) => sum + Number(it.price || 0), 0);
        const computedDiscount =
            discountAmount && discountAmount > 0
                ? discountAmount
                : itemsSubtotal > originalTotal
                ? itemsSubtotal - originalTotal
                : 0;
        const displaySubtotal = computedDiscount > 0 ? originalTotal + computedDiscount : originalTotal;

        const garmentsSectionHtml = `
            <div style="margin-bottom: 24px; text-align: left;">
              <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">
                ${finalItems.map(item => {
                  const truncatedNotes = item.notes ? (item.notes.length > 1200 ? item.notes.substring(0, 1200) + '...' : item.notes) : '';
                  return `
                  <tr style="border-bottom: 1px solid rgba(245, 242, 235, 0.08);">
                    <td style="padding: 10px 0; text-align: left; vertical-align: top; font-family: 'Inter', sans-serif;">
                      <p style="margin: 0; font-size: 11px; font-weight: 500; color: #FFFFFF; line-height: 1.3; letter-spacing: 0.5px;">${item.name}</p>
                      <span style="font-size: 8px; text-transform: uppercase; color: #8A857D; font-weight: 500; letter-spacing: 1.5px; display: inline-block; margin-top: 2px;">${item.category}</span>
                      ${truncatedNotes ? `<p style="margin: 4px 0 0 0; font-size: 9px; color: #A09B93; font-style: italic; font-weight: 300; line-height: 1.4;">"${truncatedNotes}"</p>` : ''}
                    </td>
                    <td style="padding: 10px 0; text-align: right; vertical-align: top; font-family: 'Playfair Display', Georgia, serif; font-size: 12px; font-weight: bold; color: #C17F5F;">
                      ${formatCurrency(item.price)}
                    </td>
                  </tr>
                `}).join('')}
              </table>
              <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">
                ${computedDiscount > 0 ? `
                <tr>
                  <td style="padding: 4px 0; text-align: left; font-size: 8px; font-weight: 600; color: #8A857D; letter-spacing: 2px; text-transform: uppercase; font-family: 'Inter', sans-serif;">Subtotal Prendas</td>
                  <td style="padding: 4px 0; text-align: right; font-family: 'Playfair Display', Georgia, serif; font-size: 14px; font-weight: 300; color: #E5E0D8;">
                    ${formatCurrency(displaySubtotal)}
                  </td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; text-align: left; font-size: 8px; font-weight: 600; color: #E57373; letter-spacing: 2px; text-transform: uppercase; font-family: 'Inter', sans-serif;">Descuento Aplicado</td>
                  <td style="padding: 4px 0; text-align: right; font-family: 'Playfair Display', Georgia, serif; font-size: 14px; font-weight: bold; color: #E57373;">
                    -${formatCurrency(computedDiscount)}
                  </td>
                </tr>
                ` : ''}
                <tr>
                  <td style="padding: 4px 0; text-align: left; font-size: 8px; font-weight: 600; color: #8A857D; letter-spacing: 2px; text-transform: uppercase; font-family: 'Inter', sans-serif;">Total Orden</td>
                  <td style="padding: 4px 0; text-align: right; font-family: 'Playfair Display', Georgia, serif; font-size: 18px; font-weight: 300; color: #C17F5F;">
                    ${formatCurrency(originalTotal)}
                  </td>
                </tr>
                ${dbPaidAmount < originalTotal ? `
                <tr>
                  <td style="padding: 4px 0; text-align: left; font-size: 8px; font-weight: 600; color: #8A857D; letter-spacing: 2px; text-transform: uppercase; font-family: 'Inter', sans-serif;">Monto Abonado</td>
                  <td style="padding: 4px 0; text-align: right; font-family: 'Playfair Display', Georgia, serif; font-size: 14px; font-weight: bold; color: #E5E0D8;">
                    ${formatCurrency(dbPaidAmount)}
                  </td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; text-align: left; font-size: 8px; font-weight: 600; color: #C17F5F; letter-spacing: 2px; text-transform: uppercase; font-family: 'Inter', sans-serif;">Saldo Pendiente</td>
                  <td style="padding: 4px 0; text-align: right; font-family: 'Playfair Display', Georgia, serif; font-size: 14px; font-weight: bold; color: #C17F5F;">
                    ${formatCurrency(dbBalance)}
                  </td>
                </tr>
                ` : `
                <tr>
                  <td style="padding: 4px 0; text-align: left; font-size: 8px; font-weight: 600; color: #8A857D; letter-spacing: 2px; text-transform: uppercase; font-family: 'Inter', sans-serif;">Monto Pagado</td>
                  <td style="padding: 4px 0; text-align: right; font-family: 'Playfair Display', Georgia, serif; font-size: 14px; font-weight: bold; color: #E5E0D8;">
                    ${formatCurrency(originalTotal)}
                  </td>
                </tr>
                `}
                ${splitCashAmount || splitCardAmount ? `
                <tr>
                  <td style="padding: 4px 0; text-align: left; font-size: 8px; font-weight: 600; color: #8A857D; letter-spacing: 2px; text-transform: uppercase; font-family: 'Inter', sans-serif;">Pagado en Efectivo / Transf.</td>
                  <td style="padding: 4px 0; text-align: right; font-family: 'Playfair Display', Georgia, serif; font-size: 14px; font-weight: 300; color: #E5E0D8;">
                    ${formatCurrency(splitCashAmount || 0)}
                  </td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; text-align: left; font-size: 8px; font-weight: 600; color: #8A857D; letter-spacing: 2px; text-transform: uppercase; font-family: 'Inter', sans-serif;">Pagado con Tarjeta</td>
                  <td style="padding: 4px 0; text-align: right; font-family: 'Playfair Display', Georgia, serif; font-size: 14px; font-weight: 300; color: #E5E0D8;">
                    ${formatCurrency(splitCardAmount || 0)}
                  </td>
                </tr>
                ` : ''}
              </table>
            </div>
            `;

        // Simplified email HTML template
        const htmlContent = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Elena La Costurera — Luxury Pass</title>
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,300;0,400;0,700;1,300&family=Inter:wght@200;300;400;500;600&display=swap" rel="stylesheet">
</head>
<body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; background-color: #F0EDE8; margin: 0; padding: 24px; -webkit-font-smoothing: antialiased;">
  <!-- Card Container -->
  <div style="max-width: 360px; margin: 0 auto; background-color: #1A1A1A; background-image: linear-gradient(to bottom, rgba(26, 26, 26, 0.25) 0%, rgba(26, 26, 26, 0.85) 60%, #1A1A1A 100%), url('${cardBgUrl}'); background-size: cover; background-position: center; border-radius: 24px; box-shadow: 0 25px 50px rgba(0,0,0,0.2); border: 1px solid rgba(245, 242, 235, 0.15); overflow: hidden; color: #F5F5F0;">
    
    <!-- Tag Hole -->
    <div style="width: 12px; height: 12px; background-color: #F0EDE8; border-radius: 50%; margin: 28px auto 0 auto; opacity: 0.9;"></div>
    
    <!-- Header -->
    <div style="text-align: center; padding: 28px 20px 24px 20px;">
      <table align="center" border="0" cellpadding="0" cellspacing="0" style="margin: 0 auto; width: 130px; border-collapse: collapse;">
        <tr>
          <td>
            <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td align="left" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">L</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">N</td>
                <td align="right" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding-top: 8px; line-height: 1; font-size: 1px;">&nbsp;</td>
        </tr>
        <tr>
          <td>
            <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">L</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0; width: 6px;">&nbsp;</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">C</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">O</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">S</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">T</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">U</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">R</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">R</td>
                <td align="right" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>
    
    <!-- Table-based Ticket Divider -->
    <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; margin: 0; border-collapse: collapse;">
      <tr>
        <td style="width: 8px; height: 16px; background-color: #F0EDE8; border-radius: 0 8px 8px 0;"></td>
        <td style="border-bottom: 1px dashed rgba(245, 242, 235, 0.12); vertical-align: middle; height: 8px; line-height: 1px; font-size: 1px;">&nbsp;</td>
        <td style="width: 8px; height: 16px; background-color: #F0EDE8; border-radius: 8px 0 0 8px;"></td>
      </tr>
    </table>
    
    <!-- Body -->
    <div style="padding: 36px 30px 40px 30px; text-align: center;">
      <p style="font-size: 8px; font-weight: 600; color: #C17F5F; letter-spacing: 5px; text-transform: uppercase; margin: 0 0 4px 0; font-family: 'Inter', sans-serif;">${isBalancePayment ? 'Pago de Saldo' : 'Ingreso Atelier'}</p>
      <h2 style="font-family: 'Playfair Display', Georgia, serif; font-size: 56px; font-weight: 300; color: #FFFFFF; margin: 0 0 28px 0; line-height: 1; letter-spacing: -2px;">#${orderId}</h2>
      
      <p style="font-family: 'Playfair Display', Georgia, serif; font-size: 20px; font-style: italic; font-weight: 400; color: #F5F5F0; margin: 0 0 36px 0; letter-spacing: 0.5px;">${customerName}</p>
      
      <div style="margin-bottom: 30px;">
        ${garmentsSectionHtml}
        
        <div style="border: 1px solid rgba(245, 242, 235, 0.15); border-radius: 4px; display: inline-block; padding: 16px 24px; background-color: rgba(255, 255, 255, 0.03); margin-bottom: 20px; text-align: center; width: 85%;">
          <p style="font-size: 8px; font-weight: 600; color: #C17F5F; letter-spacing: 2px; text-transform: uppercase; margin: 0 0 6px 0; font-family: 'Inter', sans-serif;">LUXURY PASS & NOTA DE ENTREGA</p>
          <hr style="border: 0; border-top: 1px solid rgba(245, 242, 235, 0.1); margin: 8px 0 12px 0;">
          <span style="font-size: 8px; text-transform: uppercase; color: #8A857D; letter-spacing: 1px;">Fecha Programada de Retiro</span><br>
          <strong style="font-size: 14px; color: #FFFFFF; font-family: 'Playfair Display', Georgia, serif; display: inline-block; margin-top: 4px; margin-bottom: 12px;">${deliveryDateFormatted}</strong><br>
          <span style="font-size: 8px; text-transform: uppercase; color: #8A857D; letter-spacing: 1px;">Horario Exclusivo de Entrega</span><br>
          <strong style="font-size: 12px; color: #C17F5F; font-family: 'Inter', sans-serif; display: inline-block; margin-top: 4px;">${deliveryWindowStart || '15:00'} a ${deliveryWindowEnd || '18:00'} hrs</strong>
          <p style="font-size: 8px; color: #8A857D; font-style: italic; margin-top: 12px; line-height: 1.4; margin-bottom: 0;">
            *Por motivos de control de calidad y aforo en el taller, su prenda estará lista para retiro estrictamente en la fecha y bloque horario señalados.
          </p>
        </div>

        ${paymentUrl && (paymentMethod === 'transbank' || paymentMethod.toLowerCase().includes('contra entrega')) ? `
        <!-- Botón de Pago -->
        <div style="margin: 12px 0 20px 0; text-align: center;">
          <a href="${paymentUrl}" target="_blank" style="display: block; background-color: #C17F5F; color: #FFFFFF !important; text-decoration: none; padding: 15px 24px; font-size: 9px; font-weight: bold; text-transform: uppercase; letter-spacing: 2.5px; border-radius: 2px; border: 1px solid #C17F5F; font-family: 'Inter', sans-serif; box-shadow: 0 4px 12px rgba(193, 127, 95, 0.25);">
            PAGAR EN LÍNEA: ${formatCurrency(total)}
          </a>
        </div>
        ` : ''}
      </div>
      
      <!-- Barcode -->
      <div style="margin: 36px 0 12px 0; text-align: center; opacity: 0.7;">
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 2px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 3px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 2px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 4px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1.5px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <div style="font-size: 7.5px; color: #8A857D; letter-spacing: 4px; margin-top: 6px; text-transform: uppercase; font-family: 'Inter', sans-serif;">ELENA*${orderId}*LA*COSTURERA</div>
      </div>
      
      <p style="font-size: 8px; color: #8A857D; letter-spacing: 2.5px; margin-top: 28px; font-weight: 400; font-family: 'Inter', sans-serif;">Av. Tabancura 1091 · Vitacura</p>
    </div>
  </div>
</body>
</html>`;

        const fromAddress = smtpUser.includes('gmail.com') ? 'contacto@elenalacosturera.cl' : smtpUser;
        const info = await transporter.sendMail({
            from: `"ELENA La Costurera" <${fromAddress}>`,
            to: customerEmail,
            subject: subject || `Tu pieza ya ingresó al atelier — ELENA La Costurera`,
            html: htmlContent,
            attachments: attachments,
        });

        console.log('Correo de confirmación enviado:', info.messageId);
        return { success: true };
    } catch (err: unknown) {
        console.error('Error al enviar correo por SMTP de Google:', err);
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
}

async function syncAndSendPOSCourseWelcomeEmails(
    baseOrderId: string,
    supabase: ReturnType<typeof getAdminClient>,
    options: {
        isCompleted: boolean;
        paidAmount: number;
        paymentMethod?: string | null;
        customerEmail?: string;
        customerName?: string;
    }
): Promise<{ hasCourseLeads: boolean; sentCount: number; courseLeads: any[] }> {
    // No interferir con inscripciones online (/cursos/inscripcion -> prefijo CUR_)
    if (!baseOrderId || baseOrderId.startsWith('CUR_') || baseOrderId.startsWith('order_CUR_')) {
        return { hasCourseLeads: false, sentCount: 0, courseLeads: [] };
    }

    const { data: candidates } = await supabase
        .from('course_leads')
        .select('id, full_name, email, phone, course_id, course_name, status, message, chat_transcript')
        .ilike('message', `%${baseOrderId}%`)
        .limit(20);

    const matchedLeads = (candidates || []).filter((lead: any) => {
        const ref = lead?.chat_transcript?.enrollment?.payment_ref;
        const msg = String(lead?.message || '');
        return ref === baseOrderId || msg.includes(`[POS ${baseOrderId} `) || msg.includes(`[POS ${baseOrderId}·`) || msg.includes(`[POS ${baseOrderId}]`);
    });

    if (matchedLeads.length === 0) {
        return { hasCourseLeads: false, sentCount: 0, courseLeads: [] };
    }

    let sentCount = 0;
    const nowIso = new Date().toISOString();

    for (const lead of matchedLeads) {
        const existingTranscript = lead.chat_transcript && typeof lead.chat_transcript === 'object' && !Array.isArray(lead.chat_transcript)
            ? lead.chat_transcript
            : {};
        const existingEnrollment = existingTranscript.enrollment || {};
        const existingHistory = Array.isArray(existingTranscript.history)
            ? existingTranscript.history
            : Array.isArray(lead.chat_transcript)
                ? lead.chat_transcript
                : [];

        const itemTotal = Number(existingEnrollment.total_amount || 0);
        const alreadySent = Boolean(existingEnrollment.welcome_email_sent_at);

        const targetEmail = (lead.email && !lead.email.includes('cliente.elenalacosturera.cl'))
            ? lead.email
            : (options.customerEmail && !options.customerEmail.includes('cliente.elenalacosturera.cl') ? options.customerEmail : '');

        let welcomeSentAt = existingEnrollment.welcome_email_sent_at || null;

        if (options.isCompleted && !alreadySent && targetEmail) {
            try {
                const { sendCourseWelcomeEmail } = await import('@/lib/email');
                const mailRes = await sendCourseWelcomeEmail({
                    to: targetEmail,
                    name: lead.full_name || options.customerName || 'Alumna',
                    courseName: lead.course_name || 'Curso Elena La Costurera',
                    amount: itemTotal > 0 ? itemTotal : options.paidAmount,
                    buyOrder: baseOrderId,
                });
                if (mailRes?.success) {
                    welcomeSentAt = nowIso;
                    sentCount += 1;
                }
            } catch (mailErr) {
                console.error(`Error enviando sendCourseWelcomeEmail diferido para ${baseOrderId}:`, mailErr);
            }
        }

        const updatedEnrollment = {
            ...existingEnrollment,
            paid_amount: options.isCompleted
                ? (itemTotal > 0 ? itemTotal : options.paidAmount)
                : Math.min(itemTotal > 0 ? itemTotal : options.paidAmount, options.paidAmount),
            payment_method: options.paymentMethod || existingEnrollment.payment_method || 'POS Presencial',
            ...(welcomeSentAt ? { welcome_email_sent_at: welcomeSentAt } : {}),
        };

        await supabase
            .from('course_leads')
            .update({
                ...(options.isCompleted ? { status: 'pagado' } : {}),
                ...(targetEmail && !lead.email ? { email: targetEmail } : {}),
                chat_transcript: {
                    ...existingTranscript,
                    enrollment: updatedEnrollment,
                    history: existingHistory,
                },
                updated_at: nowIso,
            })
            .eq('id', lead.id);
    }

    try {
        revalidatePath('/admin/cursos');
    } catch {
        // Ignorar si se ejecuta desde un webhook sin contexto de ruta
    }

    return { hasCourseLeads: true, sentCount, courseLeads: matchedLeads };
}

export async function resendCourseWelcomeEmailAction(payload: {
    customerEmail: string;
    customerName: string;
    orderId: string | number;
    items: { name: string; price: number }[];
}) {
    try {
        const { customerEmail, customerName, orderId, items } = payload;
        if (!customerEmail) return { success: false, error: 'Cliente sin correo registrado.' };

        const { sendCourseWelcomeEmail } = await import('@/lib/email');
        const buyOrder = String(orderId).startsWith('order_') ? String(orderId) : `order_${orderId}`;
        const courseItems = items.length > 0 ? items : [{ name: 'Curso Elena La Costurera', price: 0 }];

        for (const item of courseItems) {
            const res = await sendCourseWelcomeEmail({
                to: customerEmail,
                name: customerName || 'Alumna',
                courseName: item.name,
                amount: Number(item.price || 0),
                buyOrder,
            });
            if (!res?.success) {
                return { success: false, error: String(res?.error || 'No se pudo enviar el correo de bienvenida.') };
            }
        }
        return { success: true };
    } catch (err: unknown) {
        console.error('Error en resendCourseWelcomeEmailAction:', err);
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function sendOrderConfirmationEmailByOrderIdAction(posOrderId: string) {
    const { createClient: createSupabaseClient } = await import('@supabase/supabase-js');
    const supabase = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
    try {
        // 1. Obtener la venta
        const { data: sale, error: saleErr } = await supabase
            .from('sales_ledger')
            .select('*')
            .eq('internal_id', posOrderId)
            .single();

        if (saleErr || !sale) {
            console.error('Error al buscar la venta para enviar correo:', saleErr);
            return { success: false, error: 'Venta no encontrada en el sistema' };
        }

        // 2. Obtener datos del cliente
        let customerEmail = '';
        let customerName = 'Clienta';
        if (sale.customer_id) {
            const { data: customer } = await supabase
                .from('customers')
                .select('full_name, email')
                .eq('id', sale.customer_id)
                .single();
            if (customer) {
                customerEmail = customer.email || '';
                customerName = customer.full_name || 'Clienta';
            }
        }

        // 3. Obtener prendas asociadas a la orden (usando ID base si es saldo)
        const baseOrderId = posOrderId.split('_balance_')[0];
        const { data: prodOrders } = await supabase
            .from('production_orders')
            .select('*')
            .eq('pos_order_id', baseOrderId);

        const ordersList = prodOrders || [];

        // 3.5 Resumen financiero canónico (necesario tanto para cursos como para prendas)
        const { getOrderFinancialSummary } = await import('@/lib/orders/order-financial-service');
        const finSummary = await getOrderFinancialSummary(baseOrderId, supabase);
        const totalCanonical = finSummary?.totalAmount ?? sale.total_amount;
        const paidCanonical = finSummary?.totalPaid ?? sale.paid_amount;
        const isCompleted = finSummary?.isFullyPaid ?? (sale.status === 'completed' || sale.status === 'paid' || Number(paidCanonical || 0) >= Number(totalCanonical || 0));

        // 3.6 Interceptar órdenes de Cursos del POS (Point, Webpay POS, Pago de Saldo)
        const courseSync = await syncAndSendPOSCourseWelcomeEmails(baseOrderId, supabase, {
            isCompleted,
            paidAmount: Number(paidCanonical || 0),
            paymentMethod: sale.payment_method,
            customerEmail,
            customerName,
        });

        // Si es una venta SOLO de cursos y ya se completó el pago, no enviar correo de prendas
        if (courseSync.hasCourseLeads && ordersList.length === 0 && isCompleted) {
            return { success: true };
        }

        if (!customerEmail) {
            console.log(`La orden ${posOrderId} no tiene un correo de cliente asociado. Omitiendo envío.`);
            return { success: true, message: 'Cliente sin correo registrado' };
        }

        const itemCount = ordersList.length || 1;
        const averagePrice = Math.round(sale.total_amount / itemCount);

        let mappedItems = ordersList.map((item, idx) => {
            const price = (item.price && Number(item.price) > 0)
                ? Number(item.price)
                : (idx === itemCount - 1 ? (sale.total_amount - averagePrice * (itemCount - 1)) : averagePrice);
            return {
                name: item.description || 'Prenda de Vestir',
                price: price,
                category: item.order_type === 'bespoke' ? 'Alta Costura' : 'Prenda',
                notes: item.notes || ''
            };
        });

        // Si es un abono parcial de un curso sin prendas, mostrar el curso en el comprobante de abono
        if (mappedItems.length === 0 && courseSync.hasCourseLeads) {
            mappedItems = courseSync.courseLeads.map((lead: any) => ({
                name: lead.course_name || 'Curso Elena La Costurera',
                price: Number(lead?.chat_transcript?.enrollment?.total_amount || totalCanonical || 0),
                category: 'Cursos',
                notes: lead?.chat_transcript?.enrollment?.teacher_notes || ''
            }));
        }

        // 4. Extraer desgloses mixtos si los hay
        let splitCash: number | undefined = undefined;
        let splitCard: number | undefined = undefined;
        if (sale.payment_method && sale.payment_method.toLowerCase().includes('mixto')) {
            const cashMatch = sale.payment_method.match(/efectivo:\s*\$?(\d+)/i);
            const cardMatch = sale.payment_method.match(/m(?:á|a)quina:\s*\$?(\d+)/i);
            if (cashMatch) splitCash = Number(cashMatch[1]);
            if (cardMatch) splitCard = Number(cardMatch[1]);
        }

        const firstOrder = ordersList[0];
        const deliveryDateStr = firstOrder?.deadline || firstOrder?.final_delivery_date || '';

        // 5. Enviar el correo usando la plantilla existente con el resumen financiero canónico
        return await sendOrderConfirmationEmailAction({
            customerEmail,
            customerName,
            orderId: parseInt(baseOrderId.replace('order_', '')) || 0,
            items: mappedItems,
            total: totalCanonical,
            paidAmount: isCompleted ? totalCanonical : paidCanonical,
            paymentMethod: sale.payment_method || '',
            date: sale.created_at,
            deliveryDate: deliveryDateStr,
            splitCashAmount: splitCash,
            splitCardAmount: splitCard,
            subject: isCompleted
                ? `Comprobante de Pago Completo - Orden #${baseOrderId.replace('order_', '')} - ELENA La Costurera`
                : undefined
        });
    } catch (err: any) {
        console.error('Error en sendOrderConfirmationEmailByOrderIdAction:', err);
        return { success: false, error: err.message };
    }
}

export async function sendWhatsAppPaymentConfirmationAction(posOrderId: string, amount: number, paymentMethod: string) {
    const supabase = await createClient();
    try {
        const searchId = posOrderId.startsWith('order_') || posOrderId.startsWith('WO-') || posOrderId.startsWith('ERP-') ? posOrderId : `order_${posOrderId}`;
        // 1. Obtener los detalles de la venta
        const { data: sale } = await supabase
            .from('sales_ledger')
            .select('*')
            .eq('internal_id', searchId)
            .single();

        if (!sale) return { success: false, error: 'Venta no encontrada en registros' };

        // 2. Obtener prendas para la descripción
        const { data: prodOrders } = await supabase
            .from('production_orders')
            .select('description, customer_id')
            .eq('pos_order_id', searchId)
            .limit(1);

        const prenda = prodOrders?.[0]?.description || 'Servicio';
        const customerId = sale.customer_id || prodOrders?.[0]?.customer_id;

        // 3. Obtener detalles del cliente
        let clienteName = 'Clienta';
        let clientePhone = '';
        if (customerId) {
            const { data: customer } = await supabase
                .from('customers')
                .select('full_name, phone')
                .eq('id', customerId)
                .single();
            if (customer) {
                clienteName = customer.full_name || 'Clienta';
                clientePhone = customer.phone || '';
            }
        }

        const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
        const WHATSAPP_API_TOKEN = process.env.WHATSAPP_API_TOKEN;

        if (WHATSAPP_PHONE_NUMBER_ID && WHATSAPP_API_TOKEN) {
            const sendWsp = async (to: string, templateName: string, params: string[], languageCode: string = 'es_CL') => {
                try {
                    const r = await fetch(`https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${WHATSAPP_API_TOKEN}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            messaging_product: 'whatsapp',
                            to,
                            type: 'template',
                            template: {
                                name: templateName,
                                language: { code: languageCode },
                                components: [{
                                    type: 'body',
                                    parameters: params.map(p => ({ type: 'text', text: p }))
                                }]
                            }
                        })
                    });
                    const d = await r.json();
                    console.log(`WhatsApp ${templateName} → ${to}:`, d);
                } catch (e) {
                    console.error(`Error WhatsApp ${templateName}:`, e);
                }
            };

            const monto = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(amount);

            // Alerta a los dueños usando el servicio transversal
            const { notifyOwnersPaymentReceived } = await import('@/lib/notifications');
            await notifyOwnersPaymentReceived({
                customerName: clienteName,
                itemDescription: prenda,
                formattedAmount: monto,
                orderRef: posOrderId,
                paymentMethod,
                sourceLabel: 'Pago Recibido (Caja/POS)'
            });

            // Confirmación al cliente (Envolver en interruptor de seguridad)
            if (ENABLE_CLIENT_PAYMENT_WHATSAPP) {
                const cleanPhone = clientePhone.replace(/[^0-9]/g, '');
                if (cleanPhone && cleanPhone.length >= 9) {
                    const fullPhone = cleanPhone.startsWith('56') ? cleanPhone : `56${cleanPhone}`;
                    await sendWsp(fullPhone, 'confirmacion_pago_cliente', [
                        clienteName,
                        prenda,
                        monto,
                        posOrderId,
                        paymentMethod
                    ], 'es_CL');

                    // Registrar en el Chat en Vivo (CRM)
                    try {
                        let { data: chatData } = await supabase
                            .from('crm_whatsapp_chats')
                            .select('id, customer_id')
                            .eq('phone_number', fullPhone)
                            .single();

                        if (!chatData) {
                            const { data: newChat } = await supabase
                                .from('crm_whatsapp_chats')
                                .insert([{ 
                                    phone_number: fullPhone, 
                                    session_status: 'bot',
                                    customer_id: customerId || null
                                }])
                                .select('id, customer_id')
                                .single();
                            chatData = newChat;
                        } else if (!chatData.customer_id && customerId) {
                            await supabase
                                .from('crm_whatsapp_chats')
                                .update({ customer_id: customerId })
                                .eq('id', chatData.id);
                        }

                        if (chatData) {
                            const readableMsg = `✅ *Confirmación de Pago Enviada*\n\nEstimada ${clienteName}, confirmamos el pago de tu prenda *${prenda}* por un valor de *${monto}* (ID Orden: ${posOrderId}) a través de *${paymentMethod}*. ¡Tu proyecto ya está en proceso!`;
                            await supabase.from('crm_whatsapp_messages').insert([{
                                chat_id: chatData.id,
                                sender_type: 'bot',
                                message_type: 'text',
                                content: readableMsg
                            }]);
                        }
                    } catch (dbErr) {
                        console.error('Error logging confirmacion_pago to LiveChat:', dbErr);
                    }
                }
            } else {
                console.log('Notificación de WhatsApp al cliente omitida (ENABLE_CLIENT_PAYMENT_WHATSAPP = false)');
            }
        }
        return { success: true };
    } catch (error: any) {
        console.error('Error in sendWhatsAppPaymentConfirmationAction:', error);
        return { success: false, error: error.message };
    }
}

export async function createPOSOrdersAction(payload: {
    customerId: string;
    posOrderId?: string;
    paymentMethod?: string;
    paymentStatus?: string;
    status?: string;
    items: {
        name: string;
        price: number;
        category: string;
        notes?: string;
        isCustom?: boolean;
        hours?: number;
        assignedOperatorId?: string;
        productionStartDate?: string | null;
        productionEndDate?: string | null;
        bomItems?: { itemId: string; estimatedQty: number; notes: string }[];
    }[];
    deadline?: string | null;
    productionStartDate?: string | null;
    productionEndDate?: string | null;
    finalDeliveryDate?: string | null;
    paidAmount?: number;
    splitCashAmount?: number;
    splitCardAmount?: number;
    exclusividad?: {
        tipo: 'graduacion' | 'novias';
        identificador: string;
        diseno: string;
    };
    discountAmount?: number;
    bridalConfig?: {
        enabled: boolean;
        projectType: 'novia' | 'madrina' | 'graduacion';
        eventDate: string;
        eventVenue?: string;
    };
}) {
    const { customerId, posOrderId, paymentMethod, paymentStatus, status, items, deadline, productionStartDate, productionEndDate, finalDeliveryDate, paidAmount = 0, splitCashAmount, splitCardAmount, exclusividad, discountAmount = 0, bridalConfig } = payload;
    const supabase = await createClient();

    let finalPaymentMethod = paymentMethod;
    if (splitCashAmount !== undefined && splitCardAmount !== undefined) {
        const cashNum = Math.round(Number(splitCashAmount));
        const cardNum = Math.round(Number(splitCardAmount));
        if (cashNum > 0 && cardNum > 0) {
            finalPaymentMethod = `Mixto (Máquina: $${cardNum}, Efectivo: $${cashNum})`;
        }
    }

    const rawTotal = items.reduce((sum, item) => sum + item.price, 0);
    const totalAmount = discountAmount > 0 ? Math.max(0, rawTotal - discountAmount) : rawTotal;
    const subtotal = Math.round(totalAmount / 1.19);
    const taxAmount = totalAmount - subtotal;
    const internalId = posOrderId || `ERP-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
    const finalCustomerId = customerId === 'unassigned' ? null : customerId;

    let derivedStatus = 'pending';
    if (paymentStatus === 'pending_terminal') {
        derivedStatus = 'pending';
    } else if (paidAmount >= totalAmount) {
        derivedStatus = 'paid';
    } else if (paidAmount > 0) {
        derivedStatus = 'partial';
    } else if (paymentStatus === 'paid' || paymentStatus === 'completed') {
        derivedStatus = 'paid';
    }

    // 1. Verificar si la orden ya existe (para evitar duplicaciones al cambiar método de pago)
    const { data: existingSale } = await supabase
        .from('sales_ledger')
        .select('id')
        .eq('internal_id', internalId)
        .maybeSingle();

    if (existingSale) {
        const { error: updateError } = await supabase
            .from('sales_ledger')
            .update({
                paid_amount: paidAmount,
                status: derivedStatus === 'paid' ? 'completed' : (derivedStatus === 'partial' ? 'partial' : 'pending'),
                payment_method: finalPaymentMethod || null,
            })
            .eq('id', existingSale.id);

        if (updateError) {
            console.error('Error updating existing sales ledger entry:', updateError);
            return { success: false, error: updateError.message };
        }

        await supabase
            .from('production_orders')
            .update({
                payment_status: derivedStatus === 'paid' ? 'paid' : (derivedStatus === 'partial' ? 'partial' : 'pending'),
                payment_method: finalPaymentMethod || null,
                paid_amount: paidAmount
            })
            .eq('pos_order_id', internalId);

        // Si cambió de método (ej. canceló Point y pagó en Efectivo) y la orden tiene cursos, sincronizar y enviar bienvenida
        if (items.some(i => i.category === 'Cursos')) {
            try {
                let custInfo: { full_name?: string; email?: string } = {};
                if (finalCustomerId) {
                    const { data: cRow } = await supabase
                        .from('customers')
                        .select('full_name, email')
                        .eq('id', finalCustomerId)
                        .maybeSingle();
                    if (cRow) custInfo = cRow;
                }
                await syncAndSendPOSCourseWelcomeEmails(internalId, getAdminClient(), {
                    isCompleted: derivedStatus === 'paid',
                    paidAmount,
                    paymentMethod: finalPaymentMethod,
                    customerEmail: custInfo.email,
                    customerName: custInfo.full_name,
                });
            } catch (courseRetryErr) {
                console.error('Error sincronizando curso en orden existente:', courseRetryErr);
            }
        }

        revalidatePath('/admin/pos');
        revalidatePath('/admin/sales');
        revalidatePath('/admin/production-board');

        return { success: true, orderId: internalId.replace(/^order_/, ''), saleId: existingSale.id };
    }

    // 1. Insert Sales Ledger record (nueva venta)
    const { data: saleData, error: saleError } = await supabase
        .from('sales_ledger')
        .insert([{
            internal_id: internalId,
            customer_id: finalCustomerId,
            net_amount: subtotal,
            tax_amount: taxAmount,
            total_amount: totalAmount,
            paid_amount: paidAmount,
            status: derivedStatus === 'paid' ? 'completed' : (derivedStatus === 'partial' ? 'partial' : 'pending'),
            payment_method: finalPaymentMethod || null,
            external_transaction_id: null
        }])
        .select('id')
        .single();

    if (saleError) {
        console.error('Error creating sales ledger entry:', saleError);
        return { success: false, error: saleError.message };
    }

    const saleId = saleData.id;

    const productionItems = items.filter(i => i.category !== 'Cursos');
    const courseItems = items.filter(i => i.category === 'Cursos');
    let workOrderId: any = null;

    if (productionItems.length > 0) {
        // 1.5 Insert Master Work Order (DUAL WRITE — solo prendas/arreglos/confección)
        const { data: woData, error: woError } = await supabase
            .from('work_orders')
            .insert([{
                sale_id: saleId,
                customer_id: finalCustomerId,
                order_type: productionItems.some(i => i.isCustom) ? 'bespoke' : 'b2b_batch',
                order_category: 'confeccion',
                status: derivedStatus === 'paid' ? 'en_produccion' : 'contrato',
                priority: 'normal',
                total_amount: totalAmount,
                deadline: finalDeliveryDate || deadline || null,
                source: 'pos'
            }])
            .select('id')
            .single();

        if (woError) {
            console.error('Error creating work_order:', woError);
        }
        workOrderId = woData?.id;

        // 2. Insert Production Orders linked to Sales Ledger (excluyendo Cursos)
        const insertPromises = productionItems.map(async item => {
            const orderType = item.isCustom ? 'bespoke' : 'b2b_batch';
            const payload: any = {
                sale_id: saleId,
                customer_id: finalCustomerId,
                description: item.name,
                order_type: orderType,
                status: status || 'draft',
                notes: item.notes || '',
                deadline: finalDeliveryDate || deadline || null,
                estimated_hours: item.hours || 0,
                production_start_date: item.productionStartDate || productionStartDate || null,
                production_end_date: item.productionEndDate || productionEndDate || null,
                final_delivery_date: finalDeliveryDate || null,
                assigned_operator_id: item.assignedOperatorId && item.assignedOperatorId !== 'unassigned' ? item.assignedOperatorId : null,
                pos_order_id: posOrderId || null,
                payment_method: finalPaymentMethod || null,
                payment_status: derivedStatus,
                paid_amount: paidAmount,
                price: item.price
            };

            let { data: pOrder, error: pError } = await supabase
                .from('production_orders')
                .insert([payload])
                .select('id')
                .single();

            if (pError && (pError.message?.includes('price') || pError.details?.includes('price') || pError.code === 'PGRST204')) {
                delete payload.price;
                const retry = await supabase
                    .from('production_orders')
                    .insert([payload])
                    .select('id')
                    .single();
                pOrder = retry.data;
                pError = retry.error;
            }

            if (pError) return { error: pError };

            // If there are BOM items, insert them into erp_order_bom
            if (item.bomItems && item.bomItems.length > 0 && pOrder) {
                const bomInserts = item.bomItems.map((b: any) => ({
                    order_id: pOrder.id,
                    item_id: b.itemId,
                    estimated_qty: b.estimatedQty,
                    notes: b.notes || ''
                }));
                const { error: bomError } = await supabase.from('erp_order_bom').insert(bomInserts);
                if (bomError) console.error('Error inserting BOM:', bomError);
            }

            // DUAL-WRITE to work_order_items
            if (workOrderId) {
                const woiPayload: any = {
                    work_order_id: workOrderId,
                    description: item.name,
                    status: 'pendiente',
                    assigned_operator_id: item.assignedOperatorId && item.assignedOperatorId !== 'unassigned' ? item.assignedOperatorId : null,
                    estimated_hours: item.hours || 0,
                    production_start: productionStartDate || null,
                    production_end: productionEndDate || null,
                    price: item.price
                };
                const { error: woiError } = await supabase.from('work_order_items').insert([woiPayload]);
                if (woiError && (woiError.message?.includes('price') || woiError.details?.includes('price') || woiError.code === 'PGRST204')) {
                    delete woiPayload.price;
                    await supabase.from('work_order_items').insert([woiPayload]);
                }
            }

            return { success: true, data: pOrder };
        });

        const results = await Promise.all(insertPromises);
        const errors = results.filter(r => r.error);

        if (errors.length > 0) {
            console.error('Errors inserting POS production orders:', errors.map(e => e.error?.message));
            return { success: false, error: errors[0].error?.message };
        }

        // 2.5 Auto-planificar todas las prendas ingresadas en el Planificador Semanal (mínimo 1h)
        try {
            let customerFullName = 'Cliente';
            if (finalCustomerId) {
                const { data: custRow } = await supabase
                    .from('customers')
                    .select('full_name')
                    .eq('id', finalCustomerId)
                    .maybeSingle();
                if (custRow?.full_name) customerFullName = custRow.full_name;
            }

            const scheduleItems = results
                .map((r, idx) => {
                    const pOrderId = r.data?.id;
                    const item = productionItems[idx];
                    if (!pOrderId || !item) return null;
                    return {
                        orderId: pOrderId,
                        description: item.name,
                        customerName: customerFullName,
                        operatorId: item.assignedOperatorId || null,
                        hours: Math.max(1, Number(item.hours || 0)),
                        startDate: item.productionStartDate || productionStartDate || null,
                    };
                })
                .filter((x): x is NonNullable<typeof x> => x !== null);

            if (scheduleItems.length > 0) {
                const { autoScheduleProductionOrders } = await import('@/lib/planner/auto-scheduler');
                await autoScheduleProductionOrders(scheduleItems, supabase);
                revalidatePath('/admin/planificador');
                revalidatePath('/admin/production');
            }
        } catch (schedErr) {
            console.error('Error auto-scheduling POS orders into planner:', schedErr);
        }
    }

    // 2.8 Sincronizar inscripciones de Cursos con course_leads (/admin/cursos) y enviar bienvenida
    if (courseItems.length > 0) {
        try {
            let custInfo: { full_name?: string; email?: string; phone?: string } = {};
            if (finalCustomerId) {
                const { data: cRow } = await supabase
                    .from('customers')
                    .select('full_name, email, phone')
                    .eq('id', finalCustomerId)
                    .maybeSingle();
                if (cRow) custInfo = cRow;
            }

            const leadStatus = derivedStatus === 'paid' ? 'pagado' : 'interested';
            for (const cItem of courseItems) {
                const inferredCourseId = /asesor[ií]a/i.test(cItem.name) ? 'asesoria' : 'iniciacion';
                const cleanEmail = custInfo.email && !custInfo.email.includes('cliente.elenalacosturera.cl') ? custInfo.email : '';
                const phoneSuffix = (custInfo.phone || '').replace(/\D/g, '').slice(-9);

                let existingLeadId: string | null = null;
                if (phoneSuffix.length >= 8) {
                    const { data: foundLeads } = await supabase
                        .from('course_leads')
                        .select('id')
                        .ilike('phone', `%${phoneSuffix}`)
                        .order('created_at', { ascending: false })
                        .limit(1);
                    if (foundLeads && foundLeads.length > 0) existingLeadId = foundLeads[0].id;
                } else if (cleanEmail) {
                    const { data: foundLeads } = await supabase
                        .from('course_leads')
                        .select('id')
                        .ilike('email', cleanEmail)
                        .order('created_at', { ascending: false })
                        .limit(1);
                    if (foundLeads && foundLeads.length > 0) existingLeadId = foundLeads[0].id;
                }

                const noteLine = `[POS ${internalId} · ${finalPaymentMethod || 'Presencial'}] ${cItem.notes || ''}`.trim();
                const isDuoCourse = /d[uú]o|pack\s*2|2\s*estudiant/i.test(cItem.name) || cItem.price >= 100000;
                const blockMatch = (cItem.notes || '').match(/(10:00|12:00|14:00|16:00|18:00)[\s–-]+(12:00|14:00|16:00|18:00|20:00)/);
                const nowDate = new Date();
                const expiresDate = new Date(nowDate.getTime() + 180 * 24 * 60 * 60 * 1000);
                const sessionCount = inferredCourseId === 'asesoria' ? 1 : 3;
                const willSendWelcomeNow = derivedStatus === 'paid' && Boolean(cleanEmail);
                const enrollmentPayload = {
                    enrollment: {
                        modalidad: isDuoCourse ? 2 : 1,
                        companion_name: '',
                        total_amount: cItem.price,
                        paid_amount: derivedStatus === 'paid' ? cItem.price : Math.min(cItem.price, paidAmount),
                        payment_method: finalPaymentMethod || 'POS Presencial',
                        payment_ref: internalId,
                        enrolled_at: nowDate.toISOString(),
                        expires_at: expiresDate.toISOString(),
                        preferred_block: blockMatch ? `${blockMatch[1]}–${blockMatch[2]}` : '',
                        brings_own_machine: false,
                        teacher_notes: cItem.notes || '',
                        ...(willSendWelcomeNow ? { welcome_email_sent_at: nowDate.toISOString() } : {}),
                        sessions: Array.from({ length: sessionCount }, (_, idx) => ({
                            number: idx + 1,
                            date: '',
                            block: '',
                            status: 'pending',
                            notes: '',
                        })),
                    },
                    history: [],
                };

                if (existingLeadId) {
                    await supabase
                        .from('course_leads')
                        .update({
                            full_name: custInfo.full_name || 'Alumna POS',
                            email: cleanEmail || undefined,
                            course_id: inferredCourseId,
                            course_name: cItem.name,
                            status: leadStatus,
                            message: noteLine,
                            chat_transcript: enrollmentPayload,
                            updated_at: new Date().toISOString(),
                        })
                        .eq('id', existingLeadId);
                } else {
                    await supabase.from('course_leads').insert([{
                        full_name: custInfo.full_name || 'Alumna POS',
                        email: cleanEmail,
                        phone: custInfo.phone || '',
                        course_id: inferredCourseId,
                        course_name: cItem.name,
                        current_level: 'none',
                        status: leadStatus,
                        source: 'pos_presencial',
                        message: noteLine,
                        chat_transcript: enrollmentPayload,
                    }]);
                }

                if (derivedStatus === 'paid' && cleanEmail) {
                    import('@/lib/email')
                        .then(({ sendCourseWelcomeEmail }) =>
                            sendCourseWelcomeEmail({
                                to: cleanEmail,
                                name: custInfo.full_name || 'Alumna',
                                courseName: cItem.name,
                                amount: cItem.price,
                                buyOrder: internalId,
                            })
                        )
                        .catch((mailErr) => console.error('Error sending course welcome email from POS:', mailErr));
                }
            }
            revalidatePath('/admin/cursos');
        } catch (courseErr) {
            console.error('Error syncing POS course sale to course_leads:', courseErr);
        }
    }

    // 3. Insert Cash Movement if paidAmount > 0 and payment method is manual (cash, card, transfer)
    if (paidAmount > 0 && finalPaymentMethod && finalPaymentMethod !== 'webpay') {
        const { register: activeRegister } = await getCurrentCashRegisterAction();
        if (activeRegister) {
            const inserts = [];
            if (splitCashAmount && splitCardAmount) {
                inserts.push({
                    register_id: activeRegister.id,
                    type: 'in',
                    amount: splitCashAmount,
                    reason: `Abono orden ${internalId} (Efectivo/Transf.)`,
                    created_by: 'POS'
                });
            } else {
                inserts.push({
                    register_id: activeRegister.id,
                    type: 'in',
                    amount: paidAmount,
                    reason: `Abono orden ${internalId} (${finalPaymentMethod})`,
                    created_by: 'POS'
                });
            }
            await supabase.from('cash_movements').insert(inserts);
        }
    }

    // 3. Si hay finalDeliveryDate y prendas de taller, sincronizar con la Agenda como "Retiro de Prenda"
    if (finalDeliveryDate && finalCustomerId && productionItems.length > 0) {
        try {
            // Obtener datos del cliente para la agenda
            const { data: customerData } = await supabase
                .from('customers')
                .select('full_name, phone, email')
                .eq('id', finalCustomerId)
                .single();

            if (customerData) {
                const nombre = customerData.full_name.split(' ')[0] || 'Cliente';
                const apellido = customerData.full_name.split(' ').slice(1).join(' ') || '';
                
                await supabase.from('agendamientos').insert([{
                    nombre,
                    apellido,
                    celular: customerData.phone || '',
                    correo: customerData.email || '',
                    fecha_hora: finalDeliveryDate,
                    origen: 'pos',
                    tipo_evento: 'retiro_encargo',
                    estado: 'confirmado',
                    notas: `Retiro de Orden ${internalId}`
                }]);
            }
        } catch (syncError) {
            console.error('Error sincronizando retiro con la agenda:', syncError);
        }
    }

    // Sync to accounting ERP (atómico de la orden actual, ultrarrápido y no bloqueante)
    if (paidAmount > 0) {
        import('../accounting/actions')
            .then(({ recordSaleInAccounting }) => recordSaleInAccounting(internalId, paidAmount, false))
            .catch(accErr => console.error('Error syncing sale to accounting in createPOSOrdersAction:', accErr));
    }

    // Register exclusivity lock if payload was provided
    if (exclusividad && exclusividad.identificador && exclusividad.diseno) {
        try {
            await registerDesignExclusivityAction({
                tipo: exclusividad.tipo,
                identificador: exclusividad.identificador,
                diseno: exclusividad.diseno,
                customerId: finalCustomerId || undefined,
                posOrderId: internalId
            });
        } catch (exErr) {
            console.error('Error registering exclusivity in createPOSOrdersAction:', exErr);
        }
    }

    // 5. Crear Ficha y Portal de Alta Costura si fue solicitado en el POS
    let createdBridalProjectId: string | null = null;
    if (bridalConfig?.enabled && bridalConfig.eventDate && finalCustomerId) {
        try {
            const evDate = new Date(`${bridalConfig.eventDate}T12:00:00`);
            const halfTotal = Math.round(totalAmount / 2);
            const secondHalf = totalAmount - halfTotal;
            const customDesc = items.map(i => i.name).join(' + ');

            const { data: bridalProj, error: bErr } = await supabase
                .from('bridal_projects')
                .insert([{
                    customer_id: finalCustomerId,
                    project_type: bridalConfig.projectType || 'novia',
                    service_type: 'bespoke',
                    event_date: evDate.toISOString(),
                    event_venue: bridalConfig.eventVenue || 'Santiago',
                    status: derivedStatus === 'paid' || derivedStatus === 'partial' ? 'en_proceso' : 'esperando_pago',
                    total_amount: totalAmount,
                    payment_1_amount: halfTotal,
                    payment_1_status: paidAmount > 0 ? 'paid' : 'pending',
                    payment_1_date: paidAmount > 0 ? new Date().toISOString() : null,
                    payment_2_amount: secondHalf,
                    payment_2_status: derivedStatus === 'paid' ? 'paid' : 'pending',
                    payment_2_date: derivedStatus === 'paid' ? new Date().toISOString() : null,
                    payment_3_amount: 0,
                    payment_3_status: 'pending',
                    description: customDesc,
                }])
                .select('id')
                .single();

            if (!bErr && bridalProj) {
                createdBridalProjectId = bridalProj.id;
                if (workOrderId) {
                    await supabase
                        .from('work_orders')
                        .update({ legacy_bridal_project_id: bridalProj.id })
                        .eq('id', workOrderId);
                }

                const milestoneTemplates = bridalConfig.projectType === 'novia'
                    ? [
                        { type: 'toma_medidas', title: 'Prueba 1 — Toma de Medidas y Diseño', weeks: 12 },
                        { type: 'prueba_estructura', title: 'Prueba 2 — Estructura y Calce Base', weeks: 8 },
                        { type: 'prueba_ajustes', title: 'Prueba 3 — Ajustes y Detalles', weeks: 5 },
                        { type: 'prueba_final', title: 'Prueba 4 — Prueba Final (Milimétrica)', weeks: 3 },
                        { type: 'entrega', title: 'Entrega Final', weeks: 1 },
                    ]
                    : [
                        { type: 'toma_medidas', title: 'Prueba 1 — Toma de Medidas y Diseño', weeks: 8 },
                        { type: 'prueba_estructura', title: 'Prueba 2 — Estructura y Calce Base', weeks: 4 },
                        { type: 'entrega', title: 'Entrega Final', weeks: 1 },
                    ];

                const milestonesPayload = milestoneTemplates.map(m => {
                    const mDate = new Date(evDate.getTime() - m.weeks * 7 * 24 * 60 * 60 * 1000);
                    return {
                        project_id: bridalProj.id,
                        milestone_type: m.type,
                        title: m.title,
                        scheduled_date: mDate.toISOString(),
                        status: 'pending',
                    };
                });
                await supabase.from('bridal_milestones').insert(milestonesPayload);
                revalidatePath('/admin/novias');
            }
        } catch (bridalErr) {
            console.error('Error creating bridal project from POS:', bridalErr);
        }
    }

    return { success: true, bridalProjectId: createdBridalProjectId };
}

export async function checkOrderStatusAction(posOrderId: string) {
    const supabase = await createClient();
    const cleanId = posOrderId.replace(/^order_/, '');

    // 0. Verificar cuotas de Alta Costura (bridal_project_<uuid>_cuota_<idx>)
    const bridalMatch = cleanId.match(/^bridal_project_([0-9a-f-]+)_cuota_(\d+)$/i);
    if (bridalMatch) {
        const projectId = bridalMatch[1];
        const cuotaIdx = parseInt(bridalMatch[2], 10);
        const { data: bridalProj } = await supabase
            .from('bridal_projects')
            .select('payment_1_status, payment_1_amount, payment_2_status, payment_2_amount, payment_3_status, payment_3_amount')
            .eq('id', projectId)
            .maybeSingle();

        if (bridalProj) {
            const pKey = cuotaIdx === 0 ? 'payment_1' : cuotaIdx === 1 ? 'payment_2' : 'payment_3';
            const pStatus = (bridalProj as any)[`${pKey}_status`];
            const pAmount = Number((bridalProj as any)[`${pKey}_amount`] || 0);
            if (pStatus === 'paid') {
                return { success: true, status: 'paid', paidAmount: pAmount };
            }
        }
        return { success: true, status: 'pending', paidAmount: 0 };
    }
    
    // 1. Verificar production_orders
    const { data: prodOrders } = await supabase
        .from('production_orders')
        .select('payment_status, paid_amount')
        .or(`pos_order_id.eq.${posOrderId},pos_order_id.eq.${cleanId}`)
        .limit(1);
        
    const prodData = prodOrders?.[0];
        
    if (prodData?.payment_status === 'paid' || prodData?.payment_status === 'completed') {
        return { success: true, status: 'paid', paidAmount: prodData.paid_amount || 0 };
    }
    if (prodData?.payment_status === 'rejected' || prodData?.payment_status === 'canceled' || prodData?.payment_status === 'cancelled') {
        return { success: true, status: prodData.payment_status, paidAmount: prodData.paid_amount || 0 };
    }
    
    // 2. Fallback: verificar sales_ledger
    const { data: ledgerSales } = await supabase
        .from('sales_ledger')
        .select('status, paid_amount')
        .or(`internal_id.eq.${posOrderId},internal_id.eq.${cleanId}`)
        .limit(1);
        
    const ledgerData = ledgerSales?.[0];
        
    if (ledgerData?.status === 'completed' || ledgerData?.status === 'paid') {
        await supabase
            .from('production_orders')
            .update({ payment_status: 'paid' })
            .or(`pos_order_id.eq.${posOrderId},pos_order_id.eq.${cleanId}`);
            
        return { success: true, status: 'paid', paidAmount: ledgerData.paid_amount || 0 };
    }
    if (ledgerData?.status === 'rejected' || ledgerData?.status === 'canceled' || ledgerData?.status === 'cancelled') {
        return { success: true, status: ledgerData.status, paidAmount: ledgerData.paid_amount || 0 };
    }
    
    return { 
        success: true, 
        status: prodData?.payment_status || ledgerData?.status || 'pending',
        paidAmount: Math.max(Number(prodData?.paid_amount || 0), Number(ledgerData?.paid_amount || 0))
    };
}

export async function getDailyWorkloadAction(dateStr: string) {
    const supabase = await createClient();
    
    // dateStr is like "2026-05-27T08:00" or an ISO string.
    const datePart = dateStr.split('T')[0];
    if (!datePart) {
        return { count: 0, totalHours: 0 };
    }
    
    // Fetch all active production orders
    const { data, error } = await supabase
        .from('production_orders')
        .select('estimated_hours, deadline, production_end_date')
        .neq('status', 'delivered');
        
    if (error) {
        console.error('Error fetching daily workload:', error);
        return { count: 0, totalHours: 0, error: error.message };
    }
    
    // Snapped to Chilean timezone calendar date matching
    const targetDate = new Date(datePart + 'T12:00:00');
    const targetDayStr = targetDate.toLocaleDateString('en-US'); // "M/D/YYYY" format
    
    const matchedOrders = (data || []).filter(order => {
        const dateToUse = order.production_end_date || order.deadline;
        if (!dateToUse) return false;
        
        // Parse dateToUse in Chilean timezone to ensure matching calendar day
        const localDate = new Date(new Date(dateToUse).toLocaleString("en-US", { timeZone: "America/Santiago" }));
        return localDate.toLocaleDateString('en-US') === targetDayStr;
    });
    
    const count = matchedOrders.length;
    const totalHours = matchedOrders.reduce((sum, order) => sum + Number(order.estimated_hours || 0), 0);
    
    return { count, totalHours };
}

export async function getAtelierConfigAction() {
    const supabase = await createClient();
    const { data, error } = await supabase
        .from('atelier_config')
        .select('*')
        .limit(1);
        
    if (error) {
        console.error('Error fetching atelier config:', error);
        return null;
    }
    
    let baseConfig = data && data.length > 0 ? data[0] : null;
    if (baseConfig) {
        const { data: costData } = await supabase.from('company_settings').select('value').eq('key', 'cost_structure').maybeSingle();
        if (costData && costData.value) {
            baseConfig = { ...baseConfig, ...costData.value };
        }
    }
    return baseConfig;
}


export async function getEstimatedDatesAction(newHours: number, assignedOperatorId?: string, scheduledStartDate?: string) {
    const supabase = await createClient();
    
    // 1. Fetch config with RLS disabled
    const { data: configData } = await supabase.from('atelier_config').select('*').limit(1);
        
    let laborCapacity = 7;
    let activeOperators = 3;
    let bufferDays = 2;
    let windowStart = '15:00:00';
    let windowEnd = '18:00:00';
    let allowedDays = [2, 4]; // Martes (2), Jueves (4)
    let workshopWorkingDays = [1, 2, 3, 4, 5, 6];
    let workshopHourStart = '09:00:00';
    let workshopHourEnd = '18:00:00';
    
    if (configData && configData.length > 0) {
        const c = configData[0];
        laborCapacity = Number(c.labor_capacity_per_operator_daily ?? 7);
        activeOperators = Number(c.total_active_operators ?? 3);
        bufferDays = Number(c.logistic_buffer_days ?? 2);
        windowStart = c.delivery_window_start ?? '15:00:00';
        windowEnd = c.delivery_window_end ?? '18:00:00';
        allowedDays = c.delivery_allowed_days ?? [2, 4];
        workshopWorkingDays = c.workshop_working_days ?? [1, 2, 3, 4, 5, 6];
        workshopHourStart = c.workshop_working_hour_start ?? '09:00:00';
        workshopHourEnd = c.workshop_working_hour_end ?? '18:00:00';
    }

    let usingOperator = false;
    let operatorName = '';
    if (assignedOperatorId && assignedOperatorId !== 'unassigned') {
        const { data: opData } = await supabase.from('atelier_operators').select('*').eq('id', assignedOperatorId).single();
        if (opData) {
            laborCapacity = Number(opData.daily_hours_capacity ?? 7);
            workshopWorkingDays = opData.working_days ?? [1, 2, 3, 4, 5, 6];
            activeOperators = 1; 
            operatorName = opData.name;
            usingOperator = true;
        }
    }
    
    const CD = laborCapacity * activeOperators; 
    
    // 2. Fetch active backlog orders
    let backlogQuery = supabase
        .from('production_orders')
        .select('id, estimated_hours')
        .in('status', ['draft', 'cutting', 'sewing', 'finishing']);

    if (usingOperator) {
        backlogQuery = backlogQuery.eq('assigned_operator_id', assignedOperatorId);
    }
        
    const { data: activeOrders } = await backlogQuery;
    
    // 3. Fetch planner tasks to find both scheduled hours and calendar gaps
    const activeOrderIds = activeOrders?.map(o => o.id) || [];
    
    // We need two things: 
    // a) Total scheduled hours for active orders (past and future) to find the unscheduled backlog.
    let unscheduledBacklogHours = 0;
    if (activeOrderIds.length > 0) {
        const { data: allOrderTasks } = await supabase
            .from('planner_tasks')
            .select('order_id, duration_hours')
            .in('order_id', activeOrderIds);
            
        const scheduledMap: Record<string, number> = {};
        if (allOrderTasks) {
            allOrderTasks.forEach(t => {
                if (t.order_id) {
                    scheduledMap[t.order_id] = (scheduledMap[t.order_id] || 0) + Number(t.duration_hours || 0);
                }
            });
        }
        
        activeOrders?.forEach(o => {
            const scheduled = scheduledMap[o.id] || 0;
            const remaining = Math.max(0, Number(o.estimated_hours || 0) - scheduled);
            unscheduledBacklogHours += remaining;
        });
    }

    // b) Future tasks to know which days/hours are occupied
    let futureTasksQuery = supabase
        .from('planner_tasks')
        .select('task_date, duration_hours')
        .gte('task_date', new Date().toISOString().split('T')[0]);

    if (usingOperator) {
        futureTasksQuery = futureTasksQuery.eq('operator_id', assignedOperatorId);
    }
    
    const { data: futureTasks } = await futureTasksQuery;
    
    const dailyOccupiedHours: Record<string, number> = {};
    if (futureTasks) {
        futureTasks.forEach(t => {
            const dateKey = t.task_date; 
            dailyOccupiedHours[dateKey] = (dailyOccupiedHours[dateKey] || 0) + Number(t.duration_hours || 0);
        });
    }

    // 4. Timezone helper
    let now = new Date();
    if (scheduledStartDate) {
        const parsed = new Date(scheduledStartDate);
        if (!isNaN(parsed.getTime())) {
            now = parsed;
        }
    }

    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Santiago",
        year: "numeric", month: "numeric", day: "numeric",
        hour: "numeric", minute: "numeric", second: "numeric",
        hour12: false
    });

    const getChileOffsetString = (date: Date) => {
        const parts = formatter.formatToParts(date);
        const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
        const chileUTC = Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day), Number(map.hour), Number(map.minute), Number(map.second));
        const diffMs = chileUTC - date.getTime();
        const diffHours = Math.round(diffMs / (1000 * 60 * 60));
        const sign = diffHours >= 0 ? "+" : "-";
        const absHours = String(Math.abs(diffHours)).padStart(2, "0");
        return `${sign}${absHours}:00`;
    };

    const chileOffset = getChileOffsetString(now);

    const formatChileLocalToISO = (chileDate: Date): string => {
        if (isNaN(chileDate.getTime())) return new Date().toISOString();
        const y = chileDate.getFullYear();
        const mo = String(chileDate.getMonth() + 1).padStart(2, '0');
        const d = String(chileDate.getDate()).padStart(2, '0');
        const h = String(chileDate.getHours()).padStart(2, '0');
        const mi = String(chileDate.getMinutes()).padStart(2, '0');
        return `${y}-${mo}-${d}T${h}:${mi}:00${chileOffset}`;
    };

    const partsNow = formatter.formatToParts(now);
    const mapNow = Object.fromEntries(partsNow.map(p => [p.type, p.value]));
    const nowInChile = new Date(Number(mapNow.year), Number(mapNow.month) - 1, Number(mapNow.day), Number(mapNow.hour), Number(mapNow.minute), Number(mapNow.second));

    function alignToWorkingHours(date: Date): Date {
        let res = new Date(date.getTime());
        const [startH, startM] = workshopHourStart.split(':').map(Number);
        const [endH, endM] = workshopHourEnd.split(':').map(Number);
        let safeguard = 0;
        while (safeguard < 30) {
            safeguard++;
            if (!workshopWorkingDays.includes(res.getDay())) {
                res.setDate(res.getDate() + 1);
                res.setHours(startH || 9, startM || 0, 0, 0);
                continue;
            }
            const currentH = res.getHours();
            const currentM = res.getMinutes();
            if (currentH < (startH || 9) || (currentH === (startH || 9) && currentM < (startM || 0))) {
                res.setHours(startH || 9, startM || 0, 0, 0);
                break;
            }
            if (currentH > (endH || 18) || (currentH === (endH || 18) && currentM > (endM || 0))) {
                res.setDate(res.getDate() + 1);
                res.setHours(startH || 9, startM || 0, 0, 0);
                continue;
            }
            break;
        }
        return res;
    }

    // 5. Calendar-aware scheduling function
    function addCalendarAwareWorkHours(start: Date, totalHoursToSchedule: number, dailyCapacity: number): Date {
        let result = new Date(start.getTime());
        result = alignToWorkingHours(result);
        
        let remaining = totalHoursToSchedule;
        if (remaining <= 0) return result;
        
        let safeguard = 0;
        const [startH, startM] = workshopHourStart.split(':').map(Number);
        const [endH, endM] = workshopHourEnd.split(':').map(Number);
        
        while (remaining > 0 && safeguard < 200) {
            safeguard++;
            result = alignToWorkingHours(result);
            
            // local string to check occupied hours
            const y = result.getFullYear();
            const mo = String(result.getMonth() + 1).padStart(2, '0');
            const d = String(result.getDate()).padStart(2, '0');
            const dateStr = `${y}-${mo}-${d}`;
            
            const occupiedToday = dailyOccupiedHours[dateStr] || 0;
            
            const currentWorkDayEnd = new Date(result.getTime());
            currentWorkDayEnd.setHours(endH || 18, endM || 0, 0, 0);
            
            const clockHoursLeftToday = (currentWorkDayEnd.getTime() - result.getTime()) / (1000 * 60 * 60);
            const capacityLeftToday = Math.max(0, dailyCapacity - occupiedToday);
            
            const availableHoursToday = Math.min(clockHoursLeftToday, capacityLeftToday);
            
            if (availableHoursToday <= 0) {
                result.setDate(result.getDate() + 1);
                result.setHours(startH || 9, startM || 0, 0, 0);
                continue;
            }
            
            if (remaining <= availableHoursToday) {
                result.setTime(result.getTime() + remaining * 60 * 60 * 1000);
                
                // Track that we consumed these hours so subsequent calls in the same run don't reuse them
                dailyOccupiedHours[dateStr] = occupiedToday + remaining;
                remaining = 0;
            } else {
                result.setDate(result.getDate() + 1);
                result.setHours(startH || 9, startM || 0, 0, 0);
                
                // We consumed all available capacity for today
                dailyOccupiedHours[dateStr] = occupiedToday + availableHoursToday;
                remaining -= availableHoursToday;
            }
        }
        
        return alignToWorkingHours(result);
    }
    
    function addBufferDays(date: Date, days: number): Date {
        let result = new Date(date.getTime());
        let remainingDays = days;
        while (remainingDays > 0) {
            result.setDate(result.getDate() + 1);
            if (workshopWorkingDays.includes(result.getDay())) {
                remainingDays--;
            }
        }
        return result;
    }
    
    // First, schedule the unscheduled backlog (the tasks that are pending but not on calendar)
    // This pushes the "real" free time out to the future.
    const productionStartDate = scheduledStartDate 
        ? new Date(scheduledStartDate) 
        : addCalendarAwareWorkHours(nowInChile, unscheduledBacklogHours, CD);
    
    // Then schedule the NEW hours
    const productionEndDate = addCalendarAwareWorkHours(productionStartDate, newHours, CD);
    
    let finalDeliveryDate = addBufferDays(productionEndDate, bufferDays);
    
    let safeguard = 0;
    while (!allowedDays.includes(finalDeliveryDate.getDay()) && safeguard < 30) {
        finalDeliveryDate.setDate(finalDeliveryDate.getDate() + 1);
        safeguard++;
    }
    
    const [startH, startM] = windowStart.split(':').map(Number);
    finalDeliveryDate.setHours(startH || 15, startM || 0, 0, 0);
    
    // Backlog hours metric to show in UI
    const totalBacklogHoursForUI = unscheduledBacklogHours;

    return {
        productionStartDate: formatChileLocalToISO(productionStartDate),
        productionEndDate: formatChileLocalToISO(productionEndDate),
        finalDeliveryDate: formatChileLocalToISO(finalDeliveryDate),
        backlogHours: totalBacklogHoursForUI,
        dailyCapacity: CD,
        operatorWorkloadPercentage: usingOperator ? Math.round((totalBacklogHoursForUI / laborCapacity) * 100) : null,
        operatorWorkloadDays: usingOperator ? (totalBacklogHoursForUI / laborCapacity).toFixed(1) : null,
        operatorName: usingOperator ? operatorName : null,
        config: {
            laborCapacity, activeOperators, bufferDays, windowStart, windowEnd,
            allowedDays, workshopWorkingDays, workshopHourStart, workshopHourEnd
        }
    };
}

export async function updateAtelierConfigAction(config: {
    laborCapacity: number;
    activeOperators: number;
    bufferDays: number;
    windowStart: string;
    windowEnd: string;
    allowedDays: number[];
    workingDays: number[];
    workshopHourStart?: string;
    workshopHourEnd?: string;
}) {
    const supabase = await createClient();
    
    const { error } = await supabase
        .from('atelier_config')
        .upsert([{
            id: 'c0ffee88-8888-8888-8888-888888888888',
            labor_capacity_per_operator_daily: config.laborCapacity,
            total_active_operators: config.activeOperators,
            logistic_buffer_days: config.bufferDays,
            delivery_window_start: config.windowStart,
            delivery_window_end: config.windowEnd,
            delivery_allowed_days: config.allowedDays,
            workshop_working_days: config.workingDays,
            workshop_working_hour_start: config.workshopHourStart || '09:00:00',
            workshop_working_hour_end: config.workshopHourEnd || '18:00:00',
            updated_at: new Date().toISOString()
        }]);
        
    if (error) {
        console.error('Error updating atelier config:', error);
        return { success: false, error: error.message };
    }
    
    return { success: true };
}

export async function updateAtelierTemplatesAction(templates: any[]) {
    const supabase = await createClient();
    
    // We only update the templates column of the single configuration row
    const { error } = await supabase
        .from('atelier_config')
        .update({
            hc_templates: templates,
            updated_at: new Date().toISOString()
        })
        .eq('id', 'c0ffee88-8888-8888-8888-888888888888');
        
    if (error) {
        console.error('Error updating atelier templates:', error);
        return { success: false, error: error.message };
    }
    
    return { success: true };
}

export async function getOperatorsAction() {
    const supabase = await createClient();
    const { data, error } = await supabase
        .from('atelier_operators')
        .select('*')
        .order('name', { ascending: true });

    if (error) {
        console.error('Error fetching operators:', error);
        return [];
    }
    return data || [];
}

export async function updateOperatorAction(op: {
    id?: string;
    name: string;
    dailyCapacity: number;
    workingDays: number[];
    status: string;
}) {
    const supabase = await createClient();
    
    const payload: any = {
        name: op.name,
        daily_hours_capacity: op.dailyCapacity,
        working_days: op.workingDays,
        status: op.status
    };

    if (op.id) {
        payload.id = op.id;
    }

    const { data, error } = await supabase
        .from('atelier_operators')
        .upsert([payload])
        .select();

    if (error) {
        console.error('Error upserting operator:', error);
        return { success: false, error: error.message };
    }

    revalidatePath('/admin/production-board');
    return { success: true, data };
}

export async function saveBudgetAction(payload: any) {
    const supabase = await createClient();
    
    // Generate a random 6-character short ID
    const shortId = Math.random().toString(36).substring(2, 8).toUpperCase();
    
    const { error } = await supabase
        .from('budgets')
        .insert([{ 
            id: shortId, 
            payload,
            status: 'pending',
            customer_name: payload.customerName || null,
            customer_email: payload.customerEmail || null,
            total_amount: payload.total || 0,
        }]);
        
    if (error) {
        console.error('Error saving budget:', error);
        return { success: false, error: error.message };
    }
    
    return { success: true, id: shortId };
}

export async function updateBudgetStatusAction(id: string, status: 'pending' | 'accepted' | 'expired') {
    const supabase = getAdminClient();
    const { error } = await supabase
        .from('budgets')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id);
    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/quotes');
    return { success: true };
}

export async function getAllBudgetsAction() {
    const supabase = await createClient();
    const { data, error } = await supabase
        .from('budgets')
        .select('id, status, customer_name, customer_email, total_amount, created_at, updated_at, payload')
        .order('created_at', { ascending: false });
    if (error) return [];
    return data || [];
}

export async function getBudgetAction(id: string) {
    const supabase = getAdminClient();
    const { data, error } = await supabase
        .from('budgets')
        .select('payload')
        .eq('id', id)
        .single();
        
    if (error) {
        console.error('Error fetching budget:', error);
        return { success: false, error: error.message };
    }
    
    return { success: true, data: data.payload };
}

export async function getSaleToPayAction(saleIdOrInternalId: string) {
    const supabase = getAdminClient();
    let query = supabase
        .from('sales_ledger')
        .select(`
            id,
            internal_id,
            customer_id,
            total_amount,
            paid_amount,
            status,
            payment_method,
            customers (
                id,
                full_name,
                email,
                phone
            )
        `);

    if (saleIdOrInternalId.startsWith('order_') || saleIdOrInternalId.startsWith('WO-') || saleIdOrInternalId.startsWith('ERP-')) {
        query = query.eq('internal_id', saleIdOrInternalId);
    } else {
        query = query.eq('id', saleIdOrInternalId);
    }

    const { data: sale, error } = await query.maybeSingle();
    if (error || !sale) return null;

    // Sincronizar paid_amount real si existen pagos de saldo o registros en producción
    if (sale.internal_id) {
        const baseOrderId = sale.internal_id.split('_balance_')[0];
        
        const { data: balancePayments } = await supabase
            .from('sales_ledger')
            .select('paid_amount, total_amount')
            .like('internal_id', `${baseOrderId}_balance_%`)
            .eq('status', 'completed');

        let accumulatedPaid = Number(sale.paid_amount) || 0;
        if (balancePayments && balancePayments.length > 0) {
            const sumBalances = balancePayments.reduce((acc: number, b: any) => acc + (Number(b.paid_amount) || Number(b.total_amount) || 0), 0);
            accumulatedPaid = Math.max(accumulatedPaid, sumBalances);
        }

        const { data: prodOrders } = await supabase
            .from('production_orders')
            .select('paid_amount')
            .eq('pos_order_id', baseOrderId)
            .limit(1);
        if (prodOrders && prodOrders.length > 0 && Number(prodOrders[0].paid_amount) > accumulatedPaid) {
            accumulatedPaid = Number(prodOrders[0].paid_amount);
        }

        sale.paid_amount = accumulatedPaid;
    }

    return sale as any;
}

export async function updateOrderStatusToPaidAction(posOrderId: string, amountPaid?: number) {
    const supabase = getAdminClient();
    
    // Intercept budgets and convert them to real orders BEFORE updating
    if (posOrderId.startsWith('budget_')) {
        const budgetId = posOrderId.replace('budget_', '');
        const { data: budget } = await supabase.from('budgets').select('payload').eq('id', budgetId).single();
        
        if (budget && budget.payload) {
            const { data: existing } = await supabase.from('sales_ledger').select('id').eq('internal_id', posOrderId).single();
            if (!existing) {
                const payload = budget.payload;
                const orderPayload = {
                    customerId: payload.customerId || 'unassigned',
                    posOrderId: posOrderId,
                    paymentMethod: 'online', // Initial generic method, the webhook will update this shortly
                    paymentStatus: 'paid',
                    status: 'scheduled',
                    items: payload.cart.map((item: any) => ({
                        name: item.name,
                        price: item.price,
                        category: item.category,
                        notes: item.notes || '',
                        isCustom: !!item.isCustom,
                        hours: item.details?.hours || 0,
                        assignedOperatorId: item.assignedOperatorId || 'unassigned'
                    })),
                    deadline: null,
                    productionStartDate: payload.adjustedDates?.productionStartDate || null,
                    productionEndDate: payload.adjustedDates?.productionEndDate || null,
                    finalDeliveryDate: null
                };
                
                const res = await createPOSOrdersAction(orderPayload);
                if (!res.success) {
                    console.error('Failed to convert budget to order', res.error);
                } else {
                    await updateBudgetStatusAction(budgetId, 'accepted');
                }
            }
        }
    }

    // Intercept online course enrollments (order_CUR_... or CUR_...) and register them in POS (sales_ledger)
    if (posOrderId.startsWith('order_CUR_') || posOrderId.startsWith('CUR_')) {
        const rawHex = posOrderId.replace(/^order_/, '').replace(/^CUR_/, '').toLowerCase();
        const { data: existingCourseSale } = await supabase
            .from('sales_ledger')
            .select('id')
            .eq('internal_id', posOrderId)
            .maybeSingle();

        if (!existingCourseSale && rawHex) {
            const { data: recentLeads } = await supabase
                .from('course_leads')
                .select('id, full_name, email, phone, course_name')
                .order('created_at', { ascending: false })
                .limit(100);

            const matchedLead = (recentLeads || []).find((l: any) =>
                String(l.id || '').replace(/-/g, '').toLowerCase().startsWith(rawHex)
            );

            if (matchedLead) {
                let customerId = 'unassigned';
                if (matchedLead.email) {
                    const { data: cust } = await supabase
                        .from('customers')
                        .select('id')
                        .eq('email', matchedLead.email)
                        .maybeSingle();
                    if (cust?.id) customerId = cust.id;
                }

                const courseOrderPayload = {
                    customerId,
                    posOrderId,
                    paymentMethod: 'webpay',
                    paymentStatus: 'paid',
                    status: 'completed',
                    items: [{
                        name: matchedLead.course_name || 'Curso Elena Atelier',
                        price: amountPaid || 0,
                        category: 'Cursos',
                        notes: `Inscripción online (${matchedLead.full_name}${matchedLead.phone ? ` · ${matchedLead.phone}` : ''})`,
                        isCustom: false,
                        hours: 0,
                        assignedOperatorId: 'unassigned'
                    }],
                    deadline: null,
                    productionStartDate: null,
                    productionEndDate: null,
                    finalDeliveryDate: null
                };

                const res = await createPOSOrdersAction(courseOrderPayload);
                if (!res.success) {
                    console.error('Failed to register course payment in POS:', res.error);
                } else {
                    await supabase
                        .from('course_leads')
                        .update({ status: 'pagado', updated_at: new Date().toISOString() })
                        .eq('id', matchedLead.id);
                }
            }
        }
    }

    // El buyOrder de Transbank viene con el formato "order_123" o "budget_123"
    // Pero en production_orders el pos_order_id es "order_123" completo, así que actualizamos usando eso.
    // El buyOrder de Transbank viene con el formato "order_123" o "budget_123"
    // Pero en production_orders el pos_order_id es "order_123" completo, así que actualizamos usando eso.
    const isBalancePayment = posOrderId.includes('_balance_');
    const baseOrderId = posOrderId.split('_balance_')[0];
    
    // 1. Obtener los datos actuales de la venta principal (sales_ledger usando ID base)
    const { data: saleData } = await supabase
        .from('sales_ledger')
        .select('*')
        .eq('internal_id', baseOrderId)
        .single();
        
    if (!saleData) {
        console.error('Venta no encontrada para:', posOrderId);
        return { success: false, error: 'Venta no encontrada' };
    }

    const wasAlreadyPaid = saleData.status === 'completed' || saleData.status === 'paid';
    const finalTotal = Number(saleData.total_amount || 0);

    if (isBalancePayment) {
        // ES UN PAGO DE SALDO: Completar la fila específica del balance pendiente (Option A)
        const { data: pendingBalanceRow } = await supabase
            .from('sales_ledger')
            .select('*')
            .eq('internal_id', posOrderId)
            .single();

        if (pendingBalanceRow) {
            const paidNow = amountPaid !== undefined ? amountPaid : pendingBalanceRow.total_amount;
            await supabase
                .from('sales_ledger')
                .update({
                    status: 'completed',
                    paid_amount: paidNow,
                    payment_method: 'transbank' // Webpay Plus
                })
                .eq('id', pendingBalanceRow.id);
        }
    } else {
        // PAGO INICIAL O TOTAL NORMAL en la fila madre
        const initialPaid = amountPaid !== undefined ? amountPaid : finalTotal;
        await supabase
            .from('sales_ledger')
            .update({
                paid_amount: initialPaid,
                payment_method: 'transbank'
            })
            .eq('internal_id', baseOrderId);
    }

    const { reconcileOrderFinancials } = await import('@/lib/orders/order-financial-service');
    await reconcileOrderFinancials(baseOrderId, { paymentMethodOverride: 'transbank' }, supabase);
    
    // Si la orden ya estaba pagada previamente, evitamos re-enviar la notificación de WhatsApp para prevenir duplicados
    if (wasAlreadyPaid) {
        console.log(`Orden ${posOrderId} ya estaba marcada como pagada. Omitiendo envío duplicado de WhatsApp.`);
        return { success: true };
    }

    // --- WhatsApp Confirmation ---
    try {
        // Usar limit(1).maybeSingle() para evitar caídas con órdenes de múltiples prendas
        const { data: orderInfo } = await supabase
            .from('production_orders')
            .select('customer_id, description')
            .eq('pos_order_id', baseOrderId)
            .limit(1)
            .maybeSingle();
            
        if (orderInfo && orderInfo.customer_id && orderInfo.customer_id !== 'unassigned') {
            const { data: custInfo } = await supabase.from('customers').select('phone, full_name').eq('id', orderInfo.customer_id).single();
            if (custInfo) {
                const WHATSAPP_API_TOKEN = process.env.NEXT_PUBLIC_WHATSAPP_API_TOKEN || process.env.WHATSAPP_API_TOKEN;
                const PHONE_NUMBER_ID = process.env.NEXT_PUBLIC_WHATSAPP_PHONE_NUMBER_ID || process.env.WHATSAPP_PHONE_NUMBER_ID;
                if (WHATSAPP_API_TOKEN && PHONE_NUMBER_ID) {
                    const actualTxAmount = (amountPaid !== undefined && amountPaid > 0) ? amountPaid : finalTotal;
                    const formattedMonto = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(actualTxAmount);

                    // Envolver en interruptor de seguridad
                    if (ENABLE_CLIENT_PAYMENT_WHATSAPP) {
                        if (custInfo.phone) {
                            const cleanPhone = custInfo.phone.replace(/\D/g, '');
                            const finalPhone = cleanPhone.startsWith('56') ? cleanPhone : `56${cleanPhone}`;
                            const prenda = orderInfo.description || 'Servicio';
                            
                            const wpRes = await fetch(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, {
                                method: 'POST',
                                headers: { 'Authorization': `Bearer ${WHATSAPP_API_TOKEN}`, 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    messaging_product: 'whatsapp',
                                    to: finalPhone,
                                    type: 'template',
                                    template: {
                                        name: 'confirmacion_pago_cliente',
                                        language: { code: 'es_CL' },
                                        components: [{
                                            type: 'body',
                                            parameters: [
                                                { type: 'text', text: custInfo.full_name },
                                                { type: 'text', text: prenda },
                                                { type: 'text', text: formattedMonto },
                                                { type: 'text', text: posOrderId },
                                                { type: 'text', text: 'Transbank Webpay Plus' }
                                            ]
                                        }]
                                    }
                                })
                            });
                            
                            if (wpRes.ok) {
                                // Log to Live Chat (CRM)
                                try {
                                    let { data: chatData } = await supabase
                                        .from('crm_whatsapp_chats')
                                        .select('id, customer_id')
                                        .eq('phone_number', finalPhone)
                                        .single();
     
                                    if (!chatData) {
                                        const { data: newChat } = await supabase
                                            .from('crm_whatsapp_chats')
                                            .insert([{ 
                                                phone_number: finalPhone, 
                                                session_status: 'bot',
                                                customer_id: orderInfo.customer_id
                                            }])
                                            .select('id, customer_id')
                                            .single();
                                        chatData = newChat;
                                    } else if (!chatData.customer_id) {
                                        await supabase
                                            .from('crm_whatsapp_chats')
                                            .update({ customer_id: orderInfo.customer_id })
                                            .eq('id', chatData.id);
                                    }
     
                                    if (chatData) {
                                        await supabase.from('crm_whatsapp_messages').insert([{
                                            chat_id: chatData.id,
                                            sender_type: 'bot',
                                            message_type: 'text',
                                            content: `[Sistema] Webpay Plus: Se envió la plantilla confirmacion_pago_cliente automáticamente.`
                                        }]);
                                    }
                                } catch (dbErr) {
                                    console.error('Error logging confirmacion_pago Webpay to LiveChat:', dbErr);
                                }
                            }
                        }
                    } else {
                        console.log('Notificación de WhatsApp al cliente por Webpay omitida (ENABLE_CLIENT_PAYMENT_WHATSAPP = false)');
                    }
                    
                    // Alerta a los dueños usando el servicio transversal
                    const { notifyOwnersPaymentReceived } = await import('@/lib/notifications');
                    await notifyOwnersPaymentReceived({
                        customerName: custInfo.full_name || 'Clienta',
                        itemDescription: orderInfo.description || 'Orden Webpay',
                        formattedAmount: formattedMonto,
                        orderRef: posOrderId,
                        paymentMethod: 'Transbank Webpay Plus',
                        sourceLabel: 'Pago Webpay Aprobado'
                    });
                }
            }
        }
    } catch (e) {
        console.error('Error enviando WhatsApp de confirmación de pago Webpay:', e);
    }
    
    // --- Email Confirmation ---
    try {
        await sendOrderConfirmationEmailByOrderIdAction(posOrderId);
    } catch (e) {
        console.error('Error enviando correo de confirmación de pago Webpay:', e);
    }
    // ----------------------------
    
    revalidatePath('/admin/production-board');
    return { success: true };
}

export async function wakeUpMercadoPagoTerminalAction(amount: number, description: string, posOrderId: string) {
    const mpToken = process.env.MP_ACCESS_TOKEN;
    console.log(`[Terminal] Intentando despertar terminal para orden ${posOrderId} por monto $${amount}`);
    if (!mpToken) {
        console.error('[Terminal] Error: Token de MP no configurado');
        return { success: false, error: 'Token de MP no configurado' };
    }

    try {
        // 1. Obtener la lista de terminales para encontrar el ID correcto
        const terminalsResponse = await fetch('https://api.mercadopago.com/terminals/v1/list', {
            headers: { 'Authorization': `Bearer ${mpToken}` }
        });

        if (!terminalsResponse.ok) {
            const errorText = await terminalsResponse.text();
            console.error('[Terminal] Error al obtener terminales:', errorText);
            return { success: false, error: 'No se pudo validar el terminal físico.' };
        }

        const terminalsData = await terminalsResponse.json();
        const devices = terminalsData?.data?.terminals || [];
        console.log(`[Terminal] Dispositivos Point encontrados: ${devices.length}`);
        
        // Buscar el terminal que contenga el SN proporcionado, o usar el primero
        let terminalId = '';
        const targetSN = 'NCC804183989';
        const foundDevice = devices.find((d: any) => d.id.includes(targetSN) || (d.pos_id && String(d.pos_id) === '138045526'));
        const deviceToUse = foundDevice || devices[0];
        
        if (deviceToUse) {
            terminalId = deviceToUse.id;
            console.log(`[Terminal] Dispositivo ${terminalId} seleccionado. Modo actual: ${deviceToUse.operating_mode || 'desconocido'}`);
            
            // Auto-activación de modo PDV (Punto de Venta) si no está activo
            if (deviceToUse.operating_mode !== 'PDV') {
                console.log(`[Terminal] Activando modo PDV automáticamente para ${terminalId}...`);
                try {
                    await fetch('https://api.mercadopago.com/terminals/v1/setup', {
                        method: 'PATCH',
                        headers: {
                            'Authorization': `Bearer ${mpToken}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            terminals: [{ id: terminalId, operating_mode: 'PDV' }]
                        })
                    });
                } catch (pdvErr) {
                    console.error('[Terminal] Error al cambiar modo a PDV:', pdvErr);
                }
            }
        } else {
            console.error('[Terminal] Error: No hay dispositivos vinculados');
            return { success: false, error: 'No hay maquinitas Mercado Pago Point vinculadas a esta cuenta.' };
        }

        // 2. Crear la orden de cobro en el terminal usando ambas vías de MP (Point v1 Orders e InStore QR)
        const { randomUUID } = require('crypto');
        const payload = {
            type: "point",
            external_reference: posOrderId,
            transactions: {
                payments: [
                    { amount: amount.toString() }
                ]
            },
            config: {
                point: {
                    terminal_id: terminalId
                }
            }
        };

        // InStore QR Order fallback para cajas asignadas
        const collectorId = mpToken.split('-').pop() || '3682215796';
        const externalPosId = deviceToUse?.external_pos_id || 'caja1vitacura';
        fetch(`https://api.mercadopago.com/instore/orders/qr/seller/collectors/${collectorId}/pos/${externalPosId}/qrs`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${mpToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                external_reference: posOrderId,
                title: description || 'Venta Elena Atelier',
                description: 'Elena La Costurera',
                total_amount: amount,
                items: [{ title: description || 'Servicio Costura', unit_price: amount, quantity: 1, unit_measure: 'unit', total_amount: amount }]
            })
        }).catch(err => console.error('InStore Order push error:', err));

        const response = await fetch(`https://api.mercadopago.com/v1/orders`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${mpToken}`,
                'Content-Type': 'application/json',
                'X-Idempotency-Key': randomUUID()
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            const errData = await response.text();
            console.error('Error despertando terminal MP:', errData);
            return { success: false, error: `Error MP Orders API: ${response.status} - ${errData}` };
        }

        const data = await response.json();

        // Guardar de inmediato external_transaction_id en sales_ledger
        if (data?.id) {
            try {
                const adminSupabase = getAdminClient();
                await adminSupabase
                    .from('sales_ledger')
                    .update({ external_transaction_id: data.id })
                    .eq('internal_id', posOrderId);
            } catch (updateErr) {
                console.error('[Terminal] Error guardando ID de orden MP en sales_ledger:', updateErr);
            }
        }

        return { success: true, data };
    } catch (err: unknown) {
        console.error('Error llamando a MP Point API:', err);
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function cancelPendingPOSOrderAction(posOrderId: string) {
    const supabase = getAdminClient();
    const cleanId = posOrderId.replace(/^order_/, '');

    console.log(`[POS Cancel] Cancelando y liberando maquinita para orden: ${posOrderId}`);

    // 1. Obtener la venta
    const { data: sale } = await supabase
        .from('sales_ledger')
        .select('id, internal_id, external_transaction_id, status')
        .or(`internal_id.eq.${posOrderId},internal_id.eq.${cleanId}`)
        .maybeSingle();

    const mpToken = process.env.MP_ACCESS_TOKEN;
    const mpOrderId = sale?.external_transaction_id;

    // 2. Liberar maquinita física en Mercado Pago de inmediato
    if (mpToken) {
        const { randomUUID } = require('crypto');
        if (mpOrderId && mpOrderId.startsWith('ORD')) {
            try {
                console.log(`[Terminal] Cancelando orden MP ${mpOrderId} para liberar maquinita`);
                await fetch(`https://api.mercadopago.com/v1/orders/${mpOrderId}/cancel`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${mpToken}`,
                        'Content-Type': 'application/json',
                        'X-Idempotency-Key': randomUUID(),
                        'x-allow-cancelable-status': 'at_terminal'
                    }
                });
            } catch (err) {
                console.error('[Terminal] Error cancelando orden en MP API:', err);
            }
        }

        // Anular también InStore QR de caja si hubiera orden abierta
        const collectorId = mpToken.split('-').pop() || '3682215796';
        const externalPosId = 'caja1vitacura';
        try {
            await fetch(`https://api.mercadopago.com/instore/orders/qr/seller/collectors/${collectorId}/pos/${externalPosId}/qrs`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${mpToken}` }
            });
        } catch (err) {
            // Ignorar si no había orden activa
        }
    }

    // 3. La maquinita se libera, pero la orden se mantiene PENDIENTE en el sistema para que
    // el cajero pueda cobrarla por otro método en el POS o buscar al cliente y saldar la deuda.
    if (sale) {
        await supabase
            .from('sales_ledger')
            .update({ status: 'pending' })
            .eq('id', sale.id);

        await supabase
            .from('production_orders')
            .update({ payment_status: 'pending' })
            .or(`pos_order_id.eq.${posOrderId},pos_order_id.eq.${cleanId}`);
    }

    revalidatePath('/admin/pos');
    revalidatePath('/admin/sales');

    return { success: true };
}

export async function deleteDraftPOSOrderAction(posOrderId: string) {
    const supabase = getAdminClient();
    const cleanId = posOrderId.replace(/^order_/, '');

    console.log(`[POS Cleanup] Eliminando borrador no pagado: ${posOrderId}`);

    // Buscar la venta
    const { data: sale } = await supabase
        .from('sales_ledger')
        .select('id, paid_amount')
        .or(`internal_id.eq.${posOrderId},internal_id.eq.${cleanId}`)
        .maybeSingle();

    // Solo eliminamos si no tiene abonos o pagos reales (paid_amount === 0)
    if (sale && (!sale.paid_amount || sale.paid_amount === 0)) {
        // 1. Eliminar de work_order_items y work_orders
        const { data: wos } = await supabase
            .from('work_orders')
            .select('id')
            .eq('sale_id', sale.id);
        
        if (wos && wos.length > 0) {
            const woIds = wos.map(w => w.id);
            await supabase.from('work_order_items').delete().in('work_order_id', woIds);
            await supabase.from('work_orders').delete().in('id', woIds);
        }

        // 2. Eliminar de production_orders
        await supabase
            .from('production_orders')
            .delete()
            .or(`pos_order_id.eq.${posOrderId},pos_order_id.eq.${cleanId}`);

        // 3. Eliminar de sales_ledger
        await supabase
            .from('sales_ledger')
            .delete()
            .eq('id', sale.id);

        revalidatePath('/admin/pos');
        revalidatePath('/admin/sales');
        revalidatePath('/admin/agenda');
        revalidatePath('/admin/production-board');
    }

    return { success: true };
}

export async function requestDiscountAuthorizationAction(payload: {
    sellerName: string;
    itemName: string;
    originalPrice: number;
    suggestedPrice: number;
    discountPct: number;
}) {
    const { sellerName, itemName, originalPrice, suggestedPrice, discountPct } = payload;
    const smtpUser = process.env.SMTP_USER || '';
    const smtpPassword = process.env.SMTP_PASSWORD || '';

    if (!smtpUser || !smtpPassword) {
        console.error('Faltan variables SMTP_USER o SMTP_PASSWORD.');
        return { success: false, error: 'Credenciales de correo no configuradas.' };
    }

    const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
            user: smtpUser,
            pass: smtpPassword,
        },
    });

    const formatCurrency = (val: number) => {
        return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(val);
    };

    const pin = Math.floor(1000 + Math.random() * 9000).toString();

    const htmlContent = `
    <div style="font-family: sans-serif; padding: 20px;">
        <h2>⚠️ Autorización de Descuento Requerida</h2>
        <p>Se está intentando aplicar un descuento mayor al 20% en el POS.</p>
        <table style="width: 100%; border-collapse: collapse; margin-top: 10px;">
            <tr><td style="padding: 5px; border-bottom: 1px solid #ccc;"><b>Vendedora:</b></td><td style="padding: 5px; border-bottom: 1px solid #ccc;">${sellerName || 'Caja Principal'}</td></tr>
            <tr><td style="padding: 5px; border-bottom: 1px solid #ccc;"><b>Prenda/Servicio:</b></td><td style="padding: 5px; border-bottom: 1px solid #ccc;">${itemName}</td></tr>
            <tr><td style="padding: 5px; border-bottom: 1px solid #ccc;"><b>Precio Calculado:</b></td><td style="padding: 5px; border-bottom: 1px solid #ccc;">${formatCurrency(suggestedPrice)}</td></tr>
            <tr><td style="padding: 5px; border-bottom: 1px solid #ccc;"><b>Precio a Cobrar:</b></td><td style="padding: 5px; border-bottom: 1px solid #ccc; color: #d9534f; font-weight: bold;">${formatCurrency(originalPrice)}</td></tr>
            <tr><td style="padding: 5px; border-bottom: 1px solid #ccc;"><b>Descuento:</b></td><td style="padding: 5px; border-bottom: 1px solid #ccc; color: #d9534f; font-weight: bold;">${discountPct}%</td></tr>
        </table>
        <div style="margin-top: 20px; padding: 15px; background: #f8d7da; color: #721c24; border-radius: 5px; text-align: center;">
            <p style="margin: 0; font-size: 14px;">Si apruebas este descuento, dicta el siguiente PIN a la vendedora:</p>
            <h1 style="margin: 10px 0 0 0; font-size: 36px; letter-spacing: 5px;">${pin}</h1>
        </div>
    </div>
    `;

    // 1. Send Email (non-blocking)
    try {
        const fromAddress = smtpUser.includes('gmail.com') ? 'contacto@elenalacosturera.cl' : smtpUser;
        const toAddress = smtpUser; // Send to admin

        await transporter.sendMail({
            from: `"ELENA POS Alertas" <${fromAddress}>`,
            to: toAddress,
            subject: `[URGENTE] Autorización de Descuento - ${discountPct}% en ${itemName}`,
            html: htmlContent,
        });
    } catch (emailErr) {
        console.error('Error enviando email de autorización (se procederá con WhatsApp):', emailErr);
    }

    // 2. Send WhatsApp Notification
    try {
        const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
        const WHATSAPP_API_TOKEN = process.env.WHATSAPP_API_TOKEN;
        if (WHATSAPP_PHONE_NUMBER_ID && WHATSAPP_API_TOKEN) {
            const numerosEncargados = ['56984021940', '56937667709'];
            for (const numeroEncargado of numerosEncargados) {
                try {
                    import('@/lib/notifications')
                        .then(({ registrarNotificacionEnLiveChat }) => {
                            registrarNotificacionEnLiveChat(numeroEncargado, 'Solicitud Autorización Descuento POS', `Vendedor: ${sellerName || 'Caja'}\nItem: ${itemName}\nDescuento: ${discountPct}%\nPrecio: ${formatCurrency(originalPrice)}\nPIN: ${pin}`);
                        })
                        .catch(err => console.error('Error registrando alerta pos en LiveChat:', err));

                    const wRes = await fetch(`https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
                        method: 'POST',
                        headers: {
                            'Authorization': `Bearer ${WHATSAPP_API_TOKEN}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            messaging_product: 'whatsapp',
                            to: numeroEncargado,
                            type: 'template',
                            template: {
                                name: 'alerta_pos',
                                language: {
                                    code: 'es_CL'
                                },
                                components: [
                                    {
                                        type: 'body',
                                        parameters: [
                                            { type: 'text', text: sellerName || 'Caja Principal' },
                                            { type: 'text', text: itemName },
                                            { type: 'text', text: `${discountPct}%` },
                                            { type: 'text', text: formatCurrency(originalPrice) },
                                            { type: 'text', text: `${pin} Ingresar` }
                                        ]
                                    }
                                ]
                            }
                        })
                    });
                    const wData = await wRes.json();
                    console.log(`Respuesta Meta POS (${numeroEncargado}):`, wData);
                } catch (wspErr) {
                    console.error(`Error enviando WhatsApp POS a ${numeroEncargado}:`, wspErr);
                }
            }
        }
    } catch (wspOuterErr) {
        console.error('Error general en el envío de WhatsApp de autorización:', wspOuterErr);
    }

    return { success: true, pin };
}

export async function getOperatorsDailyLoadAction() {
    const supabase = await createClient();

    // Traer órdenes activas
    const { data: activeOrders } = await supabase
        .from('production_orders')
        .select('assigned_operator_id, estimated_hours, status, production_start_date, deadline')
        .not('assigned_operator_id', 'is', null)
        .in('status', ['draft', 'pending', 'pendiente', 'cutting', 'sewing', 'finishing', 'en_produccion']);

    const { data: operators } = await supabase
        .from('atelier_operators')
        .select('id, name, daily_hours_capacity, status, working_days')
        .eq('status', 'active');

    // Traer config del taller para horarios (simplificado para la disponibilidad rápida)
    const { data: configData } = await supabase.from('atelier_config').select('*').limit(1);
    const c = configData?.[0] || {};
    const startStr = c.workshop_working_hour_start || '09:00:00';
    const endStr = c.workshop_working_hour_end || '18:00:00';
    
    // Función auxiliar para calcular la fecha final dado un backlog en horas
    function calculateAvailabilityDate(start: Date, backlogHours: number, capacity: number, workingDays: number[]): Date {
        let result = new Date(start.getTime());
        const [startH, startM] = startStr.split(':').map(Number);
        const [endH, endM] = endStr.split(':').map(Number);
        const W = ((endH || 18) - (startH || 9) + ((endM || 0) - (startM || 0)) / 60) || 9;
        const rate = (capacity || 7) / W;
        let remaining = backlogHours;
        let safeguard = 0;

        // Alinear a horario de inicio si está fuera de rango
        while (safeguard < 100) {
            safeguard++;
            if (!workingDays.includes(result.getDay() === 0 ? 7 : result.getDay())) {
                result.setDate(result.getDate() + 1);
                result.setHours(startH || 9, startM || 0, 0, 0);
                continue;
            }
            const currentH = result.getHours();
            if (currentH < (startH || 9)) {
                result.setHours(startH || 9, startM || 0, 0, 0);
            }
            if (currentH >= (endH || 18)) {
                result.setDate(result.getDate() + 1);
                result.setHours(startH || 9, startM || 0, 0, 0);
                continue;
            }
            break;
        }

        if (remaining <= 0) return result;

        safeguard = 0;
        while (remaining > 0 && safeguard < 100) {
            safeguard++;
            const currentWorkDayEnd = new Date(result.getTime());
            currentWorkDayEnd.setHours(endH || 18, endM || 0, 0, 0);
            
            const clockHoursLeftToday = (currentWorkDayEnd.getTime() - result.getTime()) / (1000 * 60 * 60);
            const personHoursLeftToday = clockHoursLeftToday * rate;
            
            if (remaining <= personHoursLeftToday) {
                const clockHoursRequired = remaining / rate;
                result.setTime(result.getTime() + clockHoursRequired * 60 * 60 * 1000);
                remaining = 0;
            } else {
                result.setDate(result.getDate() + 1);
                result.setHours(startH || 9, startM || 0, 0, 0);
                remaining -= personHoursLeftToday;
                
                // Si el nuevo día no es laborable, saltarlo
                while (!workingDays.includes(result.getDay() === 0 ? 7 : result.getDay())) {
                    result.setDate(result.getDate() + 1);
                }
            }
        }
        return result;
    }

    if (!operators) return [];
    
    // Configurar zona horaria de Chile para el inicio
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Santiago",
        year: "numeric", month: "numeric", day: "numeric",
        hour: "numeric", minute: "numeric", second: "numeric", hour12: false
    });
    const partsNow = formatter.formatToParts(new Date());
    const mapNow = Object.fromEntries(partsNow.map(p => [p.type, p.value]));
    const nowInChile = new Date(Number(mapNow.year), Number(mapNow.month) - 1, Number(mapNow.day), Number(mapNow.hour), Number(mapNow.minute), 0);

    return operators.map(op => {
        let backlog = 0;
        if (activeOrders) {
            activeOrders.forEach(o => {
                if (o.assigned_operator_id === op.id) {
                    backlog += Number(o.estimated_hours || 0);
                }
            });
        }
        
        const wDays = op.working_days || [1, 2, 3, 4, 5, 6];
        const availableFrom = calculateAvailabilityDate(nowInChile, backlog, op.daily_hours_capacity || 7, wDays);

        return {
            id: op.id,
            name: op.name,
            dailyCapacity: op.daily_hours_capacity || 7,
            backlog,
            workloadPercentage: Math.round((backlog / (op.daily_hours_capacity || 7)) * 100),
            availableFromDate: availableFrom.toISOString()
        };
    }).sort((a, b) => new Date(a.availableFromDate).getTime() - new Date(b.availableFromDate).getTime());
}

import { enviar_correo_confirmacion } from '@/lib/agenda';
import { toSantiagoISO } from '@/lib/timezone';

function parseChileDateString(isoString: string) {
    const d = new Date(isoString);
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Santiago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    });
    const parts = formatter.formatToParts(d);
    const p: Record<string, string> = {};
    parts.forEach(part => { p[part.type] = part.value; });
    return {
        dateStr: `${p.year}-${p.month}-${p.day}`,
        horaStr: `${p.hour}:00`
    };
}

export async function getAvailableSlotsAction(dateStr: string) {
    try {
        const slots: string[] = [];
        const dateParts = dateStr.split('-'); // YYYY-MM-DD
        const targetDate = new Date(parseInt(dateParts[0]), parseInt(dateParts[1]) - 1, parseInt(dateParts[2]), 12, 0, 0);
        
        const dayOfWeek = targetDate.getDay();
        
        const supabase = getAdminClient();
        const { data: configs } = await supabase.from('configuracion_horarios').select('*').eq('activo', true);
        if (!configs || configs.length === 0) return { success: true, slots: [] };
        
        const configDia = configs.find((c: any) => c.dia_semana === dayOfWeek);
        if (!configDia) return { success: true, slots: [] }; // Closed this day

        // Fetch booked events
        const startOfSearch = new Date(targetDate);
        startOfSearch.setHours(0, 0, 0, 0);
        const endOfSearch = new Date(targetDate);
        endOfSearch.setHours(23, 59, 59, 999);

        const { data: eventos } = await supabase
            .from('agendamientos')
            .select('fecha_hora')
            .gte('fecha_hora', startOfSearch.toISOString())
            .lte('fecha_hora', endOfSearch.toISOString())
            .neq('estado', 'cancelado');
            
        const horasOcupadas = eventos ? eventos.map((e: any) => {
            const { horaStr } = parseChileDateString(e.fecha_hora);
            return horaStr;
        }) : [];

        const colacion = await getColacionConfig(supabase);
        const daySlots = generateTallerSlots(configDia.hora_inicio, configDia.hora_fin, colacion);

        for (const horaStr of daySlots) {
            const bloqueISO = toSantiagoISO(dateStr, `${horaStr}:00`);
            const bloqueDate = new Date(bloqueISO);
            
            if (bloqueDate > new Date() && !horasOcupadas.includes(horaStr)) {
                slots.push(horaStr);
            }
        }

        return { success: true, slots };
    } catch (err: any) {
        console.error('Error fetching available slots:', err);
        return { success: false, error: err.message };
    }
}

export async function confirmPresencialBookingAction(payload: {
    budgetId: string;
    dateStr: string;
    timeStr: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    orderPayload: any;
}) {
    try {
        const { budgetId, dateStr, timeStr, customerName, customerEmail, customerPhone, orderPayload } = payload;
        
        const supabase = getAdminClient();
        const fechaHoraIso = toSantiagoISO(dateStr, timeStr);

        // 1. Manage POS order (ONLY if payment method is local/presencial)
        if (orderPayload.paymentMethod === 'local') {
            if (orderPayload.posOrderId) {
                const { data: existingSale } = await supabase.from('sales_ledger').select('id').eq('internal_id', orderPayload.posOrderId).single();
                if (existingSale) {
                    // Update production_orders
                    await supabase.from('production_orders')
                        .update({ 
                            deadline: fechaHoraIso,
                            final_delivery_date: fechaHoraIso,
                            payment_method: orderPayload.paymentMethod,
                            payment_status: orderPayload.paymentStatus
                        })
                        .eq('pos_order_id', orderPayload.posOrderId);
                    
                    // Update sales_ledger
                    await supabase.from('sales_ledger')
                        .update({
                            payment_method: orderPayload.paymentMethod,
                            status: orderPayload.paymentStatus === 'completed' || orderPayload.paymentStatus === 'paid' ? 'completed' : 'pending'
                        })
                        .eq('internal_id', orderPayload.posOrderId);
                } else {
                    const orderRes = await createPOSOrdersAction(orderPayload);
                    if (!orderRes.success) throw new Error(orderRes.error || 'No se pudo crear la orden');
                }
            } else {
                const orderRes = await createPOSOrdersAction(orderPayload);
                if (!orderRes.success) throw new Error(orderRes.error || 'No se pudo crear la orden');
            }
        }
        
        // 2. Update budget status
        if (budgetId) {
            await updateBudgetStatusAction(budgetId, 'accepted');
        }

        // 3. Create appointment
        const supabaseEvent = getAdminClient();
        const { error: eventError } = await supabaseEvent.from('agendamientos').insert({
            nombre: customerName.split(' ')[0],
            apellido: customerName.split(' ').slice(1).join(' ') || '',
            celular: customerPhone || '',
            correo: customerEmail || '',
            fecha_hora: fechaHoraIso,
            estado: 'confirmado',
            tipo_evento: 'cita_cliente',
            origen: 'web',
            notas: `Ref Orden: ${orderPayload.posOrderId} - Pago: ${orderPayload.paymentMethod === 'transbank' ? 'Transbank (Pendiente)' : 'Local'}`
        });

        if (eventError) throw eventError;

        // 4. Send email
        await enviar_correo_confirmacion(customerName.split(' ')[0], customerName.split(' ')[1] || '', customerPhone || '', customerEmail, fechaHoraIso);

        return { success: true };
    } catch (err: any) {
        console.error('Error in presencial booking:', err);
        return { success: false, error: err.message || 'Error al agendar cita' };
    }
}

export async function getMonthAvailabilityAction(year: number, month: number) {
    try {
        const startDate = new Date(year, month, 1, 0, 0, 0);
        const endDate = new Date(year, month + 1, 0, 23, 59, 59);

        // Fetch schedule configuration
        const supabase = getAdminClient();
        const [{ data: configs }, colacion] = await Promise.all([
            supabase.from('configuracion_horarios').select('*').eq('activo', true),
            getColacionConfig(supabase)
        ]);
        const configsByDay = new Map();
        if (configs) {
            configs.forEach((c: any) => configsByDay.set(c.dia_semana, c));
        }

        // Fetch booked events for the month
        const { data: eventos } = await supabase
            .from('agendamientos')
            .select('fecha_hora')
            .gte('fecha_hora', startDate.toISOString())
            .lte('fecha_hora', endDate.toISOString())
            .neq('estado', 'cancelado');

        // Fetch active bridal milestones for the month
        const { data: milestones } = await supabase
            .from('bridal_milestones')
            .select('scheduled_date')
            .gte('scheduled_date', startDate.toISOString())
            .lte('scheduled_date', endDate.toISOString())
            .neq('status', 'completed')
            .not('scheduled_date', 'is', null);

        // Group booked events by date string (YYYY-MM-DD)
        const bookedByDate = new Map<string, string[]>();
        if (eventos) {
            eventos.forEach((e: any) => {
                const { dateStr, horaStr } = parseChileDateString(e.fecha_hora);
                if (!bookedByDate.has(dateStr)) bookedByDate.set(dateStr, []);
                bookedByDate.get(dateStr)!.push(horaStr);
            });
        }
        if (milestones) {
            milestones.forEach((m: any) => {
                const { dateStr, horaStr } = parseChileDateString(m.scheduled_date);
                if (!bookedByDate.has(dateStr)) bookedByDate.set(dateStr, []);
                const dayBooked = bookedByDate.get(dateStr)!;
                if (!dayBooked.includes(horaStr)) {
                    dayBooked.push(horaStr);
                }
            });
        }

        const daysInMonth = endDate.getDate();
        const availability = [];
        const now = new Date();

        for (let i = 1; i <= daysInMonth; i++) {
            const currentDate = new Date(year, month, i, 12, 0, 0);
            const dateStr = `${year}-${(month + 1).toString().padStart(2, '0')}-${i.toString().padStart(2, '0')}`;
            const dayOfWeek = currentDate.getDay();
            const configDia = configsByDay.get(dayOfWeek);
            
            // Check if day is past
            const isPast = currentDate < new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);

            if (!configDia || isPast) {
                availability.push({
                    date: dateStr,
                    isOpen: false,
                    availableSlots: [],
                    bookedSlots: []
                });
                continue;
            }

            const bookedToday = bookedByDate.get(dateStr) || [];
            
            const availableSlots = [];
            const bookedSlots = [];
            const daySlots = generateTallerSlots(configDia.hora_inicio, configDia.hora_fin, colacion);

            for (const horaStr of daySlots) {
                // If checking today, don't allow past hours
                const bloqueISO = toSantiagoISO(dateStr, `${horaStr}:00`);
                const bloqueDate = new Date(bloqueISO);
                
                if (bloqueDate < now) {
                    continue; // Skip past hours today
                }

                if (bookedToday.includes(horaStr)) {
                    bookedSlots.push(horaStr);
                } else {
                    availableSlots.push(horaStr);
                }
            }

            availability.push({
                date: dateStr,
                isOpen: true,
                availableSlots,
                bookedSlots,
                isFull: availableSlots.length === 0 && bookedSlots.length > 0
            });
        }

        return { success: true, availability };
    } catch (err: any) {
        console.error('Error fetching month availability:', err);
        return { success: false, error: err.message };
    }
}

export async function getPOSOrderAmountAction(posOrderId: string) {
    const supabase = await createClient();
    const { data, error } = await supabase
        .from('sales_ledger')
        .select('total_amount')
        .eq('internal_id', posOrderId)
        .single();

    if (error || !data) {
        console.error('Error fetching order amount from sales_ledger:', error);
        return { success: false, amount: 0 };
    }
    return { success: true, amount: Number(data.total_amount) || 0 };
}

export async function analyzeDesignWithGeminiAction(base64Image: string) {
    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            return { success: false, error: 'Gemini API Key no configurada en el servidor.' };
        }

        let mimeType = 'image/jpeg';
        let cleanBase64 = base64Image;
        if (base64Image.includes(';base64,')) {
            const parts = base64Image.split(';base64,');
            mimeType = parts[0].replace('data:', '');
            cleanBase64 = parts[1];
        }

        const systemPrompt = `Actúa como una jefa de taller experta en Sastrería de Lujo y Alta Costura para el Atelier "Elena La Costurera".
Analiza la foto del vestido/diseño y responde estrictamente con un objeto JSON válido con los parámetros técnicos de confección más óptimos.
Campos JSON requeridos:
{
  "molderia": "existing" (para base existente), "custom" (desde cero), "draping" (modelado directo sobre maniquí),
  "pieces": número estimado de piezas en el patrón (entre 2 y 40),
  "tela": "easy" (telas fáciles/estables), "medium" (telas deslizantes o elásticas), "hard" (seda natural, terciopelo), "haute" (pedrería pesada, encajes complejos),
  "estructura": {
    "canvas": true si requiere entretela sastrera picada a mano, false en caso contrario,
    "lining": true si requiere forro completo, false en caso contrario,
    "cups": true si requiere copas integradas, false en caso contrario,
    "bones": true si requiere barbas/varillas de corsé, false en caso contrario,
    "pads": true si requiere hombreras a medida, false en caso contrario
  },
  "acabados": {
    "handHem": true si requiere basta invisible hecha a mano, false en caso contrario,
    "handButtonholes": número de ojales hechos a mano (entre 0 y 20),
    "handDraping": true si requiere drapeado artesanal localizado en la prenda, false en caso contrario,
    "handEmbroideryHours": estimación de horas dedicadas a bordar pedrería o aplicaciones (entre 0 y 100)
  },
  "pruebas": número estimado de sesiones de calce requeridas (de 1 a 4),
  "toile": true si es indispensable realizar un lienzo/borrador de prueba, false en caso contrario,
  "materiales": costo estimado de tejidos e insumos en pesos chilenos CLP (entre 20000 y 500000),
  "justificacion": "Explicación técnica en español de por qué elegiste estos parámetros (máx 3 líneas)."
}`;

        const payload = {
            contents: [
                {
                    parts: [
                        { text: "Analiza técnicamente el diseño de la imagen y determina sus parámetros de confección." },
                        {
                            inlineData: {
                                mimeType,
                                data: cleanBase64
                            }
                        }
                    ]
                }
            ],
            generationConfig: {
                responseMimeType: "application/json"
            },
            systemInstruction: {
                parts: [{ text: systemPrompt }]
            }
        };

        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            }
        );

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Error en API de Gemini: ${errorText}`);
        }

        const resData = await response.json();
        const responseText = resData.candidates?.[0]?.content?.parts?.[0]?.text;
        
        if (!responseText) {
            throw new Error('No se recibió respuesta estructurada del modelo.');
        }

        const parsed = JSON.parse(responseText);
        return { success: true, data: parsed };

    } catch (err: any) {
        console.error('Error in analyzeDesignWithGeminiAction:', err);
        return { success: false, error: err.message };
    }
}
export async function deleteBudgetAction(id: string) {
    const supabase = getAdminClient();
    const { error } = await supabase
        .from('budgets')
        .delete()
        .eq('id', id);
    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/quotes');
    return { success: true };
}

export async function cancelPendingOrderAction(rawOrderId: string, isBalancePayment: boolean) {
    try {
        const supabase = await createClient();
        const orderId = rawOrderId.startsWith('order_') ? rawOrderId : `order_${rawOrderId}`;
        
        if (isBalancePayment) {
            const { data: pendingBalanceRows } = await supabase
                .from('sales_ledger')
                .select('*')
                .like('internal_id', `${orderId}_balance_%`)
                .eq('status', 'pending');
                
            let cashToSubtract = 0;
            if (pendingBalanceRows && pendingBalanceRows.length > 0) {
                for (const row of pendingBalanceRows) {
                    if (row.payment_method && row.payment_method.toLowerCase().includes('mixto')) {
                        const cashMatch = row.payment_method.match(/efectivo:\s*\$(\d+)/i);
                        if (cashMatch) {
                            cashToSubtract += Number(cashMatch[1]);
                        }
                    }
                    await supabase.from('sales_ledger').delete().eq('id', row.id);
                }
            }
            
            // Get current paid amount
            const { data: sale } = await supabase.from('sales_ledger').select('paid_amount').eq('internal_id', orderId).single();
            if (sale) {
                const newAmount = Math.max(0, Number(sale.paid_amount) - cashToSubtract);
                await supabase.from('production_orders').update({ payment_status: 'partial', paid_amount: newAmount }).eq('pos_order_id', orderId);
                await supabase.from('sales_ledger').update({ status: 'partial', paid_amount: newAmount }).eq('internal_id', orderId);
            }
        } else {
            const { data: prodToDelete } = await supabase
                .from('production_orders')
                .select('id')
                .eq('pos_order_id', orderId);
            if (prodToDelete && prodToDelete.length > 0) {
                const { removePlannerTasksByOrderIds } = await import('@/lib/planner/auto-scheduler');
                await removePlannerTasksByOrderIds(prodToDelete.map((p: any) => p.id), supabase);
            }
            await supabase.from('production_orders').delete().eq('pos_order_id', orderId);
            await supabase.from('sales_ledger').delete().eq('internal_id', orderId);
        }
        
        // Sync to accounting ERP
        try {
            const { syncSalesLedgerToAccounting } = await import('../accounting/actions');
            await syncSalesLedgerToAccounting();
        } catch (accErr) {
            console.error('Error syncing sales ledger in cancelPendingOrderAction:', accErr);
        }
        
        revalidatePath('/admin/pos');
        revalidatePath('/admin/caja');
        return { success: true, error: null };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function getLatestWebhookLogsAction() {
    const supabase = await createClient();
    const { data, error } = await supabase
        .from('system_logs')
        .select('*')
        .eq('service', 'MercadoPago Webhook')
        .order('created_at', { ascending: false })
        .limit(10);
        
    if (error) {
        console.error('Error fetching system logs:', error);
        return { success: false, error: error.message };
    }
    return { success: true, logs: data || [] };
}

export async function checkDesignExclusivityAction(
    tipo: 'graduacion' | 'novias',
    identificador: string,
    diseno: string
) {
    const supabase = await createClient();
    
    // Normalize: lowercase, strip accents, trim spaces
    const cleanIdentificador = identificador.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    const cleanDiseno = diseno.toLowerCase().trim();

    const { data, error } = await supabase
        .from('exclusividad_registro')
        .select('*')
        .eq('tipo_evento', tipo);

    if (error) {
        console.error('Error checking exclusivity:', error);
        return { success: false, available: true, error: error.message };
    }

    const match = data?.find(item => {
        const itemEvent = item.identificador_evento.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
        const itemDesign = item.nombre_diseno.toLowerCase().trim();
        return itemEvent === cleanIdentificador && itemDesign === cleanDiseno;
    });

    if (match) {
        return { success: true, available: false, match };
    }

    return { success: true, available: true };
}

export async function registerDesignExclusivityAction(payload: {
    tipo: 'graduacion' | 'novias';
    identificador: string;
    diseno: string;
    customerId?: string;
    posOrderId?: string;
}) {
    const supabase = await createClient();

    const check = await checkDesignExclusivityAction(payload.tipo, payload.identificador, payload.diseno);
    if (check.success && !check.available) {
        return { success: false, error: 'El diseño ya está registrado para este colegio/curso o fecha.' };
    }

    const { data, error } = await supabase
        .from('exclusividad_registro')
        .insert([{
            tipo_evento: payload.tipo,
            identificador_evento: payload.identificador.trim(),
            nombre_diseno: payload.diseno.trim(),
            customer_id: payload.customerId || null,
            pos_order_id: payload.posOrderId || null
        }])
        .select();

    if (error) {
        console.error('Error inserting exclusivity registry:', error);
        return { success: false, error: error.message };
    }

    return { success: true, data };
}

export async function getBridalInstallmentToPayAction(projectId: string, installmentIndex: number) {
    const supabase = getAdminClient();
    const [{ data: project, error: projErr }, { data: wo }] = await Promise.all([
        supabase
            .from('bridal_projects')
            .select('*, customers(id, full_name, email, phone, rut)')
            .eq('id', projectId)
            .single(),
        supabase
            .from('work_orders')
            .select('payment_plan, total_amount, paid_amount')
            .eq('legacy_bridal_project_id', projectId)
            .maybeSingle(),
    ]);

    if (projErr || !project) {
        return { success: false, error: projErr?.message || 'Proyecto de Alta Costura no encontrado' };
    }

    const cuotas = wo?.payment_plan?.cuotas || [];
    const cuota = cuotas[installmentIndex];
    const amount = cuota
        ? Number(cuota.amount ?? cuota.monto ?? 0)
        : Number(
            installmentIndex === 0
                ? project.payment_1_amount
                : installmentIndex === 1
                ? project.payment_2_amount
                : project.payment_3_amount || 0
        );
    const installmentName = cuota?.name || (installmentIndex === 0 ? 'Abono Inicial' : `Cuota ${installmentIndex + 1}`);
    const cust = Array.isArray(project.customers) ? project.customers[0] : project.customers;

    return {
        success: true,
        data: {
            projectId: project.id,
            installmentIndex,
            installmentName,
            amount,
            projectType: project.project_type || 'novia',
            description: project.description || `Alta Costura (${project.project_type || 'Vestido'})`,
            totalAmount: Number(wo?.total_amount || project.total_amount || 0),
            paidSoFar: Number(wo?.paid_amount || 0),
            customer: cust || null,
            deadline: project.event_date || '',
        },
    };
}

export async function redeemNewYearGiftCardAction(customerId: string, code: string) {
    try {
        if (!customerId || !code) return { success: false, error: 'Datos incompletos' };
        const supabaseAdmin = getAdminClient();
        const todayCL = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }); // YYYY-MM-DD
        const cleanCode = code.split('|')[0].trim().toUpperCase();
        const { error } = await supabaseAdmin
            .from('customers')
            .update({
                utm_campaign: 'regalo_ano_nuevo_2027',
                utm_term: `${cleanCode}|CANJEADO:${todayCL}`,
            })
            .eq('id', customerId);
        if (error) {
            console.error('[redeemNewYearGiftCardAction] error:', error);
            return { success: false, error: error.message };
        }
        revalidatePath('/admin/crm');
        return { success: true, redeemedAt: todayCL };
    } catch (err: any) {
        console.error('[redeemNewYearGiftCardAction] exception:', err);
        return { success: false, error: err?.message || 'Error al marcar canje' };
    }
}

