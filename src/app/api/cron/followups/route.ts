import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sendCourseProposalEmail, sendAdminReminderEmail } from '@/lib/email';
import { formatWhatsAppText } from '@/lib/ai/deepseek';
import { FollowUpPayload } from '@/lib/followups';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const getSupabaseAdmin = () =>
    createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

function getChileHour(): number {
    return Number(
        new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Santiago',
            hour: '2-digit',
            hour12: false,
        }).format(new Date())
    );
}

function buildWhatsAppFollowUpMessage(p: FollowUpPayload): string {
    const firstName = p.full_name ? p.full_name.trim().split(' ')[0] : '';
    const greeting = firstName ? `Hola ${firstName}` : 'Hola';
    const isPostChristmas = new Date() >= new Date('2026-12-25T00:00:00-03:00');

    if (p.funnel_type === 'curso') {
        if (p.step === 1) {
            if (p.checkout_url && p.email) {
                return formatWhatsAppText(
                    `${greeting}, ¿cómo estás? Pasábamos a saber si pudiste revisar el detalle y el enlace de inscripción para *${p.course_name || 'Iniciación a la Costura'}* (partimos el *sábado 9 de enero*).\n\nSi te quedó alguna duda sobre los horarios o cupos${p.is_gift ? ' o cómo funciona para regalar' : ''}, escríbenos por aquí y te ayudamos.`
                );
            }
            if (!firstName) {
                return formatWhatsAppText(
                    `Hola, ¿cómo estás? Te escribimos del equipo de Elena La Costurera, quedamos atentas por si tienes alguna duda sobre el taller. ¿Con quién tenemos el gusto?`
                );
            }
            return formatWhatsAppText(
                `${greeting}, ¿cómo estás? Quedamos atentas por aquí por si te quedó alguna duda sobre el taller *${p.course_name || 'Iniciación a la Costura'}*.\n\nCuéntanos en qué te podemos orientar.`
            );
        }

        // Step 2 (T+20h, último toque dentro de ventana 24h)
        const angle = isPostChristmas
            ? 'Partimos el *sábado 9 de enero* en grupos muy reducidos en Vitacura, y además tienes *6 meses de vigencia* para coordinar tus sábados con calma.'
            : 'Recuerda que al inscribirte queda el cupo reservado con *6 meses de vigencia* y te llega la confirmación al correo, así que no necesitas elegir los sábados hoy.';
        const cta = p.checkout_url
            ? `\n\nTe dejo nuevamente el enlace directo por si quieres inscribirte:\n${p.checkout_url}`
            : '\n\nSi deseas reservar, nos puedes dejar tu *nombre y correo* y te enviamos el enlace.';

        return formatWhatsAppText(`${greeting}, solo un recordatorio con cariño sobre *${p.course_name || 'Iniciación a la Costura'}*.\n\n${angle}${cta}`);
    }

    // Arreglos / Novias follow-up
    if (p.step === 1) {
        return formatWhatsAppText(
            `${greeting} ✨ Quedamos atentas con tu prenda para ayudarte a dejarla impecable. Recuerda que puedes venir con cita a nuestro atelier en Vitacura (evaluación sin costo) o pedir visita de *costurera a domicilio ($10.000)*.\n\n¿Te ayudo a revisar qué horarios tenemos disponibles?`
        );
    }
    return formatWhatsAppText(
        `${greeting}, solo pasábamos a recordarte que cuando gustes podemos agendar tu evaluación en el taller o a domicilio. Escríbenos por aquí el día que prefieras y coordinamos al instante.`
    );
}

export async function GET(request: Request) {
    const authHeader = request.headers.get('authorization');
    if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const now = new Date();
    const chileHour = getChileHour();
    const isBusinessHours = chileHour >= 9 && chileHour <= 20;

    try {
        const waToken = process.env.WHATSAPP_API_TOKEN;
        const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

        // 0. Cargar todas las tareas programadas (agent_role = 'marketing_seo', status = 'pending')
        const { data: allScheduled, error } = await supabase
            .from('ai_agent_tasks')
            .select('id, payload, created_at')
            .eq('agent_role', 'marketing_seo')
            .eq('status', 'pending')
            .order('created_at', { ascending: true })
            .limit(150);

        if (error) throw error;

        const adminTasks = (allScheduled || []).filter((t: any) => t.payload?.kind === 'admin_reminder');
        const scheduledTasks = (allScheduled || []).filter((t: any) => t.payload?.kind === 'crm_followup');

        // 0.1 Procesar recordatorios administrativos programados (ej. pagos críticos, facturas Vercel)
        let adminSentCount = 0;

        const dueAdminTasks = adminTasks.filter((t: any) => {
            const sched = t.payload?.scheduled_for;
            return sched && new Date(sched).getTime() <= now.getTime();
        });

        for (const aTask of dueAdminTasks) {
            const ap = aTask.payload || {};
            const results: string[] = [];

            // A) Envío por Correo
            if (ap.email) {
                const mailRes = await sendAdminReminderEmail({
                    to: ap.email,
                    recipientName: ap.recipient_name || 'Mario Cruz',
                    subject: ap.email_subject || 'Recordatorio Importante - Elena Atelier',
                    title: ap.title || 'Recordatorio de Pago Pendiente',
                    bodyLines: Array.isArray(ap.email_body_lines) ? ap.email_body_lines : [ap.whatsapp_text || 'Tienes un recordatorio pendiente.'],
                    ctaLabel: ap.cta_label,
                    ctaUrl: ap.cta_url,
                    badgeText: ap.badge_text || 'ALERTA DE FACTURACIÓN',
                });
                results.push(mailRes?.success ? 'email_ok' : `email_err:${String(mailRes?.error || '').slice(0, 60)}`);
            }

            // B) Envío por WhatsApp (Plantilla aprobada para garantizar entrega fuera de 24h + texto enriquecido si hay ventana abierta)
            if (ap.phone_number && waToken && waPhoneId) {
                const digits = String(ap.phone_number).replace(/\D/g, '');
                const toPhone = digits.startsWith('56') ? digits : digits.length === 9 ? `56${digits}` : `569${digits}`;

                // B1. Plantilla Meta aprobada (alerta_atencion_humana / alerta_pago_recibido) — entrega garantizada 24/7
                let tplOk = false;
                if (Array.isArray(ap.wa_template_params) && ap.wa_template_params.length >= 1) {
                    for (const lang of ['en', 'es_CL', 'es']) {
                        const tplRes = await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
                            method: 'POST',
                            headers: { Authorization: `Bearer ${waToken}`, 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                messaging_product: 'whatsapp',
                                to: toPhone,
                                type: 'template',
                                template: {
                                    name: ap.wa_template_name || 'alerta_pago_recibido',
                                    language: { code: lang },
                                    components: [{
                                        type: 'body',
                                        parameters: ap.wa_template_params.map((t: string) => ({ type: 'text', text: String(t) })),
                                    }],
                                },
                            }),
                        });
                        const tplData = await tplRes.json().catch(() => ({}));
                        if (tplRes.ok) {
                            tplOk = true;
                            results.push(`wa_tpl_ok(${lang})`);
                            break;
                        }
                        if (tplData?.error?.code === 132001 || tplData?.error?.error_subcode === 2494011) continue;
                        results.push(`wa_tpl_err:${tplData?.error?.code || tplRes.status}`);
                        break;
                    }
                }

                // B2. Mensaje de texto directo con el detalle completo y link clickeable
                if (ap.whatsapp_text) {
                    const txtRes = await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${waToken}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            messaging_product: 'whatsapp',
                            to: toPhone,
                            type: 'text',
                            text: { preview_url: true, body: formatWhatsAppText(ap.whatsapp_text) },
                        }),
                    });
                    if (txtRes.ok) {
                        results.push('wa_text_ok');
                    } else if (!tplOk) {
                        const txtErr = await txtRes.text();
                        results.push(`wa_text_err:${txtRes.status}:${txtErr.slice(0, 60)}`);
                    }
                }
            }

            const anySuccess = results.some((r) => r.includes('_ok'));
            await supabase
                .from('ai_agent_tasks')
                .update({
                    status: anySuccess ? 'completed' : 'failed',
                    result: { outcome: anySuccess ? 'sent' : 'failed', channels: results },
                    error_log: results.join(' | ').slice(0, 300),
                    processed_at: now.toISOString(),
                })
                .eq('id', aTask.id);
            if (anySuccess) adminSentCount++;
        }

        if (scheduledTasks.length === 0) {
            return NextResponse.json({ success: true, checked: 0, sent: 0, cancelled: 0, admin_sent: adminSentCount });
        }

        const dueTasks = scheduledTasks
            .filter((t: any) => {
                const sched = t.payload?.scheduled_for;
                return sched && new Date(sched).getTime() <= now.getTime();
            })
            .slice(0, 20);

        let sentCount = 0;
        let cancelledCount = 0;
        let deferredCount = 0;

        for (const task of dueTasks) {
            const p = task.payload as FollowUpPayload;

            // 1. Respetar estrictamente horario laboral chileno para WhatsApp (09:00–20:59)
            if (p.channel === 'whatsapp' && !isBusinessHours) {
                deferredCount++;
                continue;
            }

            // 2. Verificación anti-spam: ¿ya pagó el curso?
            if (p.funnel_type === 'curso' && p.lead_id) {
                const { data: leadRow } = await supabase
                    .from('course_leads')
                    .select('status')
                    .eq('id', p.lead_id)
                    .maybeSingle();
                if (leadRow?.status === 'pagado' || leadRow?.status === 'opt_out') {
                    await supabase
                        .from('ai_agent_tasks')
                        .update({ status: 'completed', result: { outcome: 'cancelled', reason: `skip_lead_${leadRow.status}` }, error_log: `skip_lead_${leadRow.status}`, processed_at: now.toISOString() })
                        .eq('id', task.id);
                    cancelledCount++;
                    continue;
                }
            }

            // 3. Verificación anti-spam: ¿chat pasó a humano o cliente ya respondió después del enrolamiento?
            if (p.chat_id) {
                const { data: chatRow } = await supabase
                    .from('crm_whatsapp_chats')
                    .select('session_status, last_interaction')
                    .eq('id', p.chat_id)
                    .maybeSingle();

                if (chatRow?.session_status === 'human_handoff') {
                    await supabase
                        .from('ai_agent_tasks')
                        .update({ status: 'completed', result: { outcome: 'cancelled', reason: 'skip_human_handoff' }, error_log: 'skip_human_handoff', processed_at: now.toISOString() })
                        .eq('id', task.id);
                    cancelledCount++;
                    continue;
                }

                if (
                    chatRow?.last_interaction &&
                    p.last_customer_interaction &&
                    new Date(chatRow.last_interaction).getTime() > new Date(p.last_customer_interaction).getTime() + 60000
                ) {
                    await supabase
                        .from('ai_agent_tasks')
                        .update({ status: 'completed', result: { outcome: 'cancelled', reason: 'skip_customer_replied' }, error_log: 'skip_customer_replied', processed_at: now.toISOString() })
                        .eq('id', task.id);
                    cancelledCount++;
                    continue;
                }
            }

            // 4. Verificación anti-spam para arreglos/novias: ¿ya agendó cita?
            if (p.funnel_type !== 'curso' && p.phone_number) {
                const suffix = p.phone_number.replace(/\D/g, '').slice(-9);
                if (suffix.length >= 8) {
                    const { data: recentCita } = await supabase
                        .from('agendamientos')
                        .select('id')
                        .ilike('celular', `%${suffix}`)
                        .neq('estado', 'cancelado')
                        .gte('created_at', p.last_customer_interaction)
                        .limit(1);
                    if (recentCita && recentCita.length > 0) {
                        await supabase
                            .from('ai_agent_tasks')
                            .update({ status: 'completed', result: { outcome: 'cancelled', reason: 'skip_already_booked' }, error_log: 'skip_already_booked', processed_at: now.toISOString() })
                            .eq('id', task.id);
                        cancelledCount++;
                        continue;
                    }
                }
            }

            // 5. Ejecutar envío por canal correspondiente
            if (p.channel === 'whatsapp') {
                // Respetar estrictamente ventana gratuita de 24h de Meta (cap 23.5h)
                const hoursSinceInteraction =
                    (now.getTime() - new Date(p.last_customer_interaction).getTime()) / (60 * 60 * 1000);
                if (hoursSinceInteraction >= 23.5) {
                    await supabase
                        .from('ai_agent_tasks')
                        .update({ status: 'completed', result: { outcome: 'cancelled', reason: 'skip_meta_24h_window_expired' }, error_log: 'skip_meta_24h_window_expired', processed_at: now.toISOString() })
                        .eq('id', task.id);
                    cancelledCount++;
                    continue;
                }

                if (!waToken || !waPhoneId || !p.phone_number) {
                    await supabase
                        .from('ai_agent_tasks')
                        .update({ status: 'failed', error_log: 'missing_whatsapp_credentials_or_phone', processed_at: now.toISOString() })
                        .eq('id', task.id);
                    continue;
                }

                const cleanPhone = p.phone_number.replace(/\D/g, '');
                const toPhone = cleanPhone.startsWith('56') ? cleanPhone : `56${cleanPhone}`;
                const textBody = buildWhatsAppFollowUpMessage(p);

                const waRes = await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${waToken}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        messaging_product: 'whatsapp',
                        to: toPhone,
                        type: 'text',
                        text: { body: textBody },
                    }),
                });

                if (waRes.ok) {
                    sentCount++;
                    if (p.chat_id) {
                        await supabase.from('crm_whatsapp_messages').insert([{
                            chat_id: p.chat_id,
                            sender_type: 'bot',
                            message_type: 'text',
                            content: textBody,
                        }]);
                    }
                    if (p.lead_id) {
                        await supabase
                            .from('course_leads')
                            .update({ status: `followup_${p.step}`, updated_at: now.toISOString() })
                            .eq('id', p.lead_id)
                            .neq('status', 'pagado');
                    }
                    await supabase
                        .from('ai_agent_tasks')
                        .update({ status: 'completed', error_log: `sent_whatsapp_step_${p.step}`, processed_at: now.toISOString() })
                        .eq('id', task.id);
                } else {
                    const errTxt = await waRes.text();
                    await supabase
                        .from('ai_agent_tasks')
                        .update({ status: 'failed', error_log: `wa_error_${waRes.status}: ${errTxt.slice(0, 200)}`, processed_at: now.toISOString() })
                        .eq('id', task.id);
                }
            } else if (p.channel === 'email' && p.email) {
                const emailRes = await sendCourseProposalEmail({
                    to: p.email,
                    name: p.full_name || 'Amiga',
                    courseName: p.course_name || 'Iniciación a la Costura',
                    modalidad: p.modalidad || 1,
                    price: p.price || (p.modalidad === 2 ? 110000 : 70000),
                    checkoutUrl:
                        p.checkout_url ||
                        'https://www.elenalacosturera.cl/cursos/inscripcion?curso=iniciacion&utm_source=email_followup&utm_medium=crm',
                    isGift: Boolean(p.is_gift),
                    followUpStep: p.step >= 4 ? 4 : 3,
                });

                if (emailRes?.success) {
                    sentCount++;
                    if (p.lead_id) {
                        await supabase
                            .from('course_leads')
                            .update({ status: `followup_${p.step}`, updated_at: now.toISOString() })
                            .eq('id', p.lead_id)
                            .neq('status', 'pagado');
                    }
                    await supabase
                        .from('ai_agent_tasks')
                        .update({ status: 'completed', error_log: `sent_email_step_${p.step}`, processed_at: now.toISOString() })
                        .eq('id', task.id);
                } else {
                    await supabase
                        .from('ai_agent_tasks')
                        .update({ status: 'failed', error_log: `email_error: ${String(emailRes?.error || 'unknown').slice(0, 200)}`, processed_at: now.toISOString() })
                        .eq('id', task.id);
                }
            }
        }

        return NextResponse.json({
            success: true,
            checked: dueTasks.length,
            sent: sentCount,
            cancelled: cancelledCount,
            deferred: deferredCount,
            admin_sent: adminSentCount,
        });
    } catch (err: any) {
        console.error('[Cron FollowUps] Error:', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
