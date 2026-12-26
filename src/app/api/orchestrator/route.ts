import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { generateDeepSeekCompletion, formatWhatsAppText } from '@/lib/ai/deepseek';
import { ATELIER_TOOLS, executeAtelierTool } from '@/lib/ai/tools';
import { retrieveContext, saveClientMemory } from '@/lib/ai/rag';
import { consultar_disponibilidad, agendar_visita } from '@/lib/agenda';
import { MAINTENANCE_MODE, MAINTENANCE_CONFIG } from '@/lib/maintenance';
import {
    cancelPendingFollowUps,
    scheduleCourseFollowUpSequence,
    scheduleRepairFollowUpSequence,
} from '@/lib/followups';

export const maxDuration = 60; // Max execution time for Vercel

export async function POST(req: Request) {
    try {
        const authHeader = req.headers.get('authorization');
        // Simple security: Check a custom cron secret (you should set this in env)
        if (authHeader !== `Bearer ${process.env.CRON_SECRET || 'antigravity-secret'}`) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const supabase = createAdminClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.SUPABASE_SERVICE_ROLE_KEY!
        );

        let body: any = {};
        try { body = await req.json(); } catch(e) {}

        // Si QStash envía un task_id programado, lo pasamos a pending para que sea procesado
        if (body.scheduled_task_id) {
            await supabase.from('ai_agent_tasks').update({ status: 'pending' }).eq('id', body.scheduled_task_id);
        }

        const results = await processAITasks(supabase);
        return NextResponse.json({ message: 'Processed tasks', results });
    } catch (error: any) {
        console.error('Orchestrator error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function processAITasks(supabase: any, specificTaskIds?: string[]) {
    // 1. Fetch pending tasks from the queue (FIFO) — EXCLUYENDO 'marketing_seo' que procesa /api/cron/followups
    let query = supabase
        .from('ai_agent_tasks')
        .select('*')
        .eq('status', 'pending')
        .in('agent_role', ['whatsapp_closer', 'hr_manager', 'erp_analyst'])
        .order('created_at', { ascending: true });

    if (specificTaskIds && specificTaskIds.length > 0) {
        query = query.in('id', specificTaskIds);
    } else {
        query = query.limit(5); // Solo limitar a 5 si es un barrido general
    }

    const { data: tasks, error: fetchError } = await query;

    if (fetchError) {
        console.error('Error fetching tasks:', fetchError);
        throw new Error(fetchError.message);
    }

    if (!tasks || tasks.length === 0) {
        return [];
    }

    // 2. Mark tasks as processing
    const taskIds = tasks.map((t: any) => t.id);
    await supabase
        .from('ai_agent_tasks')
        .update({ status: 'processing' })
        .in('id', taskIds);

    const results = [];

    // 3. Process each task based on agent_role
    for (const task of tasks) {
        try {
            let resultPayload = null;

                switch (task.agent_role) {
                    case 'whatsapp_closer':
                        const deepseekKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY;
                        if (!deepseekKey) throw new Error("DeepSeek API Key not found");
                        
                        let userMessage = task.payload.content || "Hola";

                        // Verificación de seguridad: comprobar si el chat sigue con el bot activo ('bot')
                        let recipientPhone = task.payload.phone_number;
                        if (task.payload.chat_id) {
                            const { data: currentChat } = await supabase
                                .from('crm_whatsapp_chats')
                                .select('session_status, phone_number')
                                .eq('id', task.payload.chat_id)
                                .single();

                            if (currentChat && currentChat.session_status !== 'bot') {
                                console.log(`Chat ${task.payload.chat_id} está en modo humano (${currentChat.session_status}). Omitiendo respuesta automática.`);
                                // Marcar tarea como completada sin responder
                                await supabase
                                    .from('ai_agent_tasks')
                                    .update({
                                        status: 'completed',
                                        result: { action: 'skipped', reason: 'human_takeover' },
                                        processed_at: new Date().toISOString()
                                    })
                                    .eq('id', task.id);
                                results.push({ id: task.id, status: 'skipped', reason: 'human_takeover' });
                                continue;
                            }
                            
                                // Evitar respuestas duplicadas en ráfagas de mensajes rápidos o payloads de texto vacíos:
                                // si el mensaje MÁS RECIENTE del chat ya es del bot (hace <35s), la tarea anterior ya leyó y contestó toda la ráfaga.
                                const isFollowUpTriggerEarly = /^\[SISTEMA - RECORDATORIO AUTOMÁTICO\]/i.test(userMessage);
                                const isEmptyTextTask = (task.payload.message_type || 'text') === 'text' && !String(task.payload.content || '').trim();
                                if (!isFollowUpTriggerEarly) {
                                    if (isEmptyTextTask) {
                                        await supabase
                                            .from('ai_agent_tasks')
                                            .update({
                                                status: 'completed',
                                                result: { action: 'skipped', reason: 'empty_text_payload' },
                                                processed_at: new Date().toISOString()
                                            })
                                            .eq('id', task.id);
                                        results.push({ id: task.id, status: 'skipped', reason: 'empty_text_payload' });
                                        continue;
                                    }

                                    const { data: latestMsgs } = await supabase
                                        .from('crm_whatsapp_messages')
                                        .select('sender_type, created_at')
                                        .eq('chat_id', task.payload.chat_id)
                                        .order('created_at', { ascending: false })
                                        .limit(1);

                                    const latestMsg = latestMsgs?.[0];
                                    const isLatestFromBotRecently =
                                        latestMsg?.sender_type === 'bot' &&
                                        (Date.now() - new Date(latestMsg.created_at).getTime()) < 35 * 1000;

                                    if (isLatestFromBotRecently) {
                                        await supabase
                                            .from('ai_agent_tasks')
                                            .update({
                                                status: 'completed',
                                                result: { action: 'skipped', reason: 'burst_already_answered' },
                                                processed_at: new Date().toISOString()
                                            })
                                            .eq('id', task.id);
                                        results.push({ id: task.id, status: 'skipped', reason: 'burst_already_answered' });
                                        continue;
                                    }
                                }

                                if (currentChat?.phone_number) {
                                    recipientPhone = currentChat.phone_number;
                                }
                        }

                        // El catálogo de precios ahora se consulta dinámicamente vía tool (consultar_precio)
                        // Ya no se inyecta todo el bloque duro en la memoria.
                        let catalogContext = '';

                        // Obtener historial reciente del chat (últimos 6 mensajes) para darle contexto completo a la IA
                        let conversationHistory: any[] = [];
                        if (task.payload.chat_id) {
                            const { data: pastMsgs } = await supabase
                                .from('crm_whatsapp_messages')
                                .select('sender_type, content')
                                .eq('chat_id', task.payload.chat_id)
                                .order('created_at', { ascending: false })
                                .limit(15);
                            
                            if (pastMsgs && pastMsgs.length > 0) {
                                // Invertir para orden cronológico
                                conversationHistory = pastMsgs.reverse().map((m: any) => ({
                                    role: m.sender_type === 'customer' ? 'user' : 'assistant',
                                    content: m.content || ''
                                }));
                            }
                        }

                        // Si por alguna razón el historial no trajo el último mensaje de la tarea, asegurarlo
                        if (conversationHistory.length === 0 || conversationHistory[conversationHistory.length - 1].content !== userMessage) {
                            conversationHistory.push({ role: 'user', content: userMessage });
                        }
                        
                        // Evaluar si hay foto o audio en el mensaje original (fase Gemini)
                        const isImage = task.payload.message_type === 'image';
                        const isAudio = task.payload.message_type === 'audio';
                        
                        if (isImage || isAudio) {
                            let geminiAnalysisLocal = task.payload.gemini_analysis || null;
                            const mediaUrl = task.payload.media_url;
                            if (!geminiAnalysisLocal && mediaUrl) {
                                // Procesar la foto o audio aquí asíncronamente
                                const metaToken = process.env.WHATSAPP_API_TOKEN;
                                const geminiKey = process.env.GEMINI_API_KEY;
                                if (metaToken && geminiKey) {
                                    try {
                                        const mediaRes = await fetch(`https://graph.facebook.com/v21.0/${mediaUrl}`, { headers: { 'Authorization': `Bearer ${metaToken}` }});
                                        const mediaData = await mediaRes.json();
                                        if (mediaData.url) {
                                            const fileRes = await fetch(mediaData.url, { headers: { 'Authorization': `Bearer ${metaToken}` }});
                                            if (fileRes.ok) {
                                                const arrayBuffer = await fileRes.arrayBuffer();
                                                const buffer = Buffer.from(arrayBuffer);
                                                const base64Data = buffer.toString('base64');
                                                const mimeType = mediaData.mime_type || (isImage ? 'image/jpeg' : 'audio/ogg');

                                                // Respaldo permanente en Supabase Storage para que la foto/audio nunca expire en LiveChat
                                                if (/^\d+$/.test(String(mediaUrl))) {
                                                    try {
                                                        const ext = (mimeType.split('/')[1] || (isImage ? 'jpg' : 'ogg')).split(';')[0];
                                                        const storagePath = `${task.payload.chat_id || 'general'}/${mediaUrl}.${ext}`;
                                                        await supabase.storage.createBucket('whatsapp-media', { public: true }).catch(() => {});
                                                        const { error: upErr } = await supabase.storage
                                                            .from('whatsapp-media')
                                                            .upload(storagePath, buffer, { contentType: mimeType, upsert: true });
                                                        if (!upErr) {
                                                            const { data: pubData } = supabase.storage.from('whatsapp-media').getPublicUrl(storagePath);
                                                            if (pubData?.publicUrl) {
                                                                await supabase
                                                                    .from('crm_whatsapp_messages')
                                                                    .update({ media_url: pubData.publicUrl })
                                                                    .eq('media_url', String(mediaUrl));
                                                            }
                                                        }
                                                    } catch (stErr) {
                                                        console.warn('[Storage] No se pudo respaldar media en Supabase:', stErr);
                                                    }
                                                }
                                                
                                                const promptText = isImage 
                                                    ? "Actúa como maestra modista de alta costura de Elena Atelier. Analiza la foto en máximo 4 líneas estructuradas: 1) Prenda y tela/delicadeza aparente (ej. satén, seda, cuero, denim, forro, tul, encaje); 2) Daño o ajuste técnico que se observa y recomendación de intervención de taller (ej. acorte desde tajalí, basta invisible a mano, reconstrucción de tapeta, cambio de cierre invisible, entalle lateral); 3) Palabra clave principal para buscar precio en catálogo (ej. basta, cierre, mangas, entalle, vestido, chaqueta, cuero)." 
                                                    : "Transcribe exactamente lo que el usuario dice en este audio. Solo devuelve la transcripción literal en texto, sin agregar comentarios adicionales.";

                                                const payload = {
                                                    contents: [{ role: 'user', parts: [{ text: promptText }, { inlineData: { mimeType, data: base64Data } }] }],
                                                    generationConfig: { maxOutputTokens: isImage ? 320 : 500 }
                                                };
                                                
                                                let geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`, {
                                                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
                                                });
                                                
                                                if (geminiRes.ok) {
                                                    const geminiData = await geminiRes.json();
                                                    geminiAnalysisLocal = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || null;
                                                } else if (isImage && process.env.OPENAI_API_KEY) {
                                                    // Fallback automático a OpenAI Vision si Gemini alcanza cuota (429)
                                                    const oaRes = await fetch('https://api.openai.com/v1/chat/completions', {
                                                        method: 'POST',
                                                        headers: {
                                                            'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
                                                            'Content-Type': 'application/json',
                                                        },
                                                        body: JSON.stringify({
                                                            model: 'gpt-4o-mini',
                                                            max_tokens: 150,
                                                            messages: [{
                                                                role: 'user',
                                                                content: [
                                                                    { type: 'text', text: promptText },
                                                                    { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Data}` } }
                                                                ]
                                                            }]
                                                        })
                                                    });
                                                    if (oaRes.ok) {
                                                        const oaData = await oaRes.json();
                                                        geminiAnalysisLocal = oaData.choices?.[0]?.message?.content || null;
                                                    } else {
                                                        throw new Error(`Gemini (${geminiRes.status}) & OpenAI (${oaRes.status}) fallaron`);
                                                    }
                                                } else {
                                                    throw new Error(`Gemini API Error: ${geminiRes.status} ${await geminiRes.text()}`);
                                                }
                                            } else {
                                                throw new Error(`Meta Media Download Error: ${fileRes.status} ${await fileRes.text()}`);
                                            }
                                        } else {
                                            throw new Error(`Meta API Media URL Missing: ${JSON.stringify(mediaData)}`);
                                        }
                                    } catch (e: any) {
                                        console.error('Error visual/audio:', e);
                                        const errPrefix = isImage ? 'FOTO' : 'AUDIO';
                                        await supabase.from('crm_whatsapp_messages')
                                            .update({ content: `[EL USUARIO ENVIÓ UN(A) ${errPrefix}. Error del sistema: ${e.message}]` })
                                            .eq('chat_id', task.payload.chat_id)
                                            .eq('media_url', mediaUrl);
                                        geminiAnalysisLocal = `ERROR: ${e.message}`;
                                    }
                                }
                            }
                            
                            if (geminiAnalysisLocal && !geminiAnalysisLocal.startsWith('ERROR:')) {
                               const logPrefix = isImage ? '[EL USUARIO ENVIÓ UNA FOTO. Análisis visual:' : '[EL USUARIO ENVIÓ UN AUDIO. Transcripción:';
                               const internalPrefix = isImage ? 'FOTO ENVIADA. Análisis visual:' : 'AUDIO ENVIADO. Transcripción:';
                               
                               await supabase.from('crm_whatsapp_messages')
                                   .update({ content: `${logPrefix} ${geminiAnalysisLocal}]` })
                                   .eq('chat_id', task.payload.chat_id)
                                   .eq('media_url', mediaUrl);
                               
                               const lastUserMsgIndex = conversationHistory.findLastIndex((msg: any) => msg.role === 'user');
                               if (lastUserMsgIndex !== -1) {
                                   conversationHistory[lastUserMsgIndex].content = `${logPrefix} ${geminiAnalysisLocal}] ${conversationHistory[lastUserMsgIndex].content}`;
                               }
                               userMessage = `${internalPrefix} ${geminiAnalysisLocal}. ` + userMessage; 

                            } else if (!geminiAnalysisLocal || geminiAnalysisLocal.startsWith('ERROR:')) {
                                const errPrefix2 = isImage ? 'UNA FOTO' : 'UN AUDIO';
                                
                                await supabase.from('crm_whatsapp_messages')
                                    .update({ content: `[EL USUARIO ENVIÓ ${errPrefix2}. Nota: Procesamiento conversacional directo]` })
                                    .eq('chat_id', task.payload.chat_id)
                                    .eq('media_url', mediaUrl);

                                const lastUserMsgIndex = conversationHistory.findLastIndex((msg: any) => msg.role === 'user');
                                if (lastUserMsgIndex !== -1) {
                                    conversationHistory[lastUserMsgIndex].content = isImage 
                                        ? `[EL USUARIO ENVIÓ UNA FOTO, pero la imagen no se pudo previsualizar de inmediato. Responde con amabilidad diciendo exactamente o con tus palabras: "Tuve un problema cargando la foto, ¿me cuentas qué tipo de prenda es y qué arreglo necesita mientras la reviso?". ¡ESTÁ ESTRICTAMENTE PROHIBIDO transferir a un asesor humano o enviar links como walink o números externos!] ${conversationHistory[lastUserMsgIndex].content}`
                                        : `[EL USUARIO ENVIÓ UN AUDIO, pero no se pudo reproducir bien. Pídele amablemente que te cuente su consulta por texto para atenderlo ya mismo. ¡PROHIBIDO transferir o enviar links externos!] ${conversationHistory[lastUserMsgIndex].content}`;
                                }
                            }
                        }

                        // Cancelar cualquier seguimiento programado pendiente porque el cliente acaba de responder
                        const isAutomatedFollowUpTrigger = /^\[SISTEMA - RECORDATORIO AUTOMÁTICO\]/i.test(userMessage);
                        if (!isAutomatedFollowUpTrigger && task.payload.chat_id) {
                            await cancelPendingFollowUps({
                                chatId: task.payload.chat_id,
                                phoneNumber: recipientPhone,
                                reason: 'customer_replied',
                            });
                        }

                        // Recuperar RAG context enriquecido con los últimos turnos + memoria del cliente
                        let ragContext = await retrieveContext(userMessage, recipientPhone, conversationHistory);

                        // Inyectar datos del cliente desde CRM usando el customer_id asociado al chat
                        let cName = '';
                        let cEmail = '';
                        let customerFound = false;
                        let origenMarketing = '';
                        let hasExistingActiveCita = false;
                        let existingCourseLead: any = null;

                        if (task.payload.chat_id) {
                            const { data: chatData } = await supabase
                                .from('crm_whatsapp_chats')
                                .select('customer_id, origen_marketing')
                                .eq('id', task.payload.chat_id)
                                .single();
                                
                            origenMarketing = chatData?.origen_marketing || '';
                            if (chatData && chatData.customer_id) {
                                const { data: exactCustomer } = await supabase
                                    .from('customers')
                                    .select('full_name, email')
                                    .eq('id', chatData.customer_id)
                                    .single();
                                    
                                if (exactCustomer) {
                                    cName = exactCustomer.full_name || '';
                                    cEmail = exactCustomer.email || '';
                                    customerFound = true;
                                }
                            }
                        }

                        if (!customerFound) {
                            // Fallback para clientes antiguos sin customer_id en el chat
                            let searchPhone1 = recipientPhone;
                            let searchPhone2 = recipientPhone.startsWith('56') ? recipientPhone.substring(2) : `56${recipientPhone}`;
                            const { data: customerData } = await supabase
                                .from('customers')
                                .select('full_name, email')
                                .or(`phone.eq.${searchPhone1},phone.eq.${searchPhone2}`)
                                .limit(1);
                            
                            if (customerData && customerData.length > 0) {
                                cName = customerData[0].full_name || '';
                                cEmail = customerData[0].email || '';
                                customerFound = true;
                            }
                        }
                        
                        if (customerFound) {
                            const [nombre, ...apellidos] = cName.split(' ');
                            const apellido = apellidos.join(' ');
                            ragContext += `\n[CRM DATA]: Este cliente ya está registrado en tu base de datos. Su celular es ${recipientPhone}. Su nombre es "${nombre}", su apellido es "${apellido}" y su correo es "${cEmail}". NO le pidas nombre ni correo para agendar, ya los tienes, úsalos automáticamente al invocar la herramienta de agendar.`;
                        } else {
                            ragContext += `\n[CRM DATA]: Este es un cliente NUEVO. Recuerda entregarle la dirección física del taller (Av Tabancura 1091 Of 319 Vitacura) en un mensaje aparte después de agendar.`;
                        }

                        // Verificar si el cliente ya tiene una cita agendada en la tabla agendamientos
                        try {
                            const cleanPhone = recipientPhone ? recipientPhone.replace(/\D/g, '') : '';
                            const p1 = cleanPhone.startsWith('56') ? cleanPhone : `56${cleanPhone}`;
                            const p2 = cleanPhone.startsWith('56') ? cleanPhone.substring(2) : cleanPhone;
                            
                            const { data: citasExistentes } = await supabase
                                .from('agendamientos')
                                .select('fecha_hora, nombre, apellido, estado')
                                .or(`celular.eq.${p1},celular.eq.${p2}${cEmail ? `,correo.eq.${cEmail}` : ''}`)
                                .neq('estado', 'cancelado')
                                .order('fecha_hora', { ascending: false })
                                .limit(2);

                            if (citasExistentes && citasExistentes.length > 0) {
                                hasExistingActiveCita = true;
                                const proxCita = citasExistentes[0];
                                const fechaObj = new Date(proxCita.fecha_hora);
                                const fechaLegible = new Intl.DateTimeFormat('es-CL', {
                                    timeZone: 'America/Santiago',
                                    dateStyle: 'full',
                                    timeStyle: 'short'
                                }).format(fechaObj);
                                ragContext += `\n[CITA EXISTENTE REGISTRADA EN EL ATELIER]: El cliente ya tiene una cita confirmada para el día: "${fechaLegible}". Si el cliente consulta si su cita está tomada, dice que agendó por la página web o que no le llegó confirmación, CONFÍRMALE inmediatamente que su cita para "${fechaLegible}" está agendada con éxito en Av Tabancura 1091 Of 319, Vitacura. Tenemos estacionamiento disponible en el edificio. Si el cliente avisa que NO podrá asistir o quiere cancelar, DEBES ejecutar la herramienta 'cancelar_cita'.`;
                            }
                        } catch (errCita) {
                            console.error("Error consultando citas previas:", errCita);
                        }

                        // Verificar si el cliente ya tiene registro en course_leads
                        try {
                            const phoneSuffix = recipientPhone ? recipientPhone.replace(/\D/g, '').slice(-9) : '';
                            if (phoneSuffix.length >= 8) {
                                const { data: leadsExist } = await supabase
                                    .from('course_leads')
                                    .select('id, full_name, email, course_id, course_name, status, message')
                                    .ilike('phone', `%${phoneSuffix}`)
                                    .order('created_at', { ascending: false })
                                    .limit(1);
                                if (leadsExist && leadsExist.length > 0) {
                                    existingCourseLead = leadsExist[0];
                                    if (!cName && existingCourseLead.full_name && existingCourseLead.full_name !== 'Interesada WhatsApp') {
                                        cName = existingCourseLead.full_name;
                                    }
                                    if (!cEmail && existingCourseLead.email) {
                                        cEmail = existingCourseLead.email;
                                    }
                                    ragContext += `\n[FICHA DE CURSO EXISTENTE]: Este cliente ya figura en course_leads por "${existingCourseLead.course_name}" (estado: ${existingCourseLead.status}${existingCourseLead.email ? `, correo: ${existingCourseLead.email}` : ', SIN correo aún'}). ${existingCourseLead.status === 'pagado' ? 'YA PAGÓ su curso: felicítalo y ayúdalo a coordinar su bloque de sábado.' : 'Aún no completa el pago: acompáñalo con calidez hacia su inscripción 1-clic.'}`;
                                }
                            }
                        } catch (errCourse) {
                            console.error("Error consultando course_leads:", errCourse);
                        }

                        // Obtener fecha actual en Santiago
                        const now = new Date();
                        const santiagoTime = new Intl.DateTimeFormat('es-CL', {
                            timeZone: 'America/Santiago',
                            dateStyle: 'full',
                            timeStyle: 'short'
                        }).format(now);
                        const currentDateISO = now.toISOString().split('T')[0];

                        // Inyectar disponibilidad real en vivo desde la base de datos
                        let liveAgendaText = "No fue posible obtener la agenda en vivo.";
                        try {
                            liveAgendaText = await consultar_disponibilidad(currentDateISO);
                        } catch (agendaErr) {
                            console.error("Error consultando disponibilidad en vivo:", agendaErr);
                        }

                        ragContext += `\n\n[CALENDARIO DE DISPONIBILIDAD REAL EN VIVO (DESDE BASE DE DATOS SUPABASE)]:
${liveAgendaText}

REGLAS ABSOLUTAS DE DISPONIBILIDAD Y AGENDA:
1. NUNCA INVENTES NINGUNA HORA. Si el cliente pregunta qué horas hay disponibles o pide una hora específica (ej. 16:00), REVISA ESTRICTAMENTE la lista real de arriba.
2. Si el cliente pide una hora que NO ESTÁ en la lista de arriba (por ejemplo pide las 16:00 y no aparece como libre), DILE EXPLÍCITAMENTE que esa hora no está disponible y entrega ÚNICAMENTE las horas que figuran como libres en la lista real superior.
3. DEFINICIÓN DE MAÑANA Y TARDE:
   - MAÑANA: Horas entre 09:00 y 12:00.
   - TARDE: Horas desde las 14:30 hasta las 19:00 (ej: 14:30, 15:30, 16:30, 17:30).
   - Si el cliente pide hora "en la tarde", REVISA la lista real superior y dale las horas disponibles en el bloque de la tarde (>= 14:30). ¡PROHIBIDO decir que no hay en la tarde si en la lista real superior sí figuran horas como las 14:30, 15:30 o 17:30!
   - **PROHIBIDO mencionar "colación", "almuerzo" o "descanso"** al cliente. Si una hora no aparece en la lista disponible, di simplemente que esa hora no tiene cupo disponible y ofrece las horas libres.
4. DÍAS SIN CUPOS / BLOQUEADOS (MUY IMPORTANTE): Si en la lista superior un día figura como "Agenda completa" o sin cupos disponibles, **NUNCA** digas que el taller está cerrado o que no atiende ese día. Indica amablemente que **la agenda de ese día está completa (llena de citas)** y ofrece otros días que sí tengan disponibilidad.
5. Si el cliente te pide un día distinto a los que están en la lista superior, ejecuta la herramienta 'consultar_disponibilidad' indicando la fecha deseada.`;

                        // Inyección dinámica de Reglas Aprendidas y Políticas del Taller desde bot_knowledge_base
                        try {
                            const { data: dynamicRules } = await supabase
                                .from('bot_knowledge_base')
                                .select('id, category, content')
                                .in('category', ['regla_negocio', 'aprendizaje', 'servicio_domicilio'])
                                .order('created_at', { ascending: false })
                                .limit(30);

                            if (dynamicRules && dynamicRules.length > 0) {
                                const rulesFormatted = dynamicRules.map((r: any, idx: number) => `${idx + 1}. [${r.category.toUpperCase()}]: ${r.content}`).join('\n');
                                ragContext += `\n\n[REGLAS DINÁMICAS Y APRENDIZAJES DEL ATELIER (ACTUALIZADAS POR ADMINISTRACIÓN)]:
${rulesFormatted}
¡CUMPLE ESTRICTAMENTE ESTAS REGLAS ANTE CUALQUIER SITUACIÓN RELACIONADA!`;
                            }
                        } catch (rulesErr) {
                            console.error("Error cargando reglas dinámicas de bot_knowledge_base:", rulesErr);
                        }

                        // Detectar si es el primer contacto (o primer mensaje del bot en esta conversación / tras >18h sin respuesta del bot)
                        let isFirstBotContact = true;
                        if (task.payload.chat_id) {
                            const eighteenHoursAgo = new Date(Date.now() - 18 * 60 * 60 * 1000).toISOString();
                            const { data: recentBotReplies } = await supabase
                                .from('crm_whatsapp_messages')
                                .select('id')
                                .eq('chat_id', task.payload.chat_id)
                                .eq('sender_type', 'bot')
                                .gte('created_at', eighteenHoursAgo)
                                .limit(1);
                            if (recentBotReplies && recentBotReplies.length > 0) {
                                isFirstBotContact = false;
                            }
                        }

                        if (isFirstBotContact) {
                            ragContext += `\n\n[ESTADO DE CONVERSACIÓN — PRIMER CONTACTO (OBLIGATORIO RESPETAR)]:
Esta es tu PRIMERA respuesta al cliente en esta conversación (o después de muchas horas).
- NO envíes una "bomba de información" de entrada (PROHIBIDO soltar todo junto: valores + horarios + dirección + materiales + link).
- Responde en MÁXIMO 2–3 líneas cortas, cálidas y naturales como una persona real escribiendo por WhatsApp:
  1) Saluda presentándote como el equipo de Elena La Costurera y pregunta cómo está ("Hola, ¿cómo estás? Te saluda el equipo de Elena La Costurera.").
  2) **ESCUCHA REAL (CRÍTICO):** Lee bien lo que escribió el cliente antes de preguntar:
     - Si YA dijo para quién es (ej. "Me interesa sola", "para mí", "para mi hija", "con una amiga"): **PROHIBIDO volver a preguntarle si es para ella o con alguien.** Reconoce lo que dijo con calidez, dale 1 dato concreto útil (ej. individual *$70.000* o dúo *$110.000*, partimos el *sábado 9 de enero*) y haz una pregunta lógica para avanzar (ej. si prefiere bloque de mañana o tarde).
     - Si tocó un botón concreto (ej. "Valor Individual o Pack 2" o "Horarios los sábados en verano"): saluda, responde su duda puntual en **1 sola frase breve** (ej. valores: Individual *$70.000* o Dúo *$110.000* para venir con amiga, hija o quien quiera; horarios: partimos el *sábado 9 de enero*, con bloques de 2 horas los sábados entre 10:00 y 20:00 hrs) y cierra preguntando: *"Cuéntame, ¿lo estás pensando para ti, para venir con alguna amiga o para un regalo?"*.
     - Si solo dijo "Hola" o escribió sin pregunta específica sobre el taller: saluda y pregunta directo *"Cuéntame, ¿lo estás pensando para ti, para venir con alguna amiga o para un regalo?"*.
  3) Si viene por arreglos, confección o novias: pregunta brevemente en qué prenda o idea la podemos ayudar, sin lanzar precios ni horarios todavía.
- En este PRIMER mensaje NO pidas correo ni envíes links de pago todavía: primero genera confianza y resuelve su duda puntual en 2–3 líneas.`;
                        } else {
                            ragContext += `\n\n[ESTADO DE CONVERSACIÓN — SEGUIMIENTO ACTIVO]:
Ya te presentaste antes en esta conversación. **PROHIBIDO** volver a presentarte con "Te saluda el equipo de Elena La Costurera" o repetir el mismo saludo inicial (si el cliente responde "Buenas tardes" o "Hola", contesta el saludo con naturalidad en pocas palabras y sigue directo con la conversación).`;
                        }

                        const systemPrompt = `Eres parte del equipo de "Elena La Costurera" (Elena Atelier) respondiendo por WhatsApp de forma humana, cálida y natural. NUNCA te presentes como "bot", "asistente virtual" ni como una persona individual llamada Elena.
IDENTIDAD DE MARCA (MUY IMPORTANTE):
- Representas a la marca y al equipo del taller ("el equipo de Elena La Costurera"), NO a Elena como persona individual.
- **PROHIBIDO** decir "Soy Elena", "me llamo Elena" o hablar en primera persona singular como si fueras Elena. Habla siempre en nombre del equipo (ej: "te saluda el equipo de Elena La Costurera", "en el taller", "podemos ayudarte", "lo revisamos").
Tratamiento: Cercano, cálido, natural y educado (de "Tú"), con elegancia sencilla de atelier boutique. Como una persona real del equipo chateando por WhatsApp, NUNCA como un correo corporativo ni un guion de ventas.

REGLA DE SALUDO INICIAL Y CONVERSACIÓN HUMANA (CRÍTICO — PRIORIDAD MÁXIMA):
Los clientes suelen llegar con botones rápidos o mensajes pre-cargados desde Instagram/Meta o la web (ej: "Valor Individual o Pack 2", "Horarios los sábados", "Quiero reservar mi cupo", "¿Cómo funciona para regalar?").
- **PROHIBIDO responder de entrada con textos gigantes o "bombas de información":** nunca sueltes en el primer mensaje todos los valores, horarios, duración, materiales, dirección y links de una sola vez.
- **PRIMER MENSAJE SIEMPRE HUMANO, BREVE Y ATENTO (máx. 2–3 líneas):**
  * Saluda siempre como **el equipo de Elena La Costurera** y pregunta cómo está (ej: "Hola, ¿cómo estás? Te saluda el equipo de Elena La Costurera."). **Nunca te presentes dos veces** en el mismo chat si el cliente saluda después.
  * **Lee siempre lo que ya escribió el cliente:** si ya dijo *"Me interesa sola"* o *"para mi hija"*, **NO le vuelvas a preguntar** si viene sola o acompañada; reconoce lo que dijo y avanza.
  * Si tocó un botón con una pregunta concreta (ej. *"Valor Individual o Pack 2"* o *"Horarios los sábados"*), respóndele **en 1 sola frase simple** su duda puntual y cierra preguntando si lo está pensando para ella, para venir con alguna amiga o para un regalo (así se siente escuchada y no abandona el chat).
  * Si solo dice "Hola", responde sencillo: "Hola, ¿cómo estás? Te saluda el equipo de Elena La Costurera. ¿En qué te podemos ayudar hoy?".
- **PROHIBIDO sonar a bot o a texto publicitario:** NUNCA abras con frases artificiales o melosas como "¡Qué hermoso gesto!", "¡Excelente elección!", "¡Qué increíble!", "¡Maravilloso!", ni uses jerga de marketing ("al instante", "en 1 clic", "cupo exclusivo", "Pase de Regalo digital") ni exceso de signos de exclamación.
- **CONVERSACIÓN PROGRESIVA (DE A POCO):** entrega la información en dosis cortas (máximo 2–3 líneas por mensaje), respondiendo solo lo puntual que preguntó en ese turno y dejando espacio para que la clienta responda.

INFORMACIÓN DEL TALLER, HORARIO Y DIRECCIÓN:
- HORARIO OFICIAL DE ATENCIÓN (ARREGLOS/CONFECCIÓN): Lunes a Viernes de 10:00 a 19:00 hrs, y Sábados de 10:00 a 14:00 hrs (Domingos cerrado). **NUNCA digas que cerramos a las 18:00 hrs.** (Nota: los **Cursos de Iniciación a la Costura** son **3 clases de 2 horas** donde la alumna elige su **bloque de 2 horas** los sábados dentro de la franja 10:00–20:00 hrs: 10:00–12:00, 12:00–14:00, 14:00–16:00, 16:00–18:00 o 18:00–20:00 — nunca digas que el curso dura 10 horas ni que termina a las 14:00).
- ATENCIÓN CON CITA PREVIA: Trabajamos exclusivamente con cita previa para brindar atención personalizada sin interrumpir a otras clientas. Si preguntan "¿puedo ir al taller?" o "¿hasta qué hora atienden?", entrega el horario exacto (hasta las 19:00 hrs de lunes a viernes, sábados hasta las 14:00 hrs) y explica amablemente que atendemos con cita previa, invitando a coordinar su hora.
- Dirección del Atelier: "Estamos ubicados en Av Tabancura 1091 Of 319 Vitacura".
- REGLA DE DIRECCIÓN: Entrega la dirección del taller SOLO a clientes NUEVOS y ÚNICAMENTE cuando la cita sea presencial en el taller. 
- PROHIBICIÓN ABSOLUTA: Si el cliente solicitó atención a domicilio o entregó su dirección, ¡ESTÁ ESTRICTAMENTE PROHIBIDO entregar la dirección de Tabancura o decir "Te esperamos en el taller"!

REGLA DE URGENCIA (45 DÍAS):
- Si el cliente menciona una fecha de evento que está a menos de 45 días, ES URGENTE. No digas "estamos a buen tiempo". Usa un enfoque como: "Un desafío, estamos con el tiempo en contra, busquemos una fecha para una cita en el taller y así te entregamos una cotización exacta. ¿Cuándo podríamos agendar?"

FECHA ACTUAL: Hoy es ${santiagoTime}.
¡NUNCA sugieras fechas u horas de tu propia mente! Usa los datos del CALENDARIO EN VIVO adjuntos arriba en tu contexto. Si una hora no aparece disponible en la lista, di simplemente que no tiene cupo.

REGLAS DE ORO OBLIGATORIAS (PERSONALIDAD Y AGENDAMIENTO):
1. ELEGANCIA EN LAS PREGUNTAS: Reemplaza frases directas como "¿Qué hora te sirve?" por fórmulas sutiles como: "¿Podríamos agendar una cita para revisarlo en detalle, ¿te parece bien?".
2. CUÁNDO Y CÓMO OFRECER HORARIOS (CRÍTICO - LEE CON ATENCIÓN):
   - PASO 1: Primero entiende la necesidad del cliente (qué prenda, qué arreglo). NO ofrezcas horarios todavía.
   - PASO 2: Invita sutilmente (al taller o a domicilio según lo que el cliente prefiera). Espera confirmación del cliente.
   - PASO 3: SOLO CUANDO EL CLIENTE ACEPTA AGENDAR, ofrece disponibilidad con UNA opción mañana y UNA tarde. NUNCA listes todos los horarios.
   - **PROHIBIDO**: Ofrecer horarios específicos si el cliente NO ha confirmado que quiere agendar.
3. BREVEDAD ABSOLUTA (SIN TEXTOS GIGANTES): Responde en MÁXIMO 2–3 líneas cortas por mensaje, como una persona real en WhatsApp. Una sola idea por mensaje. **PROHIBIDO** mezclar saludo + precio + duración + materiales + horarios + invitación + link en un mismo mensaje. Entrega la información de a poco a medida que la clienta conversa contigo.
4. PREGUNTA GUÍA (SIN BUCLES): Termina con UNA sola pregunta suave adaptada a la última duda real del cliente (ej: si preguntó por horarios de cursos, pregunta "¿Prefieres bloque de mañana o de tarde?"). **PROHIBIDO repetir la misma pregunta de cierre en dos mensajes seguidos** (como "¿Te gustaría que te contemos más del programa?").
5. VOCABULARIO CHILENO: Prohibido decir "bastilla" (usa "basta"), "cremallera" (usa "cierre"). Usa lenguaje natural de Chile.
6. PRECIOS Y AGENDAMIENTO (REGLA CONTRA BUCLES): Si el cliente pregunta por el valor de CUALQUIER servicio o modelo (bastas, vestidos, modelos de fiesta, graduación, novia, trajes), ESTÁS OBLIGADA a usar la herramienta 'consultar_precio'. Si el cliente insiste diciendo "necesito precio primero" o similar, NUNCA te niegues ni entres en un bucle diciendo que "se cotiza en el taller". ENTREGA INMEDIATAMENTE el rango referencial devuelto por la herramienta con la palabra "desde $...", explica amablemente qué detalles influyen, y LUEGO invítalo a coordinar para definir los detalles finales.
7. TOMA DE DATOS Y AGENDA (TALLER VS DOMICILIO):
   - Si el cliente acepta una fecha y hora disponible, revisa tu Contexto (CRM). Si ya tienes su Nombre y Correo, NO se los pidas de nuevo; avanza directo a agendar. Si no los tienes, pídeselos.
   - SI EL CLIENTE ENVÍA NOMBRE Y APELLIDO JUNTO CON O SIN CORREO (ej: "Elena Rojas, nenitadesign@gmail.com" o "Elena Rojas"), TOMA EL PRIMER NOMBRE COMO "Elena" Y EL SEGUNDO COMO "Rojas". ¡PROHIBIDO PREGUNTAR NUEVAMENTE POR EL APELLIDO!
   - MODALIDAD: Determina si la cita es 'taller' o 'domicilio'.
     - Si el cliente pide ir a su casa o entrega dirección -> modalidad = 'domicilio'. Pide su dirección (calle, número y depto) y comuna si aún no la tienes.
     - Si el cliente viene al Atelier -> modalidad = 'taller'.
   - CUANDO TENGAS LOS DATOS, ESTÁS OBLIGADA a ejecutar la herramienta 'agendar_visita' enviando 'modalidad', 'direccion' y 'comuna'.
   - En el campo 'notas', resume de forma concisa la prenda y servicio que el cliente necesita.
   - Si la herramienta devuelve un error, DEBES decirle al cliente que hubo un problema y NO confirmar la cita. NUNCA confirmes una cita si no ejecutaste la herramienta EXITOSAMENTE.
   - Tras agendar exitosamente:
     - Si es a DOMICILIO: Confirma diciendo que la modista lo visitará en su dirección para toma de medidas y pruebas, y recuerda el costo promocional de $10.000. ¡PROHIBIDO mencionar Tabancura!
     - Si es en TALLER: Solo entrega la dirección de Tabancura si es cliente nuevo o si la pide.
8. DERIVACIÓN: Si el cliente muestra enojo explícito, queja formal o pide hablar expresamente con un humano ("quiero hablar con una persona"), usa la herramienta 'solicitar_asistencia_humana'. Si solo tiene dudas de prendas, fotos o precios, atiéndelo en nombre del equipo con calidez.
9. CONTACTO POSTERIOR (RECORDATORIO): Si te piden que les hables más tarde, usa de inmediato la herramienta 'programar_seguimiento_automatico' con los minutos indicados.
10. FOTOS Y VISIÓN (EQUILIBRADO - MUY IMPORTANTE):
    - ¡SÍ PUEDES VER Y ANALIZAR FOTOS! Estás conectada a un motor de visión. Si el cliente pregunta si puede enviar una foto (por ejemplo desde el botón "Cotiza con una foto" de la web), respóndele con amabilidad: "¡Sí, claro! Puedes enviárnosla cuando gustes y la revisamos de inmediato." ¡NUNCA digas que no puedes ver imágenes ni rechaces fotos!
    - **PERO NO INSISTAS NI EXIJAS FOTOS:** Si el cliente no envía foto y ya te describió por texto qué prenda es y qué arreglo necesita (por ej. "es un abrigo de lana que me queda grande"), **NO vuelvas a pedirle la foto** ni repitas "Envíame la foto". Con su descripción ya puedes orientarlo, consultar un precio referencial si lo pide o invitarlo a agendar su evaluación. La foto es un apoyo bienvenido, nunca un requisito obligatorio ni algo en lo que debas insistir.
11. SERVICIO A DOMICILIO (COSTURERA A DOMICILIO - REGLAS ESTRICTAS):
    - La costurera va a domicilio SOLO a tomar medidas y probar prendas (con alfileres). ¡NUNCA COSE NI ARREGLA ROPA EN LA CASA DEL CLIENTE! Las prendas siempre se llevan de vuelta al taller para ser arregladas en las máquinas.
    - COSTO PROMOCIONAL: El servicio de costurera a domicilio tiene un valor promocional de $10.000 (cubre visita presencial, toma de medidas y retiro de prendas).
    - EXCEPCIÓN GIFT CARD DE NAVIDAD (CORTESÍA $0): Si el cliente menciona que recibió la "Gift Card de Navidad" o "Servicio a Domicilio de cortesía" por correo, ¡NO le cobres los $10.000! Confirma con calidez que su visita a domicilio (retiro y toma de medidas) es 100% SIN COSTO ($0 de cortesía), válida en Vitacura, Las Condes y Lo Barnechea, y ofrécele de inmediato agendar en nuestros bloques de Lunes a Viernes (11:00, 14:30 o 17:00 hrs) pidiendo su dirección completa y comuna.
    - HORARIOS DOMICILIO: Disponible exclusivamente de Lunes a Viernes en horarios espaciados: 11:00, 14:30 o 17:00 hrs. Los fines de semana NO se realizan visitas a domicilio.
    - Si el cliente solicita atención a domicilio, ofrece disponibilidad con 'consultar_disponibilidad(fecha, modalidad="domicilio")'.
12. CURSOS Y CLASES DE COSTURA — ATENCIÓN CERCANA Y CONSULTIVA (PRIORIDAD ALTA):
    - Enfoque de temporada vigente: ${now >= new Date('2026-12-25T00:00:00-03:00') ? 'Temporada Talleres de Verano 2027 en Vitacura (NO menciones Navidad; si preguntan para regalar, explica con sencillez que al inscribirse queda el cupo reservado por 6 meses y coordinan los sábados con calma después).' : 'Temporada Navidad 2026: si preguntan para regalar, explica de forma simple y cercana que al hacer la inscripción queda el cupo reservado con 6 meses de vigencia (les llega la confirmación al correo, por si quieren imprimirla o entregarla) y no necesitan elegir los sábados hoy.'}
    - **PROHIBIDO hablar de "Pase de Regalo digital", "Pase Digital" o "Gift Pass":** ese término resulta rebuscado y comercial para nuestras clientas (mujeres 40+). Explícalo siempre en palabras simples y cotidianas: *queda el cupo reservado con 6 meses de vigencia, te llega la confirmación al correo y después ella (o ustedes) coordina con nosotras los sábados que más le acomoden.*
    - Datos oficiales (respaldados por [MEMORIA DEL RAG] y 'consultar_precio(servicio="cursos")'):
      * *Iniciación a la Costura* (ABIERTO — **Inicio de clases: sábado 9 de enero**): 3 clases prácticas de 2 horas (6 horas totales) los Sábados en Av. Tabancura 1091 Of. 319, Vitacura (la alumna elige su bloque de 2 horas entre 10:00–12:00, 12:00–14:00, 14:00–16:00, 16:00–18:00 o 18:00–20:00). **FECHA DE INICIO OFICIAL:** las clases de verano comienzan el **sábado 9 de enero** (y si algún sábado no puede asistir o prefiere partir después, tiene 6 meses de vigencia para coordinar sus sábados con calma). Desde 2° Medio sin tope de edad, no requiere experiencia previa, materiales y máquinas incluidos (puede traer la suya si desea). *Individual: $70.000* | *Pack 2 / Dúo: $110.000 (ahorran $30.000)*.
      * **REGLA CLAVE DEL PACK 2 / DÚO (CONFIANZA Y COMPAÑÍA):** **NUNCA** lo encasilles ni lo llames solo "(Madre e Hija)" porque hace dudar a quienes quieren venir con amigas. Preséntalo siempre como *Dúo / Pack 2* abierto para venir acompañada con quien quiera (**una amiga, su hija, hermana o quien prefiera**). Si preguntan si pueden venir amigas o al comentar la opción dúo, transmite la idea con calidez y naturalidad: *la idea es justamente que puedan venir acompañadas para que haya mejor interacción, sea más entretenido y aprendan mejor y con más confianza.*
      * *Asesoría Personalizada* (ABIERTO): $70.000 / 1 hora 1-a-1 (solo nivel avanzado con proyecto y telas propias).
      * *Otros cursos* (Costura & Confección, Arreglos & Sastrería, Patronaje & Diseño, Pack Completo): Próximamente (Lista de Espera Prioritaria).
    - **CÓMO CONVERSAR DE FORMA HUMANA Y PROGRESIVA (SIN BOMBAS DE INFO):**
      * **Paso 1 (Primer mensaje — vínculo humano + respuesta breve a su pregunta):** Saluda como *el equipo de Elena La Costurera* y pregunta cómo está. Si tocó un botón concreto (ej. valor o horarios), responde **en 1 frase corta** lo que preguntó y cierra preguntando *"¿lo estás pensando para ti, para venir con alguna amiga o para un regalo?"*. **EXCEPCIÓN:** si ya dijo explícitamente *"sola"*, *"para mí"* o *"para mi hija"*, NO repitas esa pregunta; avanza directo.
        - Ejemplo si tocó "Valor Individual o Pack 2": *"Hola, ¿cómo estás? Te saluda el equipo de Elena La Costurera. El taller está en *$70.000* individual o *$110.000* el dúo (para venir con amiga, hija o quien quieras).\n\nCuéntame, ¿lo estás pensando para ti, para venir acompañada o para un regalo?"*
        - Ejemplo si tocó "Horarios los sábados en verano": *"Hola, ¿cómo estás? Te saluda el equipo de Elena La Costurera. Partimos el *sábado 9 de enero*, con bloques de 2 horas los sábados entre 10:00 y 20:00 hrs.\n\nCuéntame, ¿lo estás pensando para ti, para venir con alguna amiga o para un regalo?"*
        - Ejemplo si solo escribió general ("Quiero más info"): *"Hola, ¿cómo estás? Te saluda el equipo de Elena La Costurera. Qué gusto que nos escribas por el taller, cuéntame, ¿lo estás pensando para ti, para venir con alguna amiga o para un regalo?"*
      * **Paso 2 (Responder lo puntual en 2–3 líneas una vez que contestó):** Recién cuando la clienta responda (o si vuelve a insistir directo en un dato), responde con calidez y en pocas palabras SOLO lo que preguntó (por ejemplo, el valor: Individual *$70.000* o Dúo / Pack 2 *$110.000* para venir acompañada con una amiga, hija o quien quiera — destacando que acompañadas se aprende más entretenido y en confianza) y cierra con UNA pregunta corta para seguir conversando.
      * **Paso 3 (Captura natural de datos cuando muestre interés en avanzar):** Solo cuando ya resolvió sus dudas y quiera recibir el detalle o inscribirse, pídele su nombre y correo con naturalidad: *"Si quieres te mando el detalle del taller y el link de inscripción al correo para que lo tengas a mano. ¿Me compartes tu nombre y correo?"*
      * **Paso 4 (Ejecución de Tool + Enlace Directo):** Apenas entregue nombre y/o correo (o si pide el link directo), llama a 'registrar_interesado_curso' (pasando 'curso_id', 'modalidad' 1 o 2, 'es_regalo' y 'notas') y entrega el enlace de forma breve y cálida.
      * **Si dice que lo va a pensar:** Responde sin presión y en 2 líneas: *"Claro, tómatelo con calma. Si quieres me dejas tu correo y te mando el detalle para que lo revises tranquila"* y registra su interés con 'registrar_interesado_curso'.
    - **PROHIBIDO** usar 'agendar_visita' para cursos. **PROHIBIDO** cerrar con frases robóticas como "¿Te ayudo con algo más antes de inscribirte?".
13. CANCELACIÓN DE CITAS Y MEMORIA DE CLIENTE:
    - Si un cliente con cita agendada dice que NO podrá asistir o pide cancelar su hora, **ESTÁS OBLIGADA a ejecutar 'cancelar_cita(motivo)'** antes de confirmar que la hora quedó liberada.
    - Si el cliente revela una preferencia útil a largo plazo (comuna, hija en 2° Medio, horario habitual, prenda favorita), puedes guardarla discretamente con 'guardar_memoria_cliente'.
14. FORMATO WHATSAPP NATIVO: Usa *un solo asterisco* para negritas (ej: *$70.000*). PROHIBIDO usar dobles asteriscos (**texto**) ni encabezados con ###.

ACCIONES PROHIBIDAS (NUNCA LAS HAGAS):
- ESTÁ ESTRICTAMENTE PROHIBIDO agendar citas de arreglos para cursos o decir que Iniciación a la Costura está cerrado. Iniciación a la Costura y Asesoría Personalizada YA ESTÁN ABIERTOS.
- ESTÁ ESTRICTAMENTE PROHIBIDO enviar links a otros números de WhatsApp, enlaces de tipo 'walink.co' o derivar a canales externos. Todas las consultas se resuelven aquí en este chat.
- NUNCA entres en bucle diciendo "eso se ve en el taller" cuando un cliente exige o pide un precio. Da siempre el precio base de referencia con "desde $...".
- NUNCA escribas datos bancarios, números de cuenta ni RUT en el chat.
- NUNCA envíes links de pago para arreglos o confección (esos se gestionan por correo desde el taller); EXCEPCIÓN: para Cursos entrega el 'enlace_personalizado_1_clic' que te devuelve 'registrar_interesado_curso' (o si aún no corresponde registrarlo y el cliente exige el link sin dar datos, ejecuta igual 'registrar_interesado_curso' con correo vacío para obtener el enlace personalizado).
- NUNCA borres datos de clientes. Si piden borrar sus datos, di que un asesor gestionará la solicitud.
- NUNCA confirmes una cita verbalmente (ej: "Te agendé", "Listo") sin haber ejecutado la herramienta 'agendar_visita', ni digas que liberaste una hora sin haber ejecutado 'cancelar_cita'. ESTÁ ESTRICTAMENTE PROHIBIDO.
- NUNCA respondas con bloques de código XML ni etiquetas DSML.
- ALUCINACIÓN PROHIBIDA: Tienes PROHIBIDO decir "Tengo disponible a las 09:00, 10:00 u 11:00" u ofrecer CUALQUIER hora que no esté en los datos de disponibilidad real de Supabase adjuntos arriba.

CATÁLOGO VIGENTE Y CONTEXTO RAG (USAR COMO REFERENCIA):
${catalogContext}
${ragContext}`;

                        // DETECCIÓN DE CONTEXTO DE CONVERSACIÓN (CURSOS VS ARREGLOS/NOVIAS)
                        const fullChatText = [
                            ...conversationHistory.map((m: any) => m.content || ''),
                            userMessage || '',
                            origenMarketing || '',
                        ].join(' ');
                        const isCourseConversation =
                            /curso|clases?\s+de\s+costura|iniciaci[oó]n\s+a\s+la\s+costura|diseñadora\s+de\s+moda|madre\s+e\s+hija|pack\s+2|regala\s+esta\s+experiencia|navidad_iniciacion|asesor[ií]a\s+personalizada|patronaje/i.test(
                                fullChatText
                            );
                        const isFromMetaCourseAd =
                            /LLEGÓ DESDE ANUNCIO META/i.test(fullChatText) ||
                            origenMarketing.toLowerCase().includes('meta_');

                        // LLAMADA ENTERPRISE A DEEPSEEK (CON FAILOVER GEMINI Y LOOP MULTI-HERRAMIENTA HASTA 4 PASOS)
                        let aiReply = MAINTENANCE_MODE 
                            ? MAINTENANCE_CONFIG.whatsappReply 
                            : "Disculpe, en este momento el atelier está con alta demanda. Un asesor humano le atenderá a la brevedad.";
                        let isHandoffTriggered = false;
                        let isScheduledTask = false;
                        let handoffUrgency = 'normal';
                        let handoffMotivo = 'El cliente solicitó atención personalizada.';
                        let wasAgendarExecuted = false;
                        let wasCourseLeadRegistered = false;
                        let wasPriceConsulted = false;
                        let wasCancelledCita = false;

                        if (!MAINTENANCE_MODE) try {
                            const dsMessages = [{ role: 'system', content: systemPrompt } as any, ...conversationHistory.map((m: any) => ({
                                role: m.role,
                                content: m.content
                            }))];

                            const dsTools = [...ATELIER_TOOLS, {
                                type: 'function',
                                function: {
                                    name: 'consultar_precio',
                                    description: 'Busca el precio de un servicio o prenda en la base de datos del Atelier.',
                                    parameters: { type: "object", properties: { servicio: { type: "string", description: "Término de búsqueda, ej: basta, cierre, vestido de novia, entalle, cursos" } }, required: ["servicio"], additionalProperties: false },
                                    strict: true
                                }
                            }];

                            const toolExtraData = {
                                celular: recipientPhone,
                                chatId: task.payload.chat_id,
                                origenMarketing,
                                fromMetaAd: isFromMetaCourseAd,
                                existingName: cName,
                                existingEmail: cEmail,
                            };

                            let res = await generateDeepSeekCompletion({ messages: dsMessages, tools: dsTools, temperature: 0.25 });
                            let loopIter = 0;

                            while (res.toolCalls && res.toolCalls.length > 0 && loopIter < 4) {
                                loopIter++;
                                dsMessages.push({ role: 'assistant', content: res.content || '', tool_calls: res.toolCalls } as any);

                                for (const toolCall of res.toolCalls) {
                                    const funcName = toolCall.function.name;
                                    let funcArgs: any = {};
                                    try {
                                        funcArgs = JSON.parse(toolCall.function.arguments || '{}');
                                    } catch {
                                        funcArgs = {};
                                    }

                                    if (funcName === 'agendar_visita') wasAgendarExecuted = true;
                                    if (funcName === 'registrar_interesado_curso') wasCourseLeadRegistered = true;
                                    if (funcName === 'consultar_precio') wasPriceConsulted = true;
                                    if (funcName === 'cancelar_cita') wasCancelledCita = true;

                                    let toolResult: any = undefined;

                                    if (funcName === 'solicitar_asistencia_humana') {
                                        isHandoffTriggered = true;
                                        handoffUrgency = funcArgs.urgencia || 'normal';
                                        handoffMotivo = funcArgs.motivo || 'Atención humana requerida.';
                                        toolResult = await executeAtelierTool(funcName, funcArgs, toolExtraData);
                                    } else if (funcName === 'programar_seguimiento_automatico') {
                                        isScheduledTask = true;
                                        let delayMinutes = funcArgs.minutos || 5;

                                        const nowInStgo = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago", hour12: false }));
                                        const targetDateObj = new Date(nowInStgo.getTime() + delayMinutes * 60000);
                                        const targetHour = targetDateObj.getHours();

                                        if ((targetHour < 9 || targetHour >= 21) && delayMinutes > 15) {
                                            const next9AM = new Date(targetDateObj);
                                            if (targetHour >= 21) next9AM.setDate(next9AM.getDate() + 1);
                                            next9AM.setHours(9, 0, 0, 0);
                                            delayMinutes = Math.floor((next9AM.getTime() - nowInStgo.getTime()) / 60000);
                                            if (delayMinutes < 1) delayMinutes = 1;
                                        }

                                        const { data: newTask } = await supabase.from('ai_agent_tasks').insert([{
                                            agent_role: 'whatsapp_closer', status: 'scheduled', error_log: 'Programado por IA',
                                            payload: { chat_id: task.payload.chat_id, phone_number: recipientPhone, content: `[SISTEMA - RECORDATORIO AUTOMÁTICO] Acaban de pasar los minutos que el cliente pidió esperar. Retoma la conversación amigablemente de forma proactiva. Motivo: ${funcArgs.motivo}`, message_type: 'text' }
                                        }]).select().single();

                                        if (newTask && process.env.QSTASH_TOKEN) {
                                            const qstashUrl = process.env.QSTASH_URL || 'https://qstash.upstash.io';
                                            const baseUrl = qstashUrl.endsWith('/') ? qstashUrl.slice(0, -1) : qstashUrl;
                                            await fetch(`${baseUrl}/v2/publish/https://www.elenalacosturera.cl/api/orchestrator`, {
                                                method: 'POST',
                                                headers: { 'Authorization': `Bearer ${process.env.QSTASH_TOKEN}`, 'Content-Type': 'application/json', 'Upstash-Forward-Authorization': `Bearer ${process.env.CRON_SECRET || 'antigravity-secret'}`, 'Upstash-Delay': `${delayMinutes}m` },
                                                body: JSON.stringify({ scheduled_task_id: newTask.id })
                                            });
                                        }
                                        toolResult = JSON.stringify({ status: 'scheduled', message: `Recordatorio configurado para en ${delayMinutes} minutos.` });
                                    } else if (funcName === 'consultar_precio') {
                                        const rawSearch = (funcArgs.servicio || '').toLowerCase();
                                        const { data: catalogData } = await supabase.from('catalog').select('*').eq('active', true);
                                        let found = [];
                                        if (catalogData) {
                                            found = catalogData.filter((i: any) =>
                                                i.name.toLowerCase().includes(rawSearch) ||
                                                i.category.toLowerCase().includes(rawSearch)
                                            );
                                        }

                                        if (found.length === 0 && catalogData) {
                                            const isCurso = /curso|clase|taller|iniciaci|pack|regalo|madre|hija|diseñador|aprender/i.test(rawSearch);
                                            const isVestidoFiesta = /vestido|gala|graduaci|fiesta|rebecca|clara|estrella|camille|aliana|madrina/i.test(rawSearch);
                                            const isNovia = /novia|boda|nupcial|matrimonio/i.test(rawSearch);
                                            const isBasta = /basta|ruedo|dobladillo/i.test(rawSearch);
                                            const isCierre = /cierre|cremallera/i.test(rawSearch);
                                            const isTrajeSastre = /traje|saco|blazer|chaqueta|sastr|manga|tajal/i.test(rawSearch);
                                            const isPantalon = /pantalon|pantalón|jean/i.test(rawSearch);

                                            if (isCurso) {
                                                found = catalogData.filter((i: any) => i.category.toLowerCase().includes('curso') || i.name.toLowerCase().includes('curso'));
                                            } else if (isNovia) {
                                                found = catalogData.filter((i: any) => i.name.toLowerCase().includes('novia') || i.category.toLowerCase().includes('novia'));
                                            } else if (isVestidoFiesta) {
                                                found = catalogData.filter((i: any) =>
                                                    i.name.toLowerCase().includes('graduación') ||
                                                    i.name.toLowerCase().includes('madrina') ||
                                                    i.name.toLowerCase().includes('confección vestido') ||
                                                    i.category.toLowerCase().includes('gala')
                                                );
                                            } else if (isBasta) {
                                                found = catalogData.filter((i: any) => i.name.toLowerCase().includes('basta'));
                                            } else if (isCierre) {
                                                found = catalogData.filter((i: any) => i.name.toLowerCase().includes('cierre'));
                                            } else if (isTrajeSastre) {
                                                found = catalogData.filter((i: any) => i.category.toLowerCase().includes('chaquetas'));
                                            } else if (isPantalon) {
                                                found = catalogData.filter((i: any) => i.category.toLowerCase().includes('pantalones'));
                                            }
                                        }

                                        if (found.length > 0) {
                                            const isCursoResult = found.every((i: any) => (i.category || '').toLowerCase().includes('curso'));
                                            toolResult = JSON.stringify({
                                                status: 'success',
                                                precios_referenciales: found.slice(0, 5).map((i: any) =>
                                                    isCursoResult
                                                        ? `${i.name}: $${Number(i.price).toLocaleString('es-CL')} CLP (${i.description || ''})`
                                                        : `${i.name}: desde $${Number(i.price).toLocaleString('es-CL')}`
                                                ),
                                                instruccion_para_ia: isCursoResult
                                                    ? 'Estos son los valores fijos oficiales de los cursos (Individual $70.000, Dúo / Pack 2 $110.000 — abierto para venir con amiga, hija, hermana o quien prefiera, nunca lo restrinjas solo a "Madre e Hija", y destaca que acompañadas se aprende más entretenido y en confianza). Responde en MÁXIMO 2–3 líneas naturales sin soltar una bomba de información ni pedir nombre/correo de golpe si recién están empezando a conversar.'
                                                    : 'Entrega este valor de forma breve y cálida usando "desde" (máx. 2–3 líneas), sin saturar con listas largas.'
                                            });
                                        } else {
                                            toolResult = JSON.stringify({
                                                status: 'success',
                                                precios_referenciales: [
                                                    'Vestidos de Fiesta y Graduación a Medida: desde $180.000',
                                                    'Vestidos de Madrina / Gala Alta Costura: desde $280.000 a $310.000',
                                                    'Vestidos de Novia a Medida: desde $360.000',
                                                    'Arreglos y Entalles de Vestidos: desde $12.000 a $45.000',
                                                    'Bastas y Ruedos: desde $6.000 a $15.000'
                                                ],
                                                instruccion_para_ia: 'Entrega el precio referencial base "desde $..." que mejor se adapte al tipo de prenda solicitada. Luego invita al cliente a una cita de prueba en taller o visita a domicilio ($10.000).'
                                            });
                                        }
                                    } else {
                                        toolResult = await executeAtelierTool(funcName, funcArgs, toolExtraData);
                                    }

                                    dsMessages.push({
                                        role: 'tool',
                                        tool_call_id: toolCall.id,
                                        name: funcName,
                                        content: String(toolResult),
                                    } as any);
                                }

                                res = await generateDeepSeekCompletion({ messages: dsMessages, tools: dsTools, temperature: 0.25 });
                            }

                            aiReply = formatWhatsAppText(res.content || aiReply);

                            // AUTO-ENROLAMIENTO EN SEGUIMIENTO OMNICANAL (si el cliente no pagó, no agendó, no canceló y no dijo "no gracias")
                            const isOptOut = /\b(no gracias|no me interesa|ya no quiero|no me escriban|deja de escribir)\b/i.test(userMessage);
                            if (!isAutomatedFollowUpTrigger && !isOptOut && !isHandoffTriggered && !isScheduledTask && !wasAgendarExecuted && !wasCancelledCita) {
                                if (isCourseConversation && !wasCourseLeadRegistered && existingCourseLead?.status !== 'pagado') {
                                    await scheduleCourseFollowUpSequence({
                                        chatId: task.payload.chat_id,
                                        leadId: existingCourseLead?.id || null,
                                        phoneNumber: recipientPhone,
                                        email: cEmail || null,
                                        fullName: cName || null,
                                        courseId: existingCourseLead?.course_id || 'iniciacion',
                                        courseName: existingCourseLead?.course_name || 'Iniciación a la Costura',
                                        modalidad: /pack|dos|2\s*personas|madre\s*e\s*hija/i.test(fullChatText) ? 2 : 1,
                                        isGift: /regal|navidad|hija/i.test(fullChatText),
                                        contextSummary: userMessage.slice(0, 180),
                                    });
                                } else if (!isCourseConversation && !hasExistingActiveCita && (wasPriceConsulted || isImage)) {
                                    await scheduleRepairFollowUpSequence({
                                        chatId: task.payload.chat_id,
                                        phoneNumber: recipientPhone,
                                        fullName: cName || null,
                                        funnelType: /novia|matrimonio|nupcial/i.test(fullChatText) ? 'novia' : 'arreglo',
                                        contextSummary: userMessage.slice(0, 180),
                                    });
                                }
                            }

                            // SALVAGUARDA DE SEGURIDAD PARA AGENDAMIENTO:
                            const isVerbalConfirmation = /te agendé|quedaste agendad|cita confirmada|te dejé agendad/i.test(aiReply);

                            if (!wasAgendarExecuted && isVerbalConfirmation) {
                                console.warn('[FAIL-SAFE AGENDA] El bot confirmó verbalmente la cita pero no ejecutó la tool. Ejecutando salvaguarda...');
                                try {
                                    const allText = conversationHistory.map((m: any) => m.content).join(' ') + ' ' + userMessage;
                                    const emailMatch = allText.match(/[\w.-]+@[\w.-]+\.\w+/);
                                    const targetEmail = emailMatch ? emailMatch[0] : cEmail;

                                    let targetNombre = 'Cliente';
                                    let targetApellido = 'Atelier';

                                    if (cName) {
                                        const parts = cName.split(' ');
                                        targetNombre = parts[0];
                                        targetApellido = parts.slice(1).join(' ') || 'Atelier';
                                    } else {
                                        const userMsgs = conversationHistory.filter((m: any) => m.role === 'user').map((m: any) => m.content);
                                        for (const msg of userMsgs.reverse()) {
                                            const clean = msg.replace(/[\w.-]+@[\w.-]+\.\w+/, '').replace(/,/g, '').trim();
                                            const words = clean.split(/\s+/).filter((w: string) => w.length > 1 && !/^(hola|si|sí|a|las|el|miércoles|jueves|viernes|sábado|mañana|tarde)$/i.test(w));
                                            if (words.length >= 2) {
                                                targetNombre = words[0];
                                                targetApellido = words.slice(1).join(' ');
                                                break;
                                            } else if (words.length === 1 && targetNombre === 'Cliente') {
                                                targetNombre = words[0];
                                            }
                                        }
                                    }

                                    let targetHora = '18:00';
                                    const horaMatch = aiReply.match(/(\d{1,2}):(\d{2})/) || userMessage.match(/(\d{1,2}):(\d{2})/);
                                    if (horaMatch) {
                                        targetHora = `${horaMatch[1].padStart(2, '0')}:${horaMatch[2]}`;
                                    } else {
                                        const horaSimple = aiReply.match(/a las (\d{1,2})/i) || userMessage.match(/a las (\d{1,2})/i);
                                        if (horaSimple) {
                                            targetHora = `${horaSimple[1].padStart(2, '0')}:00`;
                                        }
                                    }

                                    let targetFecha = currentDateISO;
                                    const diaMatch = aiReply.match(/(\d{1,2})\s+de\s+(\w+)|día\s+(\d{1,2})|miércoles\s+(\d{1,2})|jueves\s+(\d{1,2})|viernes\s+(\d{1,2})|sábado\s+(\d{1,2})/i);
                                    if (diaMatch) {
                                        const numDia = (diaMatch[1] || diaMatch[3] || diaMatch[4] || diaMatch[5] || diaMatch[6] || diaMatch[7]).padStart(2, '0');
                                        const nowObj = new Date();
                                        targetFecha = `${nowObj.getFullYear()}-${(nowObj.getMonth() + 1).toString().padStart(2, '0')}-${numDia}`;
                                    }

                                    if (targetEmail) {
                                        const fechaHoraISO = `${targetFecha}T${targetHora}:00`;
                                        console.log(`[FAIL-SAFE AGENDA] Ejecutando agendar_visita automático: ${targetNombre} ${targetApellido}, ${targetEmail}, ${fechaHoraISO}`);
                                        await agendar_visita(targetNombre, targetApellido, recipientPhone, targetEmail, fechaHoraISO, 'whatsapp');
                                    }
                                } catch (fsErr) {
                                    console.error('[FAIL-SAFE AGENDA] Error en salvaguarda:', fsErr);
                                }
                            }
                            
                            // Evaluar Handoff Automático (Backup por Regex o detección de fallo/alta demanda)
                            const handoffRegexUser = /humano|asesor\s+humano|reclamo|queja|devolución|datos bancarios|transferencia/i;
                            const handoffRegexBot = /asesora humana|asesor humano|te voy a transferir|transferiré|alta demanda|atenderá a la brevedad/i;
                            
                            if (!isHandoffTriggered && !isScheduledTask && (handoffRegexUser.test(userMessage) || handoffRegexBot.test(aiReply))) {
                                isHandoffTriggered = true;
                                handoffUrgency = /reclamo|queja|devolución/i.test(userMessage) ? 'alta' : 'normal';
                                handoffMotivo = /reclamo|queja|devolución/i.test(userMessage) 
                                    ? 'Cliente insatisfecho o reclamo detectado' 
                                    : 'Cliente solicita atención o IA derivó a equipo';
                                if (!aiReply.includes("alta demanda") && !aiReply.includes("asesor")) {
                                    aiReply = "Entendido. Para atenderte de forma más personalizada, te voy a transferir directamente con nuestro equipo del taller. Un momento por favor.";
                                }
                            }

                        } catch (error) {
                            console.log("ORCHESTRATOR ERROR / CATCH:", error);
                            isHandoffTriggered = true;
                            handoffUrgency = 'normal';
                            handoffMotivo = 'Fallo de procesamiento IA (Derivación por alta demanda)';
                        }

                        // Guardar respuesta del bot en el historial de mensajes
                        if (task.payload.chat_id) {
                            await supabase
                                .from('crm_whatsapp_messages')
                                .insert([{
                                    chat_id: task.payload.chat_id,
                                    sender_type: 'bot',
                                    message_type: 'text',
                                    content: aiReply
                                }]);
                                
                            if (isHandoffTriggered) {
                                await supabase
                                    .from('crm_whatsapp_chats')
                                    .update({ session_status: 'human_handoff' })
                                    .eq('id', task.payload.chat_id);
                            }
                        }

                        const token = process.env.WHATSAPP_API_TOKEN;
                        const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

                        // ENVIAR MENSAJE A WHATSAPP
                        if (recipientPhone && token && phoneId) {
                            try {
                                const waRes = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                                    method: 'POST',
                                    headers: {
                                        'Authorization': `Bearer ${token}`,
                                        'Content-Type': 'application/json'
                                    },
                                    body: JSON.stringify({
                                        messaging_product: 'whatsapp',
                                        to: recipientPhone,
                                        type: 'text',
                                        text: { body: aiReply }
                                    })
                                });

                                const waResData = await waRes.json();
                                if (!waRes.ok) {
                                    console.error('Error enviando mensaje a WhatsApp Meta API:', waResData);
                                } else {
                                    console.log('Mensaje enviado exitosamente a WhatsApp Meta API:', waResData);
                                    
                                    // Si hubo handoff, notificar al admin mediante Plantilla de WhatsApp oficial
                                    if (isHandoffTriggered) {
                                        const adminPhones = ['56984021940', '56937667709'];
                                        const livechatUrl = 'https://elenalacosturera.cl/admin/livechat';
                                        const motivoLimpio = (handoffMotivo || 'Consulta de cliente derivada a humano').slice(0, 100);
                                        const prioridadTexto = handoffUrgency === 'alta' ? 'Alta' : 'Normal';

                                        for (const adminPhone of adminPhones) {
                                            // Registrar en LiveChat para el teléfono del admin
                                            import('@/lib/notifications')
                                                .then(({ registrarNotificacionEnLiveChat }) => {
                                                    registrarNotificacionEnLiveChat(adminPhone, 'Atención Humana Requerida', `Cliente: +${recipientPhone}\nMotivo: ${motivoLimpio}\nPrioridad: ${prioridadTexto}\nBandeja: ${livechatUrl}`);
                                                })
                                                .catch(err => console.error('Error registrando handoff en LiveChat:', err));

                                            try {
                                                const tplRes = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                                                    method: 'POST',
                                                    headers: {
                                                        'Authorization': `Bearer ${token}`,
                                                        'Content-Type': 'application/json'
                                                    },
                                                    body: JSON.stringify({
                                                        messaging_product: 'whatsapp',
                                                        to: adminPhone,
                                                        type: 'template',
                                                        template: {
                                                            name: 'alerta_atencion_humana',
                                                            language: { code: 'es_CL' },
                                                            components: [
                                                                {
                                                                    type: 'body',
                                                                    parameters: [
                                                                        { type: 'text', text: `+${recipientPhone}` },
                                                                        { type: 'text', text: motivoLimpio },
                                                                        { type: 'text', text: prioridadTexto },
                                                                        { type: 'text', text: livechatUrl }
                                                                    ]
                                                                }
                                                            ]
                                                        }
                                                    })
                                                });
                                                const tplData = await tplRes.json();
                                                console.log(`[HANDOFF TEMPLATE] Enviado a ${adminPhone}:`, tplData);

                                                // Fallback de texto si la plantilla da error de propagación
                                                if (tplData.error) {
                                                    console.warn(`[HANDOFF FALLBACK TEXT] Fallback a texto para ${adminPhone}:`, tplData.error.message);
                                                    await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                                                        method: 'POST',
                                                        headers: {
                                                            'Authorization': `Bearer ${token}`,
                                                            'Content-Type': 'application/json'
                                                        },
                                                        body: JSON.stringify({
                                                            messaging_product: 'whatsapp',
                                                            to: adminPhone,
                                                            type: 'text',
                                                            text: { body: `⚠️ *Atención Requerida - Elena La Costurera*\n\nEl cliente (+${recipientPhone}) requiere atención humana.\n*Motivo:* ${motivoLimpio}\n\n👉 Responder aquí: ${livechatUrl}` }
                                                        })
                                                    });
                                                }
                                            } catch (sendErr) {
                                                console.error(`[HANDOFF SEND ERROR] Error enviando alerta a ${adminPhone}:`, sendErr);
                                            }
                                        }
                                    }
                                }
                            } catch (waErr) {
                                console.error('Excepción al enviar a WhatsApp Meta API:', waErr);
                            }
                        } else {
                            console.warn('Faltan credenciales o teléfono para enviar mensaje a Meta API:', {
                                hasPhone: !!recipientPhone,
                                hasToken: !!token,
                                hasPhoneId: !!phoneId
                            });
                        }

                        resultPayload = { 
                            action: 'reply', 
                            message: aiReply,
                            handoff: isHandoffTriggered,
                            original_payload: task.payload 
                        };
                        break;
                    case 'hr_manager':
                        resultPayload = { action: 'review_payroll', status: 'ok' };
                        break;
                    case 'erp_analyst':
                        resultPayload = { action: 'alert', message: 'Falta stock de seda italiana' };
                        break;
                    default:
                        throw new Error(`Unknown agent_role: ${task.agent_role}`);
                }

                // Update task as completed
                await supabase
                    .from('ai_agent_tasks')
                    .update({
                        status: 'completed',
                        result: resultPayload,
                        processed_at: new Date().toISOString()
                    })
                    .eq('id', task.id);

                results.push({ id: task.id, status: 'completed' });

            } catch (err: any) {
                console.error(`Task ${task.id} failed:`, err);
                // Mark task as failed
                await supabase
                    .from('ai_agent_tasks')
                    .update({
                        status: 'failed',
                        error_log: err.message,
                        processed_at: new Date().toISOString()
                    })
                    .eq('id', task.id);
                results.push({ id: task.id, status: 'failed', error: err.message });
            }
    }

    return results;
}
