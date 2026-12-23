import { NextResponse, type NextRequest } from 'next/server';
import { commitWebpayTransaction } from '@/lib/transbank';
import { sendServerEvent } from '@/lib/serverTracking';
import { cancelPendingFollowUps } from '@/lib/followups';

/**
 * Route Handler para Callback Server-Side de Transbank Webpay Plus
 * Soporta tanto POST (predeterminado de Transbank) como GET (redirecciones directas).
 * 
 * Flujo de ejecución seguro:
 * 1. Transbank contacta directamente este endpoint tras autorizar/cancelar el pago.
 * 2. El servidor ejecuta commitWebpayTransaction() de inmediato contra los servidores de Transbank.
 * 3. Se actualizan automáticamente en Supabase los pedidos, órdenes de novias, contratos y logs.
 * 4. El servidor realiza una redirección 303 (See Other) a la vista de comprobante en frontend.
 */

async function handleWebpayCallback(request: NextRequest) {
    const baseUrl = request.nextUrl.origin;
    let token_ws: string | null = null;
    let tbk_token: string | null = null;
    let tbk_orden_compra: string | null = null;

    if (request.method === 'POST') {
        try {
            const formData = await request.formData();
            token_ws = (formData.get('token_ws') as string) || null;
            tbk_token = (formData.get('TBK_TOKEN') as string) || null;
            tbk_orden_compra = (formData.get('TBK_ORDEN_COMPRA') as string) || null;
        } catch {
            token_ws = request.nextUrl.searchParams.get('token_ws');
            tbk_token = request.nextUrl.searchParams.get('TBK_TOKEN');
            tbk_orden_compra = request.nextUrl.searchParams.get('TBK_ORDEN_COMPRA');
        }
    } else {
        token_ws = request.nextUrl.searchParams.get('token_ws');
        tbk_token = request.nextUrl.searchParams.get('TBK_TOKEN');
        tbk_orden_compra = request.nextUrl.searchParams.get('TBK_ORDEN_COMPRA');
    }

    console.log(`[Webpay API Callback] Method: ${request.method} | token_ws: ${token_ws ? 'present' : 'null'} | TBK_TOKEN: ${tbk_token ? 'present' : 'null'} | TBK_ORDEN_COMPRA: ${tbk_orden_compra || 'null'}`);

    // CASO 1: Transacción cancelada o anulada por el usuario en Transbank
    if (tbk_token && !token_ws) {
        console.warn(`[Webpay API Callback] Transacción anulada por el usuario (TBK_TOKEN: ${tbk_token})`);
        return NextResponse.redirect(
            `${baseUrl}/pagar/webpay-callback?status=aborted&TBK_TOKEN=${encodeURIComponent(tbk_token)}`,
            { status: 303 }
        );
    }

    // CASO 2: Timeout o error de sesión sin token
    if (!token_ws) {
        console.error(`[Webpay API Callback] No se recibió token_ws de Transbank`);
        return NextResponse.redirect(
            `${baseUrl}/pagar/webpay-callback?status=failed&error=${encodeURIComponent('No se recibió el token de confirmación de Webpay.')}`,
            { status: 303 }
        );
    }

    // CASO 3: Ejecutar confirmación (commit) estrictamente del lado del servidor
    try {
        const res = await commitWebpayTransaction(token_ws);

        if (res.success && res.data && res.data.response_code === 0) {
            const data = res.data;
            const buyOrder = data.buy_order || '';
            const amount = data.amount || 0;
            const authCode = data.authorization_code || '';
            const paymentType = data.payment_type_code || 'VD';
            const cardNumber = data.card_detail?.card_number || 'XXXX';
            const installments = data.installments_number || 0;

            console.log(`[Webpay API Callback] ✅ Pago autorizado con éxito en servidor. BuyOrder: ${buyOrder}, Monto: ${amount}`);

            const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || '127.0.0.1';
            const clientUa = request.headers.get('user-agent') || 'unknown';
            const fbp = request.cookies.get('_fbp')?.value;
            const fbc = request.cookies.get('_fbc')?.value;
            const trackWebpayPurchase = async (category: string, contentName: string, extraUser: { email?: string; phone?: string } = {}) => {
                try {
                    await sendServerEvent(
                        'Purchase',
                        {
                            email: extraUser.email,
                            phone: extraUser.phone,
                            ip: clientIp,
                            userAgent: clientUa,
                            fbp,
                            fbc,
                            url: `${baseUrl}/pagar/webpay-callback`,
                        },
                        {
                            event_id: `purchase_${buyOrder}`,
                            transaction_id: buyOrder,
                            value: Number(amount) || 0,
                            currency: 'CLP',
                            content_name: contentName,
                            content_category: category,
                        }
                    );
                } catch (trackErr) {
                    console.error('[Webpay API Callback] Error enviando Purchase server-side:', trackErr);
                }
            };

            // A. Si es orden de Novias / Fiesta (BRDL_)
            if (buyOrder.startsWith('BRDL_') || buyOrder.startsWith('bridal_') || buyOrder.includes('_C')) {
                const parts = buyOrder.split('_C');
                const rawId = parts[0].replace('BRDL_', '').replace('bridal_', '');
                await trackWebpayPurchase('Novias / Fiesta', `Proyecto ${buyOrder}`);

                // Buscar el proyecto real para obtener su UUID completo
                try {
                    const { createClient } = await import('@supabase/supabase-js');
                    const supabase = createClient(
                        process.env.NEXT_PUBLIC_SUPABASE_URL!,
                        process.env.SUPABASE_SERVICE_ROLE_KEY!
                    );

                    let project = null;
                    if (rawId.length === 36) {
                        const { data: p } = await supabase.from('bridal_projects').select('id, project_type').eq('id', rawId).maybeSingle();
                        project = p;
                    } else if (/^[0-9a-fA-F]{8}$/.test(rawId)) {
                        const { data: p } = await supabase.from('bridal_projects').select('id, project_type')
                            .gte('id', `${rawId}-0000-0000-0000-000000000000`)
                            .lte('id', `${rawId}-ffff-ffff-ffff-ffffffffffff`)
                            .maybeSingle();
                        project = p;
                    } else {
                        const { data: list } = await supabase.from('bridal_projects').select('id, project_type').limit(100);
                        project = list?.find(p => p.id.toLowerCase().startsWith(rawId.toLowerCase())) || null;
                    }

                    if (project?.id) {
                        const portalFolder = project.project_type === 'novia' ? 'portal-novias' : 'portal-fiesta';
                        return NextResponse.redirect(
                            `${baseUrl}/${portalFolder}/${project.id}/pago-exitoso`,
                            { status: 303 }
                        );
                    }
                } catch (projErr) {
                    console.error('[Webpay API Callback] Error buscando proyecto de novias:', projErr);
                }
            }

            // B. Si es orden de Cursos (/cursos/inscripcion)
            if (buyOrder.includes('CUR_') || request.nextUrl.searchParams.get('source') === 'cursos') {
                let leadId = request.nextUrl.searchParams.get('lead_id') || '';
                try {
                    const { createClient } = await import('@supabase/supabase-js');
                    const supabase = createClient(
                        process.env.NEXT_PUBLIC_SUPABASE_URL!,
                        process.env.SUPABASE_SERVICE_ROLE_KEY!
                    );

                    if (!leadId) {
                        const rawHex = buyOrder.replace(/^order_/, '').replace(/^CUR_/, '').toLowerCase();
                        const { data: recentLeads } = await supabase
                            .from('course_leads')
                            .select('id')
                            .order('created_at', { ascending: false })
                            .limit(100);
                        const matched = (recentLeads || []).find((l: any) =>
                            String(l.id || '').replace(/-/g, '').toLowerCase().startsWith(rawHex)
                        );
                        if (matched?.id) leadId = matched.id;
                    }

                    if (leadId) {
                        const { data: leadRow } = await supabase
                            .from('course_leads')
                            .update({
                                status: 'pagado',
                                updated_at: new Date().toISOString(),
                            })
                            .eq('id', leadId)
                            .select('full_name, email, phone, course_name')
                            .maybeSingle();

                        if (leadRow) {
                            const { sendCourseWelcomeEmail } = await import('@/lib/email');
                            const { sendCourseWelcomeWhatsApp, notifyOwnersPaymentReceived } = await import('@/lib/notifications');

                            const formattedAmount = new Intl.NumberFormat('es-CL', {
                                style: 'currency',
                                currency: 'CLP',
                                maximumFractionDigits: 0,
                            }).format(amount || 0);

                            await Promise.allSettled([
                                leadRow.email
                                    ? sendCourseWelcomeEmail({
                                        to: leadRow.email,
                                        name: leadRow.full_name || 'Alumna',
                                        courseName: leadRow.course_name || 'Curso Elena La Costurera',
                                        amount,
                                        buyOrder,
                                        authCode,
                                    })
                                    : Promise.resolve(),
                                leadRow.phone
                                    ? sendCourseWelcomeWhatsApp({
                                        phone: leadRow.phone,
                                        fullName: leadRow.full_name || 'Alumna',
                                        courseName: leadRow.course_name || 'Curso Elena La Costurera',
                                        buyOrder,
                                    })
                                    : Promise.resolve(),
                                notifyOwnersPaymentReceived({
                                    customerName: leadRow.full_name || 'Alumna',
                                    itemDescription: `Curso: ${leadRow.course_name || 'Curso'}`,
                                    formattedAmount,
                                    orderRef: buyOrder,
                                    paymentMethod: 'Webpay Plus',
                                    sourceLabel: 'Inscripción Curso Pagada',
                                }),
                                trackWebpayPurchase('Cursos', leadRow.course_name || `Curso ${buyOrder}`, {
                                    email: leadRow.email || undefined,
                                    phone: leadRow.phone || undefined,
                                }),
                                cancelPendingFollowUps({
                                    leadId,
                                    phoneNumber: leadRow.phone || undefined,
                                    reason: 'converted_course_paid_webpay',
                                }),
                            ]);
                        } else {
                            await trackWebpayPurchase('Cursos', `Curso ${buyOrder}`);
                        }
                    } else {
                        await trackWebpayPurchase('Cursos', `Curso ${buyOrder}`);
                    }
                } catch (courseErr) {
                    console.error('[Webpay API Callback] Error actualizando course_leads:', courseErr);
                }
                return NextResponse.redirect(
                    `${baseUrl}/cursos/inscripcion?payment=approved&lead_id=${encodeURIComponent(leadId)}&buy_order=${encodeURIComponent(buyOrder)}&amount=${amount}&auth_code=${encodeURIComponent(authCode)}&card=${encodeURIComponent(cardNumber)}`,
                    { status: 303 }
                );
            }

            // C. Si es orden de Presupuesto (/presupuesto)
            if (buyOrder.startsWith('session_web_') || request.nextUrl.searchParams.get('source') === 'presupuesto') {
                await trackWebpayPurchase('Presupuesto Web', `Presupuesto ${buyOrder}`);
                return NextResponse.redirect(
                    `${baseUrl}/presupuesto/pago-exitoso?status=approved&buy_order=${encodeURIComponent(buyOrder)}&amount=${amount}&auth_code=${encodeURIComponent(authCode)}&payment_type=${encodeURIComponent(paymentType)}&card=${encodeURIComponent(cardNumber)}&installments=${installments}`,
                    { status: 303 }
                );
            }

            // D. Orden estándar pública (/pagar/[id] o POS)
            await trackWebpayPurchase('Pago Webpay', `Orden ${buyOrder}`);
            return NextResponse.redirect(
                `${baseUrl}/pagar/webpay-callback?status=approved&buy_order=${encodeURIComponent(buyOrder)}&amount=${amount}&auth_code=${encodeURIComponent(authCode)}&payment_type=${encodeURIComponent(paymentType)}&card=${encodeURIComponent(cardNumber)}&installments=${installments}`,
                { status: 303 }
            );
        } else {
            const errorMsg = res.error || `Transacción no autorizada por el emisor bancario (Código: ${res.data?.response_code ?? 'N/A'})`;
            console.warn(`[Webpay API Callback] ❌ Pago no autorizado: ${errorMsg}`);
            return NextResponse.redirect(
                `${baseUrl}/pagar/webpay-callback?status=rejected&error=${encodeURIComponent(errorMsg)}&response_code=${res.data?.response_code ?? -1}`,
                { status: 303 }
            );
        }
    } catch (commitErr: any) {
        console.error('[Webpay API Callback] Excepción crítica al ejecutar commit server-side:', commitErr);
        return NextResponse.redirect(
            `${baseUrl}/pagar/webpay-callback?status=failed&error=${encodeURIComponent('Error crítico al procesar la confirmación del pago con el banco.')}`,
            { status: 303 }
        );
    }
}

export async function POST(request: NextRequest) {
    return handleWebpayCallback(request);
}

export async function GET(request: NextRequest) {
    return handleWebpayCallback(request);
}
