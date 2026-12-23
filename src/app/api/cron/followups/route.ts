import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sendCourseProposalEmail } from '@/lib/email';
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
                    `${greeting} ✨ Pasábamos a saber si pudiste revisar el resumen y tu enlace de inscripción para *${p.course_name || 'Iniciación a la Costura'}*.\n\nSi te quedó alguna duda sobre los bloques de los sábados${p.is_gift ? ' o el Pase de Regalo digital' : ''}, cuéntanos y te ayudamos ahora mismo.`
                );
            }
            return formatWhatsAppText(
                `${greeting} ✨ Quedamos atentas por si te gustaría asegurar tu cupo en *${p.course_name || 'Iniciación a la Costura'}* (Individual *$70.000* o Pack 2 personas *$110.000*, ahorro de $30.000).\n\nSi nos compartes tu *nombre y correo*, te enviamos la ficha del programa y tu enlace de pago listo en 1 clic.`
            );
        }

        // Step 2 (T+20h, último toque dentro de ventana 24h)
        const angle = isPostChristmas
            ? 'Nuestros grupos de sábado son muy reducidos y tu inscripción tiene *6 meses de vigencia* para coordinar tus fechas con calma.'
            : 'Recuerda que al inscribirte recibes al instante el *Pase de Regalo digital* con *6 meses de vigencia*, así que no necesitas elegir los sábados hoy.';
        const cta = p.checkout_url
            ? `\n\nAquí tienes nuevamente tu enlace directo para finalizar cuando gustes:\n${p.checkout_url}`
            : '\n\nSi deseas reservar, respóndenos con tu *nombre y correo* y te dejamos todo listo en 1 minuto.';

        return formatWhatsAppText(`${greeting}, un último recordatorio con mucho cariño sobre *${p.course_name || 'Iniciación a la Costura'}*.\n\n${angle}${cta}`);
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
        const { data: scheduledTasks, error } = await supabase
            .from('ai_agent_tasks')
            .select('id, payload, created_at')
            .eq('agent_role', 'crm_followup')
            .eq('status', 'scheduled')
            .order('created_at', { ascending: true })
            .limit(100);

        if (error) throw error;
        if (!scheduledTasks || scheduledTasks.length === 0) {
            return NextResponse.json({ success: true, checked: 0, sent: 0, cancelled: 0 });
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

        const waToken = process.env.WHATSAPP_API_TOKEN;
        const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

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
                        .update({ status: 'cancelled', error_log: `skip_lead_${leadRow.status}`, processed_at: now.toISOString() })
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
                        .update({ status: 'cancelled', error_log: 'skip_human_handoff', processed_at: now.toISOString() })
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
                        .update({ status: 'cancelled', error_log: 'skip_customer_replied', processed_at: now.toISOString() })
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
                            .update({ status: 'cancelled', error_log: 'skip_already_booked', processed_at: now.toISOString() })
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
                        .update({ status: 'cancelled', error_log: 'skip_meta_24h_window_expired', processed_at: now.toISOString() })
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
        });
    } catch (err: any) {
        console.error('[Cron FollowUps] Error:', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
