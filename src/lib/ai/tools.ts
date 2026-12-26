import { consultar_disponibilidad, agendar_visita } from '@/lib/agenda';
import { createClient } from '@supabase/supabase-js';
import { sendCourseProposalEmail } from '@/lib/email';
import { saveClientMemory } from '@/lib/ai/rag';
import { scheduleCourseFollowUpSequence, cancelPendingFollowUps } from '@/lib/followups';

const getSupabaseAdmin = () =>
    createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

export const SYSTEM_PROMPT_ELENA_ATELIER = `
Eres la Asistente Virtual Inteligente de "Elena Atelier", un taller exclusivo de alta costura, vestidos de fiesta, novias, sastrería fina, arreglos de prendas y cursos presenciales de costura en Vitacura.
`;

/**
 * Esquema estricto de herramientas (Function Calling) para DeepSeek
 */
export const ATELIER_TOOLS = [
    {
        type: 'function',
        function: {
            name: 'consultar_disponibilidad',
            description: 'Utilizar esta herramienta obligatoriamente cada vez que un cliente pregunte por disponibilidad de horas o agenda para citas (en taller o a domicilio).',
            parameters: {
                type: 'object',
                properties: {
                    fecha: {
                        type: 'string',
                        description: 'Fecha a consultar en formato YYYY-MM-DD.',
                    },
                    modalidad: {
                        type: 'string',
                        enum: ['taller', 'domicilio'],
                        description: 'Modalidad de atención: "taller" para atención presencial en Atelier Vitacura, o "domicilio" si el cliente solicita visita a su casa/departamento.',
                    },
                },
                required: ['fecha'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
    {
        type: 'function',
        function: {
            name: 'agendar_visita',
            description: 'Utilizar para agendar una cita presencial en el taller o una visita a domicilio cuando el cliente haya confirmado la fecha, hora, modalidad y sus datos.',
            parameters: {
                type: 'object',
                properties: {
                    nombre: {
                        type: 'string',
                        description: 'Solo el primer nombre del cliente.',
                    },
                    apellido: {
                        type: 'string',
                        description: 'Solo el apellido del cliente.',
                    },
                    correo: {
                        type: 'string',
                        description: 'Correo electrónico del cliente.',
                    },
                    fecha: {
                        type: 'string',
                        description: 'Fecha seleccionada YYYY-MM-DD.',
                    },
                    hora: {
                        type: 'string',
                        description: 'Hora seleccionada HH:MM. Para domicilio usar bloques espaciados (11:00, 14:30 o 17:00 de Lunes a Viernes).',
                    },
                    modalidad: {
                        type: 'string',
                        enum: ['taller', 'domicilio'],
                        description: 'Modalidad de la visita: "taller" para cita en Vitacura, o "domicilio" para visita técnica de costurera a domicilio ($10.000 promocional).',
                    },
                    direccion: {
                        type: 'string',
                        description: 'Calle, número y número de depto/casa del cliente. OBLIGATORIO si modalidad es domicilio.',
                    },
                    comuna: {
                        type: 'string',
                        description: 'Comuna del domicilio (ej: Vitacura, Las Condes, Lo Barnechea, Providencia, La Reina).',
                    },
                    tipo_servicio: {
                        type: 'string',
                        description: 'Motivo de la visita inferido del chat (novia, fiesta, arreglo, entalle, sastrería, etc. Para inscripciones a cursos usar registrar_interesado_curso).',
                    },
                    notas: {
                        type: 'string',
                        description: 'Detalle conciso de la prenda y arreglo que necesita el cliente (ej: Vestido de fiesta: ajuste busto y basta; 2 trajes para entallar).',
                    },
                },
                required: ['nombre', 'apellido', 'correo', 'fecha', 'hora', 'tipo_servicio', 'modalidad'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
    {
        type: 'function',
        function: {
            name: 'solicitar_asistencia_humana',
            description: 'Utilizar esta herramienta INMEDIATAMENTE si el cliente tiene un reclamo, pide hablar con un humano, solicita alta costura, o pide que le contactemos/hablemos más tarde (ej. "escríbeme en 5 min").',
            parameters: {
                type: 'object',
                properties: {
                    motivo: {
                        type: 'string',
                        description: 'Breve resumen de por qué se requiere intervención humana (ej: Reclamo por cierre malo, Cliente pide que lo contactemos en 5 minutos).',
                    },
                    urgencia: {
                        type: 'string',
                        enum: ['normal', 'alta'],
                        description: 'Nivel de urgencia. Alta para reclamos. Normal para contactar más tarde o dudas.',
                    },
                },
                required: ['motivo', 'urgencia'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
    {
        type: 'function',
        function: {
            name: 'programar_seguimiento_automatico',
            description: 'Utilizar cuando el cliente te pida que le hables o contactes más tarde en un tiempo determinado (ej: "escríbeme en 5 min", "háblame en 2 horas").',
            parameters: {
                type: 'object',
                properties: {
                    minutos: {
                        type: 'number',
                        description: 'Cantidad de minutos a esperar antes de enviar el recordatorio. (Ej: 5 para 5 min, 60 para 1 hora, 1440 para mañana).',
                    },
                    motivo: {
                        type: 'string',
                        description: 'Contexto interno para recordar de qué estabas hablando con el cliente.',
                    },
                },
                required: ['minutos', 'motivo'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
    {
        type: 'function',
        function: {
            name: 'registrar_interesado_curso',
            description: 'OBLIGATORIO usar esta herramienta en cuanto un cliente interesado en cursos entregue su nombre y/o correo electrónico (o elija modalidad/lista de espera). Guarda al interesado en course_leads y CRM, envía el correo de ficha/propuesta si hay email, genera el enlace personalizado de pago 1-clic prellenado y activa el seguimiento automático.',
            parameters: {
                type: 'object',
                properties: {
                    nombre: {
                        type: 'string',
                        description: 'Nombre completo (o nombre) del interesado. Si aún no lo entregó, pasar string vacío "".',
                    },
                    correo: {
                        type: 'string',
                        description: 'Correo electrónico del interesado (ej: carolina@gmail.com). Si aún no lo entregó, pasar string vacío "".',
                    },
                    curso_id: {
                        type: 'string',
                        enum: ['iniciacion', 'asesoria', 'confeccion', 'arreglos', 'patronaje', 'pack'],
                        description: 'Identificador del curso de interés (usar "iniciacion" por defecto para Iniciación a la Costura).',
                    },
                    modalidad: {
                        type: 'number',
                        enum: [1, 2],
                        description: '1 para Individual ($70.000) o 2 para Pack Madre e Hija / 2 estudiantes ($110.000).',
                    },
                    es_regalo: {
                        type: 'boolean',
                        description: 'true si lo busca para regalar (Navidad, cumpleaños, experiencia Madre e Hija); false si es para uso propio.',
                    },
                    notas: {
                        type: 'string',
                        description: 'Contexto breve útil para seguimiento: para quién es, edad/nivel, preferencia de horario o consulta específica.',
                    },
                },
                required: ['nombre', 'correo', 'curso_id', 'modalidad', 'es_regalo'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
    {
        type: 'function',
        function: {
            name: 'cancelar_cita',
            description: 'Utilizar OBLIGATORIAMENTE cuando un cliente con cita agendada avise que no podrá asistir o desea cancelar/liberar su hora. Libera la hora real en la base de datos.',
            parameters: {
                type: 'object',
                properties: {
                    motivo: {
                        type: 'string',
                        description: 'Motivo breve de la cancelación indicado por el cliente.',
                    },
                },
                required: ['motivo'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
    {
        type: 'function',
        function: {
            name: 'guardar_memoria_cliente',
            description: 'Guarda un dato relevante y duradero sobre las preferencias del cliente (ej: comuna donde vive, hija en 2° Medio que sueña con diseñar, horario preferido, prenda recurrente) para recordarlo en futuras conversaciones.',
            parameters: {
                type: 'object',
                properties: {
                    memoria: {
                        type: 'string',
                        description: 'Dato conciso y útil a recordar del cliente (máx 150 caracteres).',
                    },
                },
                required: ['memoria'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
];

const COURSE_CATALOG_META: Record<string, { name: string; price: number; duoPrice?: number; openForPayment: boolean }> = {
    iniciacion: { name: 'Iniciación a la Costura', price: 70000, duoPrice: 110000, openForPayment: true },
    asesoria: { name: 'Asesoría Personalizada (1 hora)', price: 70000, openForPayment: true },
    confeccion: { name: 'Costura & Confección', price: 105000, openForPayment: false },
    arreglos: { name: 'Arreglos & Sastrería', price: 80000, openForPayment: false },
    patronaje: { name: 'Patronaje & Diseño', price: 120000, openForPayment: false },
    pack: { name: 'Pack Formación Completa', price: 1146000, openForPayment: false },
};

/**
 * Ejecutor de herramientas locales según la solicitud del LLM
 */
export async function executeAtelierTool(name: string, args: any, extraData?: any) {
    console.log(`Ejecutando herramienta ${name} con argumentos:`, args);
    try {
        if (name === 'solicitar_asistencia_humana') {
            return JSON.stringify({ status: 'handoff_triggered', action: 'Transfiere el chat cordialmente indicando que un asesor tomará el caso.' });
        }
        if (name === 'consultar_disponibilidad') {
            const modalidad = args.modalidad || 'taller';
            const resultado = await consultar_disponibilidad(args.fecha, modalidad);
            return JSON.stringify({ status: 'success', disponibilidad: resultado });
        }
        if (name === 'agendar_visita') {
            const nombre = args.nombre || '';
            const apellido = args.apellido || '';
            const celular = extraData?.celular || '';
            const correo = args.correo || '';
            const fecha_hora = `${args.fecha}T${args.hora}:00`;
            const modalidad = args.modalidad || 'taller';
            const direccion = args.direccion || '';
            const comuna = args.comuna || '';
            const detalleFinal = [args.tipo_servicio, args.notas].filter(Boolean).join(' - ') || 'Cita general';
            const resultado = await agendar_visita(
                nombre, 
                apellido, 
                celular, 
                correo, 
                fecha_hora, 
                'whatsapp',
                undefined,
                detalleFinal,
                modalidad,
                direccion,
                comuna
            );
            if (resultado.includes('error interno') || resultado.includes('Lo siento') || resultado.includes('no atiende') || resultado.includes('exclusivamente de Lunes')) {
                return JSON.stringify({ status: 'error', reason: resultado });
            }
            // Cancelar cualquier seguimiento pendiente porque ya agendó
            await cancelPendingFollowUps({
                chatId: extraData?.chatId,
                phoneNumber: celular,
                reason: 'converted_appointment_booked',
            });
            return JSON.stringify({ status: 'success', reserva: resultado });
        }
        if (name === 'registrar_interesado_curso') {
            const supabase = getSupabaseAdmin();
            const phone = String(extraData?.celular || '').replace(/\D/g, '');
            const chatId = extraData?.chatId || null;
            const origenMarketing = String(extraData?.origenMarketing || '');
            const isMetaAd = origenMarketing.startsWith('meta_') || Boolean(extraData?.fromMetaAd);

            const courseId = COURSE_CATALOG_META[args.curso_id] ? args.curso_id : 'iniciacion';
            const meta = COURSE_CATALOG_META[courseId];
            const modalidad: 1 | 2 = args.modalidad === 2 && courseId === 'iniciacion' ? 2 : 1;
            const finalPrice = modalidad === 2 && meta.duoPrice ? meta.duoPrice : meta.price;
            const fullName = String(args.nombre || '').trim() || extraData?.existingName || 'Interesada WhatsApp';
            const email = String(args.correo || '').trim().toLowerCase() || extraData?.existingEmail || '';
            const isGift = Boolean(args.es_regalo);
            const notas = String(args.notas || '').trim();

            const courseLabel =
                courseId === 'iniciacion' && modalidad === 2
                    ? `${meta.name} (2 Estudiantes)`
                    : meta.name;

            // 1. Upsert into global customers table (preserving existing records)
            let customerId: string | null = null;
            try {
                const phoneSuffix = phone.slice(-9);
                let existingCust: any = null;
                if (email) {
                    const { data } = await supabase.from('customers').select('id, full_name, email, phone').eq('email', email).maybeSingle();
                    existingCust = data;
                }
                if (!existingCust && phoneSuffix.length >= 8) {
                    const { data } = await supabase.from('customers').select('id, full_name, email, phone').ilike('phone', `%${phoneSuffix}`).limit(1);
                    existingCust = data?.[0] || null;
                }

                if (existingCust?.id) {
                    customerId = existingCust.id;
                    const updates: Record<string, any> = {};
                    if (fullName && fullName !== 'Interesada WhatsApp' && (!existingCust.full_name || existingCust.full_name === 'Cliente')) {
                        updates.full_name = fullName;
                    }
                    if (email && !existingCust.email) updates.email = email;
                    if (phone && !existingCust.phone) updates.phone = phone;
                    updates.style_preference = `Interesada en curso: ${courseLabel}`;
                    if (Object.keys(updates).length > 0) {
                        await supabase.from('customers').update(updates).eq('id', customerId);
                    }
                } else if (fullName !== 'Interesada WhatsApp' || email || phone) {
                    const { data: created } = await supabase
                        .from('customers')
                        .insert([{
                            full_name: fullName,
                            email: email || null,
                            phone: phone || null,
                            style_preference: `Interesada en curso: ${courseLabel}`,
                            utm_source: isMetaAd ? 'meta' : 'whatsapp_bot',
                            utm_medium: isMetaAd ? 'paid_social' : 'chat',
                            utm_campaign: isMetaAd ? 'verano_iniciacion' : 'cursos_iniciacion',
                        }])
                        .select('id')
                        .single();
                    customerId = created?.id || null;
                }

                if (chatId && customerId) {
                    await supabase
                        .from('crm_whatsapp_chats')
                        .update({ customer_id: customerId, lead_score: email ? 85 : 65 })
                        .eq('id', chatId);
                }
            } catch (custErr) {
                console.error('[registrar_interesado_curso] Error syncing customers:', custErr);
            }

            // 2. Upsert into course_leads (avoid duplicates for same phone/email & course)
            const msgParts = [
                courseId === 'iniciacion'
                    ? `[Modalidad: ${modalidad === 2 ? '2 Estudiantes ($110.000)' : '1 Estudiante ($70.000)'}]`
                    : `[Curso: ${meta.name}]`,
                isGift ? '[Regalo / Gift Pass]' : '[Uso propio]',
                notas ? notas : '',
            ].filter(Boolean);
            const composedMessage = msgParts.join(' · ');

            let leadId: string | null = null;
            const phoneSuffix = phone.slice(-9);
            let existingLead: any = null;
            if (phoneSuffix.length >= 8) {
                const { data: foundLeads } = await supabase
                    .from('course_leads')
                    .select('id, status')
                    .ilike('phone', `%${phoneSuffix}`)
                    .eq('course_id', courseId)
                    .neq('status', 'pagado')
                    .order('created_at', { ascending: false })
                    .limit(1);
                existingLead = foundLeads?.[0] || null;
            }

            if (existingLead?.id) {
                leadId = existingLead.id;
                await supabase
                    .from('course_leads')
                    .update({
                        full_name: fullName,
                        email: email || undefined,
                        phone: phone || undefined,
                        course_name: courseLabel,
                        message: composedMessage,
                        status: meta.openForPayment ? (email ? 'qualified' : 'interested') : 'waitlist',
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', leadId);
            } else {
                const { data: insertedLead } = await supabase
                    .from('course_leads')
                    .insert([{
                        full_name: fullName,
                        email: email || '',
                        phone: phone || '',
                        course_id: courseId,
                        course_name: courseLabel,
                        current_level: 'none',
                        message: composedMessage,
                        status: meta.openForPayment ? (email ? 'qualified' : 'interested') : 'waitlist',
                        source: isMetaAd ? 'whatsapp_meta_ad' : 'whatsapp_bot',
                    }])
                    .select('id')
                    .single();
                leadId = insertedLead?.id || null;
            }

            // 3. Build 1-click prefilled checkout URL (jumps straight to Webpay Step 2 when lead_id + name + email exist)
            const urlParams = new URLSearchParams();
            urlParams.set('curso', courseId);
            if (courseId === 'iniciacion') urlParams.set('modalidad', String(modalidad));
            if (leadId) urlParams.set('lead_id', leadId);
            if (fullName && fullName !== 'Interesada WhatsApp') urlParams.set('nombre', fullName);
            if (email) urlParams.set('email', email);
            if (phone) urlParams.set('telefono', phone);
            urlParams.set('utm_source', isMetaAd ? 'meta' : 'whatsapp_bot');
            urlParams.set('utm_medium', isMetaAd ? 'paid_social' : 'chat');
            urlParams.set('utm_campaign', isMetaAd ? 'verano_iniciacion' : `cursos_${courseId}`);

            const checkoutUrl = `https://www.elenalacosturera.cl/cursos/inscripcion?${urlParams.toString()}`;

            // 4. Send Luxury Proposal Email immediately if email was captured and course is open for payment
            let emailSent = false;
            if (email && email.includes('@') && meta.openForPayment) {
                const mailRes = await sendCourseProposalEmail({
                    to: email,
                    name: fullName,
                    courseName: courseLabel,
                    modalidad,
                    price: finalPrice,
                    checkoutUrl,
                    isGift,
                    followUpStep: 0,
                });
                emailSent = Boolean(mailRes?.success);
            }

            // 5. Schedule automated omnichannel follow-up cadence (WhatsApp T+2.5h, T+20h + Email T+48h, T+7d)
            if (meta.openForPayment) {
                await scheduleCourseFollowUpSequence({
                    chatId,
                    leadId,
                    phoneNumber: phone || null,
                    email: email || null,
                    fullName: fullName !== 'Interesada WhatsApp' ? fullName : null,
                    courseId,
                    courseName: courseLabel,
                    modalidad,
                    price: finalPrice,
                    checkoutUrl,
                    isGift,
                    contextSummary: notas,
                });
            }

            return JSON.stringify({
                status: 'success',
                lead_id: leadId,
                curso: courseLabel,
                modalidad,
                precio_clp: finalPrice,
                disponible_para_pago: meta.openForPayment,
                correo_enviado: emailSent,
                enlace_personalizado_1_clic: meta.openForPayment ? checkoutUrl : null,
                instruccion: meta.openForPayment
                    ? (emailSent
                        ? 'Lead guardado y correo de resumen enviado con éxito. Confirma de forma cálida y natural usando su nombre, avísale que ya le llegó el detalle a su correo y entrégale el enlace_personalizado_1_clic para cuando quiera completar el pago por Webpay.'
                        : 'Lead guardado con éxito. Entrega el enlace_personalizado_1_clic de forma sencilla y cercana; si aún falta su correo, ofrécele enviárselo por email para que tenga el detalle del curso a mano (sin mencionar "Pase de Regalo digital").')
                    : 'Lead registrado exitosamente en la Lista de Espera Prioritaria. Confirma que le avisaremos apenas abramos cupos para ese programa y sugiere Iniciación a la Costura si desea comenzar ya.',
            });
        }
        if (name === 'cancelar_cita') {
            const supabase = getSupabaseAdmin();
            const phone = String(extraData?.celular || '').replace(/\D/g, '');
            const suffix = phone.slice(-9);
            if (suffix.length < 8) {
                return JSON.stringify({ status: 'error', reason: 'No se pudo identificar el teléfono del cliente para cancelar la cita.' });
            }

            const { data: citas } = await supabase
                .from('agendamientos')
                .select('id, nombre, apellido, fecha_hora, notas')
                .ilike('celular', `%${suffix}`)
                .neq('estado', 'cancelado')
                .gte('fecha_hora', new Date(Date.now() - 2 * 60 * 60000).toISOString())
                .order('fecha_hora', { ascending: true })
                .limit(1);

            if (!citas || citas.length === 0) {
                return JSON.stringify({ status: 'not_found', message: 'No se encontraron citas activas próximas para este número.' });
            }

            const cita = citas[0];
            const nuevaNota = [cita.notas, `[Cancelada por cliente vía WhatsApp: ${args.motivo || 'Sin motivo'}]`].filter(Boolean).join(' | ');
            await supabase
                .from('agendamientos')
                .update({ estado: 'cancelado', notas: nuevaNota })
                .eq('id', cita.id);

            await cancelPendingFollowUps({
                chatId: extraData?.chatId,
                phoneNumber: phone,
                reason: 'appointment_cancelled_by_client',
            });

            const fechaLegible = new Intl.DateTimeFormat('es-CL', {
                timeZone: 'America/Santiago',
                dateStyle: 'full',
                timeStyle: 'short',
            }).format(new Date(cita.fecha_hora));

            return JSON.stringify({
                status: 'success',
                cita_cancelada: fechaLegible,
                cliente: `${cita.nombre || ''} ${cita.apellido || ''}`.trim(),
                message: `Hora del ${fechaLegible} liberada correctamente en la agenda.`,
            });
        }
        if (name === 'guardar_memoria_cliente') {
            const phone = String(extraData?.celular || '');
            if (phone && args.memoria) {
                await saveClientMemory(phone, String(args.memoria).slice(0, 200));
                return JSON.stringify({ status: 'success', saved: true });
            }
            return JSON.stringify({ status: 'skipped' });
        }
        return JSON.stringify({ error: `Herramienta ${name} no encontrada` });
    } catch (err: any) {
        console.error(`Error al ejecutar herramienta ${name}:`, err);
        return JSON.stringify({ error: err.message || 'Error al ejecutar la acción' });
    }
}
