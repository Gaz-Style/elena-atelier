import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { sendOrderConfirmationEmailByOrderIdAction } from '@/app/admin/pos/actions';
import { sendServerEvent } from '@/lib/serverTracking';

const ENABLE_CLIENT_PAYMENT_WHATSAPP = true;

async function logSystemEvent(supabase: any, level: string, message: string, payload: any = null) {
    try {
        await supabase.from('system_logs').insert([{
            service: 'MercadoPago Webhook',
            level,
            message,
            payload
        }]);
    } catch (e) {
        console.error('Failed to write to system_logs', e);
    }
}

async function updateDatabaseStatusFailed(
    supabase: any,
    externalRefParam: string,
    paymentId: string,
    failedStatus: string
) {
    let externalRef = externalRefParam;
    console.log(`Procesando pago fallido (${failedStatus}) para external_reference: ${externalRef}`);
    await logSystemEvent(supabase, 'WARN', `Pago fallido MP (${failedStatus})`, { paymentId, externalRef });

    const cleanRef = externalRef.split('_balance_')[0];

    // En las ventas de taller y POS, si el cobro con tarjeta falla o se cancela en la maquinita,
    // la orden DEBE permanecer PENDIENTE para que el cliente pueda pagarla por otro método en el POS.
    await supabase
        .from('production_orders')
        .update({ payment_status: 'pending' })
        .eq('pos_order_id', cleanRef);

    await supabase
        .from('sales_ledger')
        .update({ status: 'pending', external_transaction_id: paymentId })
        .eq('internal_id', externalRef);
}

async function updateDatabaseAndNotify(
    supabase: any,
    externalRefParam: string,
    paymentId: string,
    paymentMethodLabel: string,
    amount: number | null
) {
    let externalRef = externalRefParam;
    console.log(`Procesando pago aprobado para external_reference: ${externalRef}`);
    await logSystemEvent(supabase, 'INFO', `Procesando pago aprobado MP`, { paymentId, externalRef });

    // --- BRIDAL PROJECTS INTERCEPT ---
    if (externalRef.startsWith('bridal_project_')) {
        let projectId = '';
        let cuotaIndex = 0;
        
        if (externalRef.includes('_cuota_')) {
            const parts = externalRef.split('_cuota_');
            projectId = parts[0].replace('bridal_project_', '');
            cuotaIndex = parseInt(parts[1], 10);
        } else {
            // Fallback old format: bridal_project_PROJECTID_50pct
            const parts = externalRef.split('_');
            if (parts.length >= 4) {
                projectId = parts[2];
                cuotaIndex = 0;
            }
        }
        
        if (projectId) {
            console.log(`Interceptado pago de novia para proyecto: ${projectId}, cuota: ${cuotaIndex}`);
            
            const { registerBridalInstallment, acceptContract, sendBridalThankYouEmailAction } = await import('@/app/admin/novias/actions');
            
            // Register payment
            await registerBridalInstallment(projectId, cuotaIndex, 'Mercado Pago');
            
            // Only accept contract if it's the first payment
            if (cuotaIndex === 0) {
                await acceptContract(projectId);
            }
            
            await logSystemEvent(supabase, 'INFO', `Pago de Novia Procesado`, { projectId, cuotaIndex, paymentId });

            try {
                await sendServerEvent(
                    'Purchase',
                    { url: 'https://www.elenalacosturera.cl/portal-novias' },
                    {
                        event_id: `purchase_mp_${paymentId}`,
                        transaction_id: String(paymentId),
                        value: Number(amount || 0),
                        currency: 'CLP',
                        content_name: `Proyecto Novia ${projectId} (Cuota ${cuotaIndex + 1})`,
                        content_category: 'Novias / Alta Costura',
                    }
                );
            } catch (trackErr) {
                console.error('Error enviando Purchase CAPI (Novia MP):', trackErr);
            }
        }
        return true;
    }
    // --- END BRIDAL PROJECTS INTERCEPT ---

    // Check idempotency with external_transaction_id in sales_ledger
    let { data: existingLedger } = await supabase
        .from('sales_ledger')
        .select('external_transaction_id, paid_amount, total_amount')
        .eq('internal_id', externalRef)
        .single();
        
    let { data: existingOrders } = await supabase
        .from('production_orders')
        .select('payment_status, payment_method, paid_amount')
        .eq('pos_order_id', externalRef.split('_balance_')[0])
        .limit(1);

    const safeAmount = Number(amount || 0);

    // --- FALLBACK PARA PAGOS MANUALES EN TERMINAL POINT ---
    // Si la referencia externa no existe en la BD o viene nula, buscamos una orden reciente esperando pago en terminal
    if (!existingLedger && (!existingOrders || existingOrders.length === 0)) {
        const { data: pendingSales } = await supabase
            .from('sales_ledger')
            .select('internal_id, total_amount, paid_amount')
            .eq('status', 'pending')
            .gte('created_at', new Date(Date.now() - 15 * 60000).toISOString())
            .order('created_at', { ascending: false });

        if (pendingSales && pendingSales.length > 0) {
            const match = pendingSales.find((s: any) => 
                Number(s.total_amount) === safeAmount || 
                (Number(s.total_amount) - Number(s.paid_amount || 0)) === safeAmount
            );

            if (match) {
                console.log(`Fallback Match: Encontrada orden ${match.internal_id} esperando pago manual por ${safeAmount}`);
                externalRef = match.internal_id; // Reasignar la referencia para continuar el flujo normalmente
                
                const ledgerRes = await supabase.from('sales_ledger').select('external_transaction_id, paid_amount, total_amount').eq('internal_id', externalRef).single();
                existingLedger = ledgerRes.data;
                
                const ordersRes = await supabase.from('production_orders').select('payment_status, payment_method, paid_amount').eq('pos_order_id', externalRef.split('_balance_')[0]).limit(1);
                existingOrders = ordersRes.data;
            }
        }
    }

    // Preserve "Mixto" payment method if it exists
    let finalPaymentMethodLabel = paymentMethodLabel;
    if (existingOrders && existingOrders.length > 0 && existingOrders[0].payment_method && existingOrders[0].payment_method.startsWith('Mixto')) {
        finalPaymentMethodLabel = existingOrders[0].payment_method;
    }

    if (existingLedger && existingLedger.external_transaction_id === paymentId) {
        console.log(`Pago ${paymentId} ya fue procesado para orden ${externalRef}. Evitando duplicados.`);
        
        // Corregir proactivamente si quedó en un estado inconsistente en producción
        const { data: currentOrders } = await supabase
            .from('production_orders')
            .select('payment_status, paid_amount')
            .eq('pos_order_id', externalRef);
            
        const needsUpdate = currentOrders && currentOrders.some((o: any) => o.payment_status !== 'paid' || o.paid_amount !== existingLedger.paid_amount);
        if (needsUpdate) {
            console.log(`Sincronizando estado inconsistente en producción para ${externalRef}`);
            await supabase
                .from('production_orders')
                .update({ 
                    payment_status: 'paid',
                    payment_method: finalPaymentMethodLabel,
                    paid_amount: existingLedger.paid_amount
                })
                .eq('pos_order_id', externalRef);
        }

        await logSystemEvent(supabase, 'INFO', `Orden ya estaba pagada con este ID, ignorando webhook duplicado`, { externalRef, paymentId });
        return true;
    }

    // 1. Actualizar todas las filas de la orden en producción (usando ledger como fuente principal)
    const previousPaidAmount = existingLedger 
        ? Number(existingLedger.paid_amount || 0)
        : Number(existingOrders?.[0]?.paid_amount || 0);
    const newProdPaidAmount = previousPaidAmount + safeAmount;
    
    const baseOrderId = externalRef.split('_balance_')[0];

    // 2. Actualizar el registro de ventas (sales_ledger) siguiendo Option A estricta
    const { data: pendingBalanceRow } = await supabase
        .from('sales_ledger')
        .select('id, paid_amount')
        .like('internal_id', `${baseOrderId}_balance_%`)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (pendingBalanceRow) {
        // Es un cobro de saldo (o porción máquina de pago mixto): completar la fila hija _balance_
        const totalForThisBalanceRow = Number(pendingBalanceRow.paid_amount || 0) + safeAmount;
        await supabase.from('sales_ledger')
            .update({
                status: 'completed',
                paid_amount: totalForThisBalanceRow,
                external_transaction_id: paymentId
            })
            .eq('id', pendingBalanceRow.id);
    } else {
        // Es el pago inicial de la orden madre
        const initialPaid = Number(existingLedger?.paid_amount || 0) + safeAmount;
        await supabase
            .from('sales_ledger')
            .update({
                paid_amount: initialPaid,
                external_transaction_id: paymentId,
                payment_method: finalPaymentMethodLabel
            })
            .eq('internal_id', baseOrderId);
    }

    // Reconciliar estado financiero canónico en sales_ledger madre y production_orders
    const { reconcileOrderFinancials } = await import('@/lib/orders/order-financial-service');
    const summary = await reconcileOrderFinancials(baseOrderId, {
        paymentMethodOverride: finalPaymentMethodLabel,
        externalTransactionId: paymentId
    }, supabase);

    const isFullyPaidLedger = summary?.isFullyPaid ?? false;
    const isFirstPayment = (summary?.totalPaid ?? 0) === safeAmount;

    if (isFullyPaidLedger || isFirstPayment) {
        try {
            const emailRes = await sendOrderConfirmationEmailByOrderIdAction(baseOrderId);
            if (!emailRes?.success) {
                console.error('Error reportado al enviar correo de confirmación de pago desde el webhook:', emailRes?.error);
                await logSystemEvent(supabase, 'ERROR', 'Fallo envio correo confirmacion webhook', { error: emailRes?.error, externalRef });
            }
        } catch (emailErr) {
            console.error('Excepcion al enviar correo de confirmación de pago desde el webhook:', emailErr);
            await logSystemEvent(supabase, 'ERROR', 'Excepcion enviando correo confirmacion webhook', { error: String(emailErr), externalRef });
        }
    }

    // 2.5 Enviar evento Purchase server-side (Meta CAPI / TikTok Events API / GA4 MP)
    try {
        const { data: orderForTrack } = await supabase
            .from('production_orders')
            .select('description, customers(email, phone)')
            .eq('pos_order_id', baseOrderId)
            .limit(1)
            .maybeSingle();
        const custTrack: any = Array.isArray(orderForTrack?.customers) ? orderForTrack?.customers[0] : orderForTrack?.customers;
        await sendServerEvent(
            'Purchase',
            {
                email: custTrack?.email || undefined,
                phone: custTrack?.phone || undefined,
                url: `https://www.elenalacosturera.cl/pagar/${baseOrderId}`,
            },
            {
                event_id: `purchase_mp_${paymentId}`,
                transaction_id: String(paymentId),
                value: safeAmount > 0 ? safeAmount : Number(amount || 0),
                currency: 'CLP',
                content_name: orderForTrack?.description || `Orden ${baseOrderId}`,
                content_category: 'Pago Mercado Pago',
            }
        );
    } catch (trackErr) {
        console.error('Error enviando Purchase server-side (MP Webhook):', trackErr);
    }

    // 3. Notificaciones automáticas por WhatsApp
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

        // Obtener detalles de la orden para personalizar el mensaje (corrigiendo columnas inexistentes)
        const { data: orders } = await supabase
            .from('production_orders')
            .select(`
                description,
                customer_id,
                customers (
                    id,
                    full_name,
                    phone
                )
            `)
            .eq('pos_order_id', externalRef.split('_balance_')[0])
            .limit(1);

        if (orders && orders.length > 0) {
            const order = orders[0];
            const customerObj: any = Array.isArray(order.customers) ? order.customers[0] : order.customers;
            const customerId = customerObj?.id || order.customer_id;
            // Notificar exactamente el monto cobrado en esta transacción (ej: abono 50% o saldo parcial)
            const finalAmount = safeAmount > 0 ? safeAmount : Number(amount || 0);
            const monto = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(finalAmount);
            const prenda = order.description || 'Servicio';
            const clienteName = customerObj?.full_name || 'Clienta';
            const clientePhone = customerObj?.phone?.replace(/[^0-9]/g, '');

            // Alerta a los dueños usando el servicio transversal
            const { notifyOwnersPaymentReceived } = await import('@/lib/notifications');
            await notifyOwnersPaymentReceived({
                customerName: clienteName,
                itemDescription: prenda,
                formattedAmount: monto,
                orderRef: externalRef,
                paymentMethod: paymentMethodLabel,
                sourceLabel: 'Pago Mercado Pago Aprobado'
            });

            // Confirmación al cliente (Envolver en interruptor de seguridad)
            if (ENABLE_CLIENT_PAYMENT_WHATSAPP) {
                if (clientePhone && clientePhone.length >= 9) {
                    const fullPhone = clientePhone.startsWith('56') ? clientePhone : `56${clientePhone}`;
                    await sendWsp(fullPhone, 'confirmacion_pago_cliente', [
                        clienteName,
                        prenda,
                        monto,
                        externalRef,
                        paymentMethodLabel
                    ], 'es_CL');

                    // Registrar en el Chat en Vivo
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
                            const readableMsg = `✅ *Confirmación de Pago Enviada*\n\nEstimada ${clienteName}, confirmamos el pago de tu prenda *${prenda}* por un valor de *${monto}* (ID Orden: ${externalRef}) a través de *${paymentMethodLabel}*. ¡Tu proyecto ya está en proceso!`;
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
        } else {
            // Sin detalles de orden — es probable que sea un pago personal o ajeno al POS.
            // Solo lo registramos en los logs del sistema, NO enviamos WhatsApp para evitar spam.
            console.warn(`Pago aprobado (${paymentId}) sin coincidencia en BD. Ref: ${externalRef}. Se ignora la notificación de WhatsApp.`);
            await logSystemEvent(supabase, 'INFO', 'Pago externo/personal detectado (sin orden en BD)', { paymentId, externalRef, amount });
        }
    }

    // Sync to accounting ERP (atómico de la orden actual, ultrarrápido y no bloqueante)
    if (amount && amount > 0) {
        import('@/app/admin/accounting/actions')
            .then(({ recordSaleInAccounting }) => recordSaleInAccounting(externalRef, amount, externalRef.includes('_balance_')))
            .catch(accErr => console.error('Error syncing sales ledger to accounting in MercadoPago webhook:', accErr));
    }

    return true;
}

export async function POST(req: Request) {
    const supabase = createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
    try {
        const signatureHeader = req.headers.get('x-signature') || '';
        const requestId = req.headers.get('x-request-id') || '';
        const webhookSecret = process.env.MP_WEBHOOK_SECRET || '';

        const bodyText = await req.text();
        const payload = JSON.parse(bodyText);

        console.log('Recibido Webhook MP:', payload);
        await logSystemEvent(supabase, 'INFO', 'Recibido Webhook MP', payload);

        // Extraer ID del pago/recurso de forma compatible con múltiples formatos (Point y Online)
        let paymentId = payload.data?.id;
        if (!paymentId && payload.resource) {
            if (typeof payload.resource === 'string') {
                if (payload.resource.includes('/')) {
                    const parts = payload.resource.split('/');
                    paymentId = parts[parts.length - 1];
                } else {
                    paymentId = payload.resource;
                }
            }
        }

        // Validación de firma (HMAC) si el secreto está configurado
        if (webhookSecret && signatureHeader) {
            const parts = signatureHeader.split(',');
            let ts = '';
            let v1 = '';
            for (const part of parts) {
                const [key, value] = part.split('=');
                if (key === 'ts') ts = value;
                if (key === 'v1') v1 = value;
            }

            const urlObj = new URL(req.url);
            const dataIdFromUrl = urlObj.searchParams.get('data.id') || urlObj.searchParams.get('id');
            const idForSignature = dataIdFromUrl || paymentId || '';
            
            let manifest = `id:${idForSignature};request-id:${requestId};ts:${ts};`;
            
            const hmac = crypto.createHmac('sha256', webhookSecret);
            hmac.update(manifest);
            const generatedSignature = hmac.digest('hex');

            if (generatedSignature !== v1) {
                console.error('Firma de Webhook de Mercado Pago inválida.');
                await logSystemEvent(supabase, 'WARN', 'Firma de Webhook de Mercado Pago inválida.', { generatedSignature, v1, ts });
                // En modo estricto devolveríamos 403, pero por ahora lo dejamos pasar o logeamos.
                // return NextResponse.json({ error: 'Firma inválida' }, { status: 403 });
            }
        }

        // CASO A: Es una notificación de orden procesada (Point v1/orders)
        if (payload.type === 'order' || payload.action === 'order.processed') {
            const orderData = payload.data;
            const externalRef = orderData?.external_reference;
            const statusDetail = orderData?.status_detail;
            const status = orderData?.status;
            
            if (externalRef && (statusDetail === 'accredited' || status === 'processed' || status === 'paid')) {
                const firstPayment = orderData?.transactions?.payments?.[0];
                const resolvedPaymentId = firstPayment?.reference?.id || firstPayment?.id || orderData?.id || 'point_payment';
                
                const mpPaymentType = firstPayment?.payment_method?.type || '';
                const mpPaymentMethodId = firstPayment?.payment_method?.id || '';
                let paymentMethodLabel = 'MercadoPago Point';
                if (mpPaymentType === 'credit_card') paymentMethodLabel = 'Tarjeta de Crédito (MP)';
                else if (mpPaymentType === 'debit_card') paymentMethodLabel = 'Tarjeta de Débito (MP)';
                else if (mpPaymentType === 'bank_transfer' || mpPaymentMethodId === 'pse') paymentMethodLabel = 'Transferencia Bancaria';
                else if (mpPaymentType === 'prepaid_card') paymentMethodLabel = 'Tarjeta Prepago (MP)';
                
                const amount = Number(orderData?.total_paid_amount || firstPayment?.paid_amount || null);
                
                await updateDatabaseAndNotify(supabase, externalRef, resolvedPaymentId, paymentMethodLabel, amount);
            } else if (externalRef && (status === 'canceled' || status === 'rejected' || status === 'expired')) {
                const failedStatus = (status === 'canceled' || status === 'expired') ? 'canceled' : status;
                await updateDatabaseStatusFailed(supabase, externalRef, orderData?.id || 'point_order', failedStatus);
            } else {
                console.log(`Orden Point recibida pero no está aprobada aún (Estado: ${status}, Detalle: ${statusDetail})`);
            }
        }
        // CASO B: Es una notificación directa de pago (online o manual)
        else if (payload.action === 'payment.created' || payload.type === 'payment' || payload.topic === 'payment') {
            if (paymentId) {
                const mpAccessToken = process.env.MP_ACCESS_TOKEN || '';
                if (!mpAccessToken) {
                    console.error('MP_ACCESS_TOKEN no configurado');
                    return NextResponse.json({ error: 'Token no configurado' }, { status: 500 });
                }

                // Consultar el detalle del pago a la API de Mercado Pago
                const mpResponse = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
                    headers: {
                        'Authorization': `Bearer ${mpAccessToken}`
                    }
                });

                if (mpResponse.ok) {
                    const payment = await mpResponse.json();
                    
                    if (payment.status === 'approved') {
                        const externalRef = payment.external_reference;
                        
                        if (externalRef) {
                            const mpPaymentType = payment.payment_type_id || '';
                            const mpPaymentMethodId = payment.payment_method_id || '';
                            let paymentMethodLabel = 'MercadoPago';
                            if (mpPaymentType === 'credit_card') paymentMethodLabel = 'Tarjeta de Crédito (MP)';
                            else if (mpPaymentType === 'debit_card') paymentMethodLabel = 'Tarjeta de Débito (MP)';
                            else if (mpPaymentType === 'bank_transfer' || mpPaymentMethodId === 'pse') paymentMethodLabel = 'Transferencia Bancaria';
                            else if (mpPaymentType === 'ticket') paymentMethodLabel = 'Efectivo (MP)';
                            else if (mpPaymentType === 'prepaid_card') paymentMethodLabel = 'Tarjeta Prepago (MP)';

                            const amount = Number(payment.transaction_amount || null);
                            await updateDatabaseAndNotify(supabase, externalRef, paymentId, paymentMethodLabel, amount);
                        } else {
                            console.warn('El pago aprobado no tiene external_reference. Imposible asociar automáticamente.');
                            await logSystemEvent(supabase, 'WARN', 'Pago aprobado sin external_reference', { paymentId });
                        }
                    } else if (payment.status === 'rejected' || payment.status === 'cancelled' || payment.status === 'canceled' || payment.status === 'refunded' || payment.status === 'charged_back') {
                        const externalRef = payment.external_reference;
                        if (externalRef) {
                            const failedStatus = (payment.status === 'cancelled' || payment.status === 'canceled' || payment.status === 'refunded' || payment.status === 'charged_back') ? 'canceled' : payment.status;
                            await updateDatabaseStatusFailed(supabase, externalRef, paymentId, failedStatus);
                        } else {
                            await logSystemEvent(supabase, 'INFO', `Pago rechazado/cancelado sin external_reference. Estado: ${payment.status}`, { paymentId });
                        }
                    } else {
                        await logSystemEvent(supabase, 'INFO', `Pago no está aprobado. Estado: ${payment.status}`, { paymentId, status: payment.status });
                    }
                } else {
                    const errorText = await mpResponse.text();
                    console.error('Error al consultar pago a Mercado Pago:', errorText);
                    await logSystemEvent(supabase, 'ERROR', 'Error consultando API MP', { error: errorText, paymentId });
                }
            }
        }

        return NextResponse.json({ received: true });
    } catch (err: any) {
        console.error('Excepción en Webhook de Mercado Pago:', err);
        await logSystemEvent(supabase, 'ERROR', 'Excepción general en Webhook', { error: err.message || String(err) });
        return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
    }
}
