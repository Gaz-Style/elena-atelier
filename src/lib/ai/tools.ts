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

export function isPlaceholderEmail(email?: string | null): boolean {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean || !clean.includes('@')) return true;
    return clean.endsWith('@cliente.elenalacosturera.cl');
}

export function buildWhatsAppPlaceholderEmail(phone: string): string {
    const digits = String(phone || '').replace(/\D/g, '') || `anon${Date.now()}`;
    return `wa.${digits}@cliente.elenalacosturera.cl`;
}

const SUSPICIOUS_BUSINESS_OR_JUNK_NAME =
    /\b(cer[aá]mica|mariscos|congelados|spa|ltda|s\.a\.|tienda|store|shop|boutique|estudio|studio|atelier|comercial|chile|servicios|distribuidora|ventas?|importadora|confecciones|sastrer[ií]a|peluquer[ií]a|inmobiliaria|arquitectura|consultora|producciones|eventos|dise[ñn]o|oficial)\b/i;

export function isGenericCustomerName(name?: string | null): boolean {
    const clean = String(name || '').trim();
    if (!clean || clean.length < 2) return true;
    if (/^(cliente|interesad[ao]|prospecto|usuario|desconocid[ao]|lead)(\s+(whatsapp|atelier|curso))?$/i.test(clean)) return true;
    if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(clean)) return true;
    if (/\.\.|__|[@#$%^&*+=<>~`|\\/]/.test(clean)) return true;
    if (SUSPICIOUS_BUSINESS_OR_JUNK_NAME.test(clean)) return true;
    // Must contain at least 2 real letters
    const lettersOnly = clean.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/g, '');
    if (lettersOnly.length < 2) return true;
    return false;
}

export function sanitizePersonName(name?: string | null): string {
    const clean = String(name || '')
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (isGenericCustomerName(clean)) return '';
    return clean;
}

export function normalizeRealEmail(email?: string | null): string {
    const clean = String(email || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || isPlaceholderEmail(clean)) {
        return '';
    }
    return clean;
}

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
            description: 'Utilizar SOLO cuando el cliente YA entregó explícitamente su nombre, apellido y correo electrónico real (y dirección + comuna si es domicilio) y confirmó fecha y hora. NUNCA llamar con campos vacíos ni confirmar la cita antes de recibir status="success".',
            parameters: {
                type: 'object',
                properties: {
                    nombre: {
                        type: 'string',
                        description: 'Primer nombre real del cliente entregado en la conversación (NUNCA vacío ni apodo de WhatsApp).',
                    },
                    apellido: {
                        type: 'string',
                        description: 'Apellido real del cliente entregado en la conversación (OBLIGATORIO, NUNCA vacío).',
                    },
                    correo: {
                        type: 'string',
                        description: 'Correo electrónico real del cliente (OBLIGATORIO, ej: nombre@gmail.com, NUNCA vacío).',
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
                        description: 'Motivo de la visita inferido del chat (novia, fiesta, arreglo, entalle, sastrería, o "Visita Taller · Curso Iniciación" cuando quiera conocer el espacio donde se dictan las clases).',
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
            description: 'Utilizar esta herramienta INMEDIATAMENTE si: (1) el cliente pregunta si su prenda alcanza a estar lista para una fecha concreta o pide confirmar plazo de entrega (ej. "lo necesito para el jueves", "¿me lo entregan el 31?"), (2) consulta cuándo estará lista una prenda ya ingresada al taller, (3) pide algo fuera del catálogo estándar (clases avanzadas, Overlock, alta costura a medida), o (4) tiene un reclamo o pide hablar con un humano.',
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
            name: 'guardar_datos_lead',
            description: 'OBLIGATORIO llamar esta herramienta INMEDIATAMENTE en cuanto el cliente diga su nombre, comparta su correo, o cuente qué servicio, prenda o curso busca (incluso si aún NO entrega su correo ni agenda). Guarda y actualiza el lead en customers, vincula el chat y, si es de cursos/talleres/asesoría, también lo registra en course_leads SIN enviar correos ni links de pago todavía.',
            parameters: {
                type: 'object',
                properties: {
                    nombre: {
                        type: 'string',
                        description: 'Nombre del cliente (o nombre y apellido si lo dio). Pasar "" si aún no lo dijo.',
                    },
                    correo: {
                        type: 'string',
                        description: 'Correo electrónico real si el cliente lo compartió. Pasar "" si aún no lo dijo.',
                    },
                    categoria: {
                        type: 'string',
                        enum: ['curso', 'asesoria', 'arreglo', 'confeccion', 'novia', 'domicilio', 'otro'],
                        description: 'Tipo de interés principal del cliente.',
                    },
                    curso_id: {
                        type: 'string',
                        enum: ['', 'iniciacion', 'asesoria', 'confeccion', 'arreglos', 'patronaje', 'pack'],
                        description: 'ID del curso si aplica ("" si no es sobre cursos).',
                    },
                    modalidad: {
                        type: 'number',
                        enum: [0, 1, 2],
                        description: '0 si aún no define, 1 para individual, 2 para dúo / 2 personas.',
                    },
                    interes_resumen: {
                        type: 'string',
                        description: 'Resumen conciso de lo que busca, sus dudas, horario preferido o prenda (máx 200 caracteres).',
                    },
                },
                required: ['nombre', 'correo', 'categoria', 'curso_id', 'modalidad', 'interes_resumen'],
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

const CATEGORY_LABELS: Record<string, string> = {
    curso: 'Interesada en curso',
    asesoria: 'Interesada en Asesoría Personalizada',
    arreglo: 'Consulta arreglos',
    confeccion: 'Confección a medida',
    novia: 'Vestido de Novia',
    domicilio: 'Costurera a domicilio',
    otro: 'Consulta Atelier',
};

export interface UpsertLeadParams {
    phone: string;
    chatId?: string | null;
    nombre?: string;
    correo?: string;
    categoria: 'curso' | 'asesoria' | 'arreglo' | 'confeccion' | 'novia' | 'domicilio' | 'otro';
    cursoId?: string;
    modalidad?: 0 | 1 | 2;
    interesResumen?: string;
    origenMarketing?: string;
    fromMetaAd?: boolean;
    whatsappProfileName?: string;
}

/**
 * Helper unificado y resiliente para guardar/actualizar leads desde WhatsApp
 * en `customers`, `crm_whatsapp_chats` y (cuando aplica) `course_leads`.
 * Respeta las restricciones NOT NULL + UNIQUE de `customers.email` usando un
 * placeholder único `@cliente.elenalacosturera.cl` mientras no exista correo real.
 */
export async function upsertWhatsAppLead(params: UpsertLeadParams): Promise<{
    customerId: string | null;
    leadId: string | null;
    savedName: string;
    savedEmail: string;
    leadScore: number;
}> {
    const supabase = getSupabaseAdmin();
    const phone = String(params.phone || '').replace(/\D/g, '');
    const phoneSuffix = phone.slice(-9);
    const chatId = params.chatId || null;
    const origenMarketing = String(params.origenMarketing || '');
    const isMetaAd = origenMarketing.toLowerCase().startsWith('meta_') || Boolean(params.fromMetaAd);

    const rawName = String(params.nombre || '').trim();
    const validName = !isGenericCustomerName(rawName) ? rawName : '';
    const realEmail = normalizeRealEmail(params.correo);
    const resumen = String(params.interesResumen || '').trim().slice(0, 220);

    const isCourseCategory =
        params.categoria === 'curso' ||
        params.categoria === 'asesoria' ||
        Boolean(params.cursoId && COURSE_CATALOG_META[params.cursoId]);

    const resolvedCourseId =
        params.cursoId && COURSE_CATALOG_META[params.cursoId]
            ? params.cursoId
            : params.categoria === 'asesoria'
                ? 'asesoria'
                : 'iniciacion';
    const courseMeta = COURSE_CATALOG_META[resolvedCourseId];
    const modalidad: 0 | 1 | 2 = params.modalidad === 2 ? 2 : params.modalidad === 1 ? 1 : 0;
    const courseLabel =
        resolvedCourseId === 'iniciacion' && modalidad === 2
            ? `${courseMeta.name} (2 Estudiantes)`
            : courseMeta.name;

    const stylePreference = isCourseCategory
        ? `Interesada en curso: ${courseLabel}${resumen ? ` · ${resumen}` : ''}`.slice(0, 250)
        : `${CATEGORY_LABELS[params.categoria] || 'Consulta Atelier'}${resumen ? `: ${resumen}` : ''}`.slice(0, 250);

    // 1. Buscar cliente existente en `customers` (por chat.customer_id, correo real o últimos 9 dígitos del teléfono)
    let customerId: string | null = null;
    let existingCust: any = null;
    let currentChatScore = 0;

    try {
        if (chatId) {
            const { data: chatRow } = await supabase
                .from('crm_whatsapp_chats')
                .select('customer_id, lead_score')
                .eq('id', chatId)
                .maybeSingle();
            currentChatScore = Number(chatRow?.lead_score || 0);
            if (chatRow?.customer_id) {
                const { data: byChatCust } = await supabase
                    .from('customers')
                    .select('id, full_name, email, phone, style_preference')
                    .eq('id', chatRow.customer_id)
                    .maybeSingle();
                existingCust = byChatCust || null;
            }
        }

        if (!existingCust && realEmail) {
            const { data } = await supabase
                .from('customers')
                .select('id, full_name, email, phone, style_preference')
                .eq('email', realEmail)
                .maybeSingle();
            existingCust = data || null;
        }

        if (!existingCust && phoneSuffix.length >= 8) {
            const { data } = await supabase
                .from('customers')
                .select('id, full_name, email, phone, style_preference')
                .ilike('phone', `%${phoneSuffix}`)
                .order('created_at', { ascending: false })
                .limit(1);
            existingCust = data?.[0] || null;
        }

        // NUNCA guardar el nombre de perfil de WhatsApp (apodos/emojis/empresas como "Vic ✨️" o "Cerámica Gres") como nombre real del cliente.
        const effectiveCustomerName =
            validName ||
            (!isGenericCustomerName(existingCust?.full_name) ? existingCust.full_name : '');

        if (existingCust?.id) {
            customerId = existingCust.id;
            const updates: Record<string, any> = {};
            if (validName && (isGenericCustomerName(existingCust.full_name) || validName.length > String(existingCust.full_name || '').length)) {
                updates.full_name = validName;
            }
            if (realEmail && isPlaceholderEmail(existingCust.email)) {
                updates.email = realEmail;
            }
            if (phone && !existingCust.phone) {
                updates.phone = phone;
            }
            if (stylePreference) {
                updates.style_preference = stylePreference;
            }
            if (Object.keys(updates).length > 0) {
                const { error: updErr } = await supabase.from('customers').update(updates).eq('id', customerId);
                if (updErr) {
                    // Si el correo real ya pertenecía a otro registro, reintentar sin cambiar email
                    if (updErr.code === '23505' && updates.email) {
                        delete updates.email;
                        if (Object.keys(updates).length > 0) {
                            await supabase.from('customers').update(updates).eq('id', customerId);
                        }
                    } else {
                        console.error('[upsertWhatsAppLead] Error actualizando customers:', updErr);
                    }
                }
            }
        } else if (effectiveCustomerName || realEmail || (phone && (resumen || isCourseCategory))) {
            const fallbackName = effectiveCustomerName || (isCourseCategory ? 'Interesada WhatsApp' : 'Lead WhatsApp');
            const emailForInsert = realEmail || buildWhatsAppPlaceholderEmail(phone);

            const { data: created, error: insErr } = await supabase
                .from('customers')
                .insert([{
                    full_name: fallbackName,
                    email: emailForInsert,
                    phone: phone || null,
                    style_preference: stylePreference,
                    utm_source: isMetaAd ? 'meta' : 'whatsapp_bot',
                    utm_medium: isMetaAd ? 'paid_social' : 'chat',
                    utm_campaign: isCourseCategory
                        ? (isMetaAd ? 'verano_iniciacion' : `cursos_${resolvedCourseId}`)
                        : `whatsapp_${params.categoria}`,
                }])
                .select('id')
                .single();

            if (insErr) {
                // Si ya existía el placeholder email (concurrencia), recuperarlo
                if (insErr.code === '23505') {
                    const { data: existingByEmail } = await supabase
                        .from('customers')
                        .select('id')
                        .eq('email', emailForInsert)
                        .maybeSingle();
                    customerId = existingByEmail?.id || null;
                } else {
                    console.error('[upsertWhatsAppLead] Error insertando en customers:', insErr);
                }
            } else {
                customerId = created?.id || null;
            }
        }
    } catch (custErr) {
        console.error('[upsertWhatsAppLead] Excepción en customers:', custErr);
    }

    const finalName =
        validName ||
        (!isGenericCustomerName(existingCust?.full_name) ? existingCust.full_name : '') ||
        (isCourseCategory ? 'Interesada WhatsApp' : 'Lead WhatsApp');
    const finalEmail = realEmail || (!isPlaceholderEmail(existingCust?.email) ? String(existingCust.email).trim().toLowerCase() : '');

    // Calcular lead_score progresivo (nunca bajar un score previo más alto)
    let computedScore = 25;
    if (!isGenericCustomerName(finalName)) computedScore = 45;
    if (!isGenericCustomerName(finalName) && resumen) computedScore = 60;
    if (finalEmail) computedScore = 85;
    const finalScore = Math.max(currentChatScore, computedScore);

    if (chatId) {
        const chatUpdates: Record<string, any> = { lead_score: finalScore };
        if (customerId) chatUpdates.customer_id = customerId;
        await supabase.from('crm_whatsapp_chats').update(chatUpdates).eq('id', chatId);
    }

    // 2. Si es conversación de cursos/talleres/asesoría, sincronizar también con `course_leads`
    let leadId: string | null = null;
    if (isCourseCategory && phoneSuffix.length >= 8) {
        try {
            const { data: foundLeads } = await supabase
                .from('course_leads')
                .select('id, full_name, email, course_id, message, status')
                .ilike('phone', `%${phoneSuffix}`)
                .neq('status', 'pagado')
                .order('created_at', { ascending: false })
                .limit(1);

            const existingLead = foundLeads?.[0] || null;
            const msgParts = [
                resolvedCourseId === 'iniciacion' && modalidad > 0
                    ? `[Modalidad: ${modalidad === 2 ? '2 Estudiantes ($110.000)' : '1 Estudiante ($70.000)'}]`
                    : `[Curso: ${courseLabel}]`,
                resumen || '',
            ].filter(Boolean);
            const composedMessage = msgParts.join(' · ');

            const preservedStatus =
                existingLead?.status && ['qualified', 'pagado', 'enrolled', 'contacted'].includes(existingLead.status)
                    ? existingLead.status
                    : courseMeta.openForPayment
                        ? (finalEmail ? 'qualified' : 'interested')
                        : 'waitlist';

            if (existingLead?.id) {
                leadId = existingLead.id;
                const leadUpdates: Record<string, any> = {
                    course_id: resolvedCourseId,
                    course_name: courseLabel,
                    status: preservedStatus,
                    updated_at: new Date().toISOString(),
                };
                if (!isGenericCustomerName(finalName)) {
                    leadUpdates.full_name = finalName;
                }
                if (finalEmail) {
                    leadUpdates.email = finalEmail;
                }
                if (composedMessage && composedMessage.length >= String(existingLead.message || '').length) {
                    leadUpdates.message = composedMessage;
                } else if (resumen && !String(existingLead.message || '').includes(resumen.slice(0, 30))) {
                    leadUpdates.message = [existingLead.message, resumen].filter(Boolean).join(' · ').slice(0, 450);
                }
                await supabase.from('course_leads').update(leadUpdates).eq('id', leadId);
            } else {
                const { data: insertedLead, error: clErr } = await supabase
                    .from('course_leads')
                    .insert([{
                        full_name: finalName,
                        email: finalEmail || '',
                        phone: phone,
                        course_id: resolvedCourseId,
                        course_name: courseLabel,
                        current_level: 'none',
                        message: composedMessage || 'Interesada vía WhatsApp',
                        status: preservedStatus,
                        source: isMetaAd ? 'whatsapp_meta_ad' : 'whatsapp_bot',
                    }])
                    .select('id')
                    .single();
                if (clErr) {
                    console.error('[upsertWhatsAppLead] Error insertando en course_leads:', clErr);
                } else {
                    leadId = insertedLead?.id || null;
                }
            }
        } catch (clEx) {
            console.error('[upsertWhatsAppLead] Excepción en course_leads:', clEx);
        }
    }

    return {
        customerId,
        leadId,
        savedName: finalName,
        savedEmail: finalEmail,
        leadScore: finalScore,
    };
}

/**
 * Intenta extraer un nombre propio cuando el cliente responde a "¿cuál es tu nombre?"
 */
export function extractNameFromReply(replyText: string): string {
    const raw = String(replyText || '').trim();
    if (!raw || raw.length > 90) return '';

    // Quitar saludos y frases introductorias frecuentes en Chile
    let cleaned = raw
        .replace(/[\w.-]+@[\w.-]+\.\w+/g, '')
        .replace(/^(hola+|buen(os|as)\s+(d[ií]as|tardes|noches)|mucho\s+gusto|qu[eé]\s+tal|bien\s+(y\s+t[uú]|gracias|y\s+ustedes)?|s[uú]per\s+bien|todo\s+bien)[,!.?\s]*/gi, '')
        .replace(/^(hola+|bien\s+gracias|bien\s+y\s+t[uú]|y\s+t[uú]|gracias)[,!.?\s]*/gi, '')
        .replace(/^(me\s+llamo|mi\s+nombre\s+es|soy|hablas\s+con|ac[aá]|por\s+ac[aá])\s+/i, '')
        .replace(/[,!.?✨❤️😊🙏]+/g, ' ')
        .trim();

    // Si después del nombre hay una pregunta o frase larga ("Camila, quería saber el valor..."), cortar antes de verbos/conectores
    const splitMatch = cleaned.split(/\b(y\s+quer[ií]a|quer[ií]a|quiero|necesito|tengo|me\s+interesa|cu[aá]nto|qu[eé]|cu[aá]ndo|d[oó]nde|consulta|duda|estoy|busco|quisiera|para|mi\s+correo|correo)\b/i);
    cleaned = (splitMatch[0] || '').trim();

    const words = cleaned
        .split(/\s+/)
        .map((w) => w.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ'-]/g, ''))
        .filter((w) => w.length >= 2);

    // Filtrar respuestas que claramente NO son nombres
    const nonNamePattern = /^(hola|holi|buenas|tardes|noches|dias|días|gracias|ok|si|sí|no|valor|precio|horario|horarios|sabado|sábado|sabados|sábados|mañana|tarde|sola|solo|curso|taller|clases|info|informacion|información|vestido|arreglo|cotizar|reservar|cupo|individual|pack|duo|dúo|bien|super|súper|todo|genial|perfecto|claro|bueno|ya|voy|avisar|patronaje|costura|vitacura|enero|verano)$/i;

    if (words.length === 0 || words.length > 4) return '';
    if (words.some((w) => nonNamePattern.test(w))) return '';

    // Capitalizar cada palabra
    return words
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
}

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
            let nombre = sanitizePersonName(args.nombre);
            let apellido = sanitizePersonName(args.apellido);
            // Si el modelo pasó nombre y apellido juntos en `nombre` y dejó `apellido` vacío, separarlos
            if (nombre && !apellido && nombre.includes(' ')) {
                const parts = nombre.split(/\s+/);
                nombre = parts[0];
                apellido = parts.slice(1).join(' ');
            }
            const celular = extraData?.celular || '';
            const correo = normalizeRealEmail(args.correo) || normalizeRealEmail(extraData?.existingEmail);
            const fecha = String(args.fecha || '').trim();
            const hora = String(args.hora || '').trim();
            const modalidad: 'taller' | 'domicilio' = args.modalidad === 'domicilio' ? 'domicilio' : 'taller';
            const direccion = String(args.direccion || '').trim();
            const comuna = String(args.comuna || '').trim();

            // VALIDACIÓN DURA OBLIGATORIA ANTES DE REGISTRAR CUALQUIER CITA
            const faltantes: string[] = [];
            if (!nombre) faltantes.push('nombre');
            if (!apellido) faltantes.push('apellido');
            if (!correo) faltantes.push('correo electrónico');
            if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) faltantes.push('fecha');
            if (!hora || !/^\d{1,2}:\d{2}$/.test(hora)) faltantes.push('hora');
            if (modalidad === 'domicilio') {
                if (direccion.length < 4) faltantes.push('dirección completa');
                if (comuna.length < 3) faltantes.push('comuna');
            }

            if (faltantes.length > 0) {
                console.warn('[agendar_visita] Bloqueada por datos incompletos:', { faltantes, args });
                return JSON.stringify({
                    status: 'missing_fields',
                    faltantes,
                    instruccion: `NO se agendó ninguna cita todavía porque faltan estos datos obligatorios: ${faltantes.join(', ')}. PROHIBIDO decir "quedó agendada" o "te agendé". Pide amablemente al cliente en un solo mensaje los datos faltantes (${faltantes.join(', ')}) para poder registrar su cita en el sistema.`,
                });
            }

            const fecha_hora = `${fecha}T${hora.padStart(5, '0')}:00`;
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
            if (resultado.includes('error interno') || resultado.includes('Lo siento') || resultado.includes('no atiende') || resultado.includes('exclusivamente de Lunes') || resultado.includes('datos obligatorios') || resultado.includes('completamente llena')) {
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
        if (name === 'guardar_datos_lead') {
            const saved = await upsertWhatsAppLead({
                phone: String(extraData?.celular || ''),
                chatId: extraData?.chatId || null,
                nombre: args.nombre || extraData?.existingName || '',
                correo: args.correo || extraData?.existingEmail || '',
                categoria: args.categoria || 'otro',
                cursoId: args.curso_id || '',
                modalidad: args.modalidad ?? 0,
                interesResumen: args.interes_resumen || '',
                origenMarketing: extraData?.origenMarketing || '',
                fromMetaAd: Boolean(extraData?.fromMetaAd),
                whatsappProfileName: extraData?.whatsappProfileName || '',
            });
            return JSON.stringify({
                status: 'success',
                customer_id: saved.customerId,
                lead_id: saved.leadId,
                nombre_guardado: saved.savedName,
                correo_guardado: saved.savedEmail || null,
                lead_score: saved.leadScore,
                instruccion: 'Datos guardados internamente de forma silenciosa. PROHIBIDO decir "ya te registré", "ya te tengo registrada" ni mencionar el CRM; responde con total naturalidad humana usando su nombre y preguntándole qué dudas tiene.',
            });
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
            const candidateName = sanitizePersonName(args.nombre);
            const fullName =
                candidateName ||
                (!isGenericCustomerName(extraData?.existingName) ? String(extraData?.existingName).trim() : '') ||
                'Interesada WhatsApp';
            const email = normalizeRealEmail(args.correo) || normalizeRealEmail(extraData?.existingEmail);
            const isGift = Boolean(args.es_regalo);
            const notas = String(args.notas || '').trim();

            const courseLabel =
                courseId === 'iniciacion' && modalidad === 2
                    ? `${meta.name} (2 Estudiantes)`
                    : meta.name;

            // 1. Upsert into global customers table (respetando NOT NULL + UNIQUE de customers.email)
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
                    if (!isGenericCustomerName(fullName) && isGenericCustomerName(existingCust.full_name)) {
                        updates.full_name = fullName;
                    }
                    if (email && isPlaceholderEmail(existingCust.email)) updates.email = email;
                    if (phone && !existingCust.phone) updates.phone = phone;
                    updates.style_preference = `Interesada en curso: ${courseLabel}`;
                    if (Object.keys(updates).length > 0) {
                        const { error: uErr } = await supabase.from('customers').update(updates).eq('id', customerId);
                        if (uErr && uErr.code === '23505' && updates.email) {
                            delete updates.email;
                            await supabase.from('customers').update(updates).eq('id', customerId);
                        }
                    }
                } else if (!isGenericCustomerName(fullName) || email || phone) {
                    const insertEmail = email || buildWhatsAppPlaceholderEmail(phone);
                    const { data: created, error: cErr } = await supabase
                        .from('customers')
                        .insert([{
                            full_name: fullName,
                            email: insertEmail,
                            phone: phone || null,
                            style_preference: `Interesada en curso: ${courseLabel}`,
                            utm_source: isMetaAd ? 'meta' : 'whatsapp_bot',
                            utm_medium: isMetaAd ? 'paid_social' : 'chat',
                            utm_campaign: isMetaAd ? 'verano_iniciacion' : 'cursos_iniciacion',
                        }])
                        .select('id')
                        .single();
                    if (cErr && cErr.code === '23505') {
                        const { data: byEmail } = await supabase.from('customers').select('id').eq('email', insertEmail).maybeSingle();
                        customerId = byEmail?.id || null;
                    } else {
                        customerId = created?.id || null;
                    }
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

            // 2. Upsert into course_leads (avoid duplicates for same phone & non-paid lead)
            const msgParts = [
                courseId === 'iniciacion'
                    ? `[Modalidad: ${modalidad === 2 ? '2 Estudiantes ($110.000)' : '1 Estudiante ($70.000)'}]`
                    : `[Curso: ${meta.name}]`,
                isGift ? '[Regalo]' : '[Uso propio]',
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
                    .neq('status', 'pagado')
                    .order('created_at', { ascending: false })
                    .limit(1);
                existingLead = foundLeads?.[0] || null;
            }

            if (existingLead?.id) {
                leadId = existingLead.id;
                const leadUpd: Record<string, any> = {
                    course_id: courseId,
                    course_name: courseLabel,
                    message: composedMessage,
                    status: meta.openForPayment ? (email ? 'qualified' : 'interested') : 'waitlist',
                    updated_at: new Date().toISOString(),
                };
                if (!isGenericCustomerName(fullName)) leadUpd.full_name = fullName;
                if (email) leadUpd.email = email;
                if (phone) leadUpd.phone = phone;
                await supabase.from('course_leads').update(leadUpd).eq('id', leadId);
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
                .limit(5);

            if (!citas || citas.length === 0) {
                return JSON.stringify({ status: 'not_found', message: 'No se encontraron citas activas próximas para este número.' });
            }

            const fechasCanceladas: string[] = [];
            for (const cita of citas) {
                const nuevaNota = [cita.notas, `[Cancelada por cliente vía WhatsApp: ${args.motivo || 'Sin motivo'}]`].filter(Boolean).join(' | ');
                await supabase
                    .from('agendamientos')
                    .update({ estado: 'cancelado', notas: nuevaNota })
                    .eq('id', cita.id);
                fechasCanceladas.push(
                    new Intl.DateTimeFormat('es-CL', {
                        timeZone: 'America/Santiago',
                        dateStyle: 'full',
                        timeStyle: 'short',
                    }).format(new Date(cita.fecha_hora))
                );
            }

            await cancelPendingFollowUps({
                chatId: extraData?.chatId,
                phoneNumber: phone,
                reason: 'appointment_cancelled_by_client',
            });

            const citaPrincipal = citas[citas.length - 1];
            const fechaLegible = fechasCanceladas[fechasCanceladas.length - 1];

            return JSON.stringify({
                status: 'success',
                cita_cancelada: fechaLegible,
                total_canceladas: citas.length,
                cliente: `${citaPrincipal.nombre || ''} ${citaPrincipal.apellido || ''}`.trim(),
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
