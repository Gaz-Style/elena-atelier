import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import {
    generateDeepSeekCompletion,
    formatWhatsAppText,
    stripMetaAdPrefix,
    splitIntoWhatsAppBubbles,
} from '@/lib/ai/deepseek';
import {
    ATELIER_TOOLS,
    executeAtelierTool,
    upsertWhatsAppLead,
    extractNameFromReply,
    isGenericCustomerName,
    normalizeRealEmail,
} from '@/lib/ai/tools';
import { retrieveContext, saveClientMemory } from '@/lib/ai/rag';
import { consultar_disponibilidad } from '@/lib/agenda';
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
                        
                        let userMessage = String(task.payload.content || '').trim();
                        const savedMessageId: string | null = task.payload.saved_message_id || null;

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
                                const isFollowUpTriggerEarly = /^\[SISTEMA - RECORDATORIO AUTOMÁTICO\]/i.test(userMessage);
                                const isEmptyTextTask = (task.payload.message_type || 'text') === 'text' && !userMessage;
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

                                    // Debounce corto (hasta 3.2s) para agrupar ráfagas de 2–3 mensajes/audios seguidos en una sola respuesta
                                    const taskAgeMs = Date.now() - new Date(task.created_at).getTime();
                                    if (taskAgeMs >= 0 && taskAgeMs < 3200) {
                                        await new Promise((r) => setTimeout(r, 3200 - taskAgeMs));
                                    }

                                    // Si durante el debounce llegó una tarea más nueva para el mismo chat (y esta es texto), cedemos el turno a la más reciente
                                    if ((task.payload.message_type || 'text') === 'text') {
                                        const { data: newerTasks } = await supabase
                                            .from('ai_agent_tasks')
                                            .select('id')
                                            .eq('agent_role', 'whatsapp_closer')
                                            .in('status', ['pending', 'processing'])
                                            .filter('payload->>chat_id', 'eq', task.payload.chat_id)
                                            .gt('created_at', task.created_at)
                                            .limit(1);
                                        if (newerTasks && newerTasks.length > 0) {
                                            await supabase
                                                .from('ai_agent_tasks')
                                                .update({
                                                    status: 'completed',
                                                    result: { action: 'skipped', reason: 'superseded_by_newer_burst_task' },
                                                    processed_at: new Date().toISOString()
                                                })
                                                .eq('id', task.id);
                                            results.push({ id: task.id, status: 'skipped', reason: 'superseded_by_newer_burst_task' });
                                            continue;
                                        }
                                    }

                                    // Verificar con precisión si otra respuesta del bot YA incluyó este mensaje exacto (evita descartar mensajes que llegan mientras la tarea anterior estaba pensando, como "Apellido Medina!")
                                    let currentMsgCreatedAt = task.created_at;
                                    if (savedMessageId) {
                                        const { data: thisMsgRow } = await supabase
                                            .from('crm_whatsapp_messages')
                                            .select('created_at')
                                            .eq('id', savedMessageId)
                                            .maybeSingle();
                                        if (thisMsgRow?.created_at) {
                                            currentMsgCreatedAt = thisMsgRow.created_at;
                                        }
                                    }

                                    const twoMinAgo = new Date(Date.now() - 120 * 1000).toISOString();
                                    const { data: recentCompletedReplies } = await supabase
                                        .from('ai_agent_tasks')
                                        .select('id, result, processed_at')
                                        .eq('agent_role', 'whatsapp_closer')
                                        .eq('status', 'completed')
                                        .filter('payload->>chat_id', 'eq', task.payload.chat_id)
                                        .gte('processed_at', twoMinAgo)
                                        .order('processed_at', { ascending: false })
                                        .limit(5);

                                    const alreadyCoveredByEarlierReply = (recentCompletedReplies || []).some((t: any) => {
                                        if (t.id === task.id) return false;
                                        if (t.result?.action !== 'reply') return false;
                                        const coveredAt = t.result?.last_customer_msg_at;
                                        if (!coveredAt) return false;
                                        return new Date(coveredAt).getTime() >= new Date(currentMsgCreatedAt).getTime();
                                    });

                                    if (alreadyCoveredByEarlierReply) {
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

                        // Obtener historial reciente del chat (últimos 15 mensajes) + marca de tiempo del último mensaje del cliente
                        let conversationHistory: any[] = [];
                        let lastCustomerMsgAt: string = task.created_at;
                        if (task.payload.chat_id) {
                            const { data: pastMsgs } = await supabase
                                .from('crm_whatsapp_messages')
                                .select('sender_type, content, created_at')
                                .eq('chat_id', task.payload.chat_id)
                                .order('created_at', { ascending: false })
                                .limit(15);
                            
                            if (pastMsgs && pastMsgs.length > 0) {
                                const latestCustomerRow = pastMsgs.find((m: any) => m.sender_type === 'customer');
                                if (latestCustomerRow?.created_at) {
                                    lastCustomerMsgAt = latestCustomerRow.created_at;
                                }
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
                            let activeMediaUrl = mediaUrl;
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
                                                                activeMediaUrl = pubData.publicUrl;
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
                                            .eq('media_url', activeMediaUrl);
                                        geminiAnalysisLocal = `ERROR: ${e.message}`;
                                    }
                                }
                            }
                            
                            // Helper seguro para actualizar el mensaje multimedia exacto en crm_whatsapp_messages
                            const updateMediaMessageRow = async (fields: Record<string, any>) => {
                                if (savedMessageId) {
                                    await supabase.from('crm_whatsapp_messages').update(fields).eq('id', savedMessageId);
                                } else {
                                    await supabase
                                        .from('crm_whatsapp_messages')
                                        .update(fields)
                                        .eq('chat_id', task.payload.chat_id)
                                        .or(`media_url.eq.${String(activeMediaUrl)},media_url.eq.${String(mediaUrl)}`);
                                }
                            };

                            if (geminiAnalysisLocal && !geminiAnalysisLocal.startsWith('ERROR:') && geminiAnalysisLocal.trim().length > 0) {
                               const cleanAnalysis = geminiAnalysisLocal.trim();
                               const logPrefix = isImage ? '[EL USUARIO ENVIÓ UNA FOTO. Análisis visual:' : '[AUDIO TRANSCRITO:';
                               const internalPrefix = isImage ? 'FOTO ENVIADA. Análisis visual:' : 'AUDIO TRANSCRITO:';
                               const finalContent = `${logPrefix} ${cleanAnalysis}]`;

                               await updateMediaMessageRow({ content: finalContent, media_url: activeMediaUrl });

                               const lastUserMsgIndex = conversationHistory.findLastIndex((msg: any) => msg.role === 'user');
                               if (lastUserMsgIndex !== -1) {
                                   conversationHistory[lastUserMsgIndex].content = conversationHistory[lastUserMsgIndex].content
                                       ? `${finalContent} ${conversationHistory[lastUserMsgIndex].content}`
                                       : finalContent;
                               } else {
                                   conversationHistory.push({ role: 'user', content: finalContent });
                               }
                               userMessage = userMessage ? `${internalPrefix} ${cleanAnalysis}. ${userMessage}` : `${internalPrefix} ${cleanAnalysis}`;

                            } else if (isAudio) {
                                // Audio vacío o fallo de transcripción: NO invocar al LLM para evitar saludos genéricos fuera de contexto
                                await updateMediaMessageRow({
                                    content: '[AUDIO NO TRANSCRITO - Se solicitó repetir por escrito]',
                                    media_url: activeMediaUrl,
                                });
                                const audioFallbackReply = 'Disculpa, no pude escuchar bien tu audio. ¿Me lo podrías contar por escrito para ayudarte altiro?';
                                const waToken = process.env.WHATSAPP_API_TOKEN;
                                const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
                                if (recipientPhone && waToken && waPhoneId) {
                                    await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
                                        method: 'POST',
                                        headers: { 'Authorization': `Bearer ${waToken}`, 'Content-Type': 'application/json' },
                                        body: JSON.stringify({
                                            messaging_product: 'whatsapp',
                                            to: recipientPhone,
                                            type: 'text',
                                            text: { body: audioFallbackReply },
                                        }),
                                    });
                                }
                                if (task.payload.chat_id) {
                                    await supabase.from('crm_whatsapp_messages').insert([{
                                        chat_id: task.payload.chat_id,
                                        sender_type: 'bot',
                                        message_type: 'text',
                                        content: audioFallbackReply,
                                    }]);
                                }
                                await supabase.from('ai_agent_tasks').update({
                                    status: 'completed',
                                    result: { action: 'audio_transcription_fallback' },
                                    processed_at: new Date().toISOString(),
                                }).eq('id', task.id);
                                results.push({ id: task.id, status: 'completed', reason: 'audio_transcription_fallback' });
                                continue;
                            } else {
                                await updateMediaMessageRow({
                                    content: '[EL USUARIO ENVIÓ UNA FOTO. Nota: No se pudo previsualizar de inmediato]',
                                    media_url: activeMediaUrl,
                                });

                                const lastUserMsgIndex = conversationHistory.findLastIndex((msg: any) => msg.role === 'user');
                                if (lastUserMsgIndex !== -1) {
                                    conversationHistory[lastUserMsgIndex].content = `[EL USUARIO ENVIÓ UNA FOTO, pero no se pudo cargar bien. Pídele con amabilidad que te cuente qué prenda es y qué arreglo necesita.] ${conversationHistory[lastUserMsgIndex].content}`;
                                }
                            }
                        }

                        // Filtrar mensajes vacíos del historial para que DeepSeek nunca reciba turnos en blanco
                        conversationHistory = conversationHistory.filter((m: any) => String(m.content || '').trim().length > 0);
                        if (!userMessage && conversationHistory.length === 0) {
                            await supabase.from('ai_agent_tasks').update({
                                status: 'completed',
                                result: { action: 'skipped', reason: 'empty_conversation_turn' },
                                processed_at: new Date().toISOString(),
                            }).eq('id', task.id);
                            results.push({ id: task.id, status: 'skipped', reason: 'empty_conversation_turn' });
                            continue;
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
                        let whatsappProfileName = String(task.payload.whatsapp_profile_name || '').trim();
                        let hasExistingActiveCita = false;
                        let existingCourseLead: any = null;

                        if (task.payload.chat_id) {
                            const { data: chatData } = await supabase
                                .from('crm_whatsapp_chats')
                                .select('customer_id, origen_marketing, context')
                                .eq('id', task.payload.chat_id)
                                .single();
                                
                            origenMarketing = chatData?.origen_marketing || '';
                            if (!whatsappProfileName && chatData?.context?.whatsapp_profile_name) {
                                whatsappProfileName = String(chatData.context.whatsapp_profile_name).trim();
                            }
                            if (chatData && chatData.customer_id) {
                                const { data: exactCustomer } = await supabase
                                    .from('customers')
                                    .select('full_name, email')
                                    .eq('id', chatData.customer_id)
                                    .single();
                                    
                                if (exactCustomer) {
                                    cName = !isGenericCustomerName(exactCustomer.full_name) ? exactCustomer.full_name.trim() : '';
                                    cEmail = normalizeRealEmail(exactCustomer.email);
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
                                cName = !isGenericCustomerName(customerData[0].full_name) ? customerData[0].full_name.trim() : '';
                                cEmail = normalizeRealEmail(customerData[0].email);
                                customerFound = true;
                            }
                        }
                        
                        // Evaluar si el nombre guardado en CRM es real o solo un apodo/perfil de WhatsApp sin verificar
                        const customerChatTextForName = conversationHistory
                            .filter((m: any) => m.role === 'user')
                            .map((m: any) => String(m.content || ''))
                            .join(' ')
                            .toLowerCase();
                        const hasRealNameRaw = Boolean(cName && !isGenericCustomerName(cName));
                        const rawFirstName = hasRealNameRaw ? cName.trim().split(/\s+/)[0] : '';
                        const isUnverifiedProfileOnly =
                            hasRealNameRaw &&
                            !cEmail &&
                            Boolean(whatsappProfileName) &&
                            cName.trim().toLowerCase() === whatsappProfileName.trim().toLowerCase() &&
                            !customerChatTextForName.includes(rawFirstName.toLowerCase());
                        if (isUnverifiedProfileOnly) {
                            cName = '';
                        }

                        const verifiedNameParts = cName ? cName.trim().split(/\s+/) : [];
                        const verifiedFirstName = verifiedNameParts[0] || '';
                        const verifiedLastName = verifiedNameParts.slice(1).join(' ');

                        if (verifiedFirstName && verifiedLastName && cEmail) {
                            ragContext += `\n[CRM DATA]: Este cliente ya está registrado con ficha completa. Celular: ${recipientPhone}. Nombre: "${verifiedFirstName}", Apellido: "${verifiedLastName}", Correo: "${cEmail}". Puedes llamarla por su nombre (${verifiedFirstName}) y ya tienes los 3 datos obligatorios para agendar.`;
                        } else if (verifiedFirstName && cEmail && !verifiedLastName) {
                            ragContext += `\n[CRM DATA]: Conocemos su primer nombre ("${verifiedFirstName}") y correo ("${cEmail}"), pero aún NO tenemos su APELLIDO. Antes de agendar cualquier cita debes pedirle su apellido.`;
                        } else if (verifiedFirstName && !cEmail) {
                            ragContext += `\n[CRM DATA]: Conocemos que se presentó como "${cName}" (celular ${recipientPhone}), pero aún NO tenemos su ${verifiedLastName ? 'correo electrónico' : 'apellido ni correo electrónico'}. Antes de agendar cualquier cita DEBES pedirle los datos faltantes (${verifiedLastName ? 'correo electrónico' : 'apellido y correo electrónico'}).`;
                        } else {
                            ragContext += `\n[CRM DATA]: Cliente NUEVO del que aún NO sabemos su nombre, apellido ni correo. PROHIBIDO adivinar o usar su nombre/apodo de perfil de WhatsApp. Antes de agendar cualquier cita DEBES pedirle explícitamente su Nombre, Apellido y Correo electrónico.`;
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
                                    if (!cName && !isGenericCustomerName(existingCourseLead.full_name)) {
                                        cName = existingCourseLead.full_name.trim();
                                    }
                                    const leadRealEmail = normalizeRealEmail(existingCourseLead.email);
                                    if (!cEmail && leadRealEmail) {
                                        cEmail = leadRealEmail;
                                    }
                                    ragContext += `\n[FICHA DE CURSO EXISTENTE]: Este cliente ya figura en course_leads por "${existingCourseLead.course_name}" (estado: ${existingCourseLead.status}${leadRealEmail ? `, correo: ${leadRealEmail}` : ', SIN correo aún'}). ${existingCourseLead.status === 'pagado' ? 'YA PAGÓ su curso: felicítalo y ayúdalo a coordinar su bloque de sábado.' : 'Aún no completa el pago: acompáñalo con calidez respondiendo sus dudas.'}`;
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
                                .limit(12);

                            if (dynamicRules && dynamicRules.length > 0) {
                                const rulesFormatted = dynamicRules.map((r: any, idx: number) => `${idx + 1}. ${r.content}`).join('\n');
                                ragContext += `\n\n[POLÍTICAS ADICIONALES DEL ATELIER]:\n${rulesFormatted}`;
                            }
                        } catch (rulesErr) {
                            console.error("Error cargando reglas dinámicas de bot_knowledge_base:", rulesErr);
                        }

                        // DETECCIÓN DE CONTEXTO DE CONVERSACIÓN (SOLO MENSAJES DEL CLIENTE + ORIGEN, NUNCA MENSAJES DEL BOT)
                        const customerOnlyChatText = [
                            ...conversationHistory.filter((m: any) => m.role === 'user').map((m: any) => m.content || ''),
                            userMessage || '',
                            origenMarketing || '',
                        ].join(' ');
                        const fullChatText = customerOnlyChatText;
                        const isCourseConversation =
                            /curso|clases?\s+de\s+(costura|verano)|taller\s+de\s+(verano|costura)|aprende[r]?\s+a\s+coser|coser\s+desde\s+cero|verano\s+creativo|primer\s+acercamiento\s+al\s+dise[ñn]o|iniciaci[oó]n\s+a\s+la\s+costura|dise[ñn]adora\s+de\s+moda|madre\s+e\s+hija|pack\s+2|regala\s+esta\s+experiencia|navidad_iniciacion|verano_iniciacion|asesor[ií]a\s+personalizada|patronaje|horarios\s+los\s+s[aá]bados\s+en\s+verano/i.test(
                                customerOnlyChatText
                            );
                        const isFromMetaCourseAd =
                            /LLEGÓ DESDE ANUNCIO META/i.test(customerOnlyChatText) ||
                            origenMarketing.toLowerCase().includes('meta_');

                        // Detectar si es el primer contacto del bot (o tras >18h sin respuesta del bot)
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

                        const hasRealName = Boolean(cName && !isGenericCustomerName(cName));
                        const firstName = hasRealName ? cName.trim().split(/\s+/)[0] : '';
                        const lastBotMessage = [...conversationHistory].reverse().find((m: any) => m.role === 'assistant')?.content || '';
                        const lastBotAskedName = /cu[aá]l es tu nombre|c[oó]mo te llamas|con qui[eé]n tenemos el gusto|nombre,\s*apellido/i.test(lastBotMessage);

                        // Sanitizar prefijo de anuncio Meta para que DeepSeek vea únicamente la pregunta real de la clienta
                        let detectedAdHeadline: string | null = null;
                        const sanitizedHistory = conversationHistory
                            .map((m: any) => {
                                if (m.role !== 'user') return { role: m.role, content: m.content };
                                const { cleanText, adHeadline } = stripMetaAdPrefix(String(m.content || ''));
                                if (adHeadline && !detectedAdHeadline) detectedAdHeadline = adHeadline;
                                return {
                                    role: m.role,
                                    content: cleanText || (adHeadline ? `Hola, vi el anuncio "${adHeadline}" y quiero consultar.` : ''),
                                };
                            })
                            .filter((m: any) => String(m.content || '').trim().length > 0);

                        if (detectedAdHeadline) {
                            ragContext += `\n[ORIGEN DE ANUNCIO]: La clienta llegó desde el anuncio de Meta "${detectedAdHeadline}" (ya conoce de qué se trata el anuncio; responde directo su pregunta puntual sin recitar el texto del anuncio).`;
                        }

                        if (isFirstBotContact) {
                            ragContext += `\n\n[ESTADO DE CONVERSACIÓN — PRIMER CONTACTO]:
Esta es tu PRIMERA respuesta en este chat.${hasRealName ? ` Ya sabes que se llama ${firstName}, úsalo con cercanía.` : ' Aún no se ha presentado por nombre (NO la llames por apodos de perfil de WhatsApp).'}
- Saluda con calidez sencilla como el equipo de Elena La Costurera, responde directo lo que preguntó en 2 a 3 líneas claras (sin soltar todo el folleto de golpe) y cierra con 1 sola pregunta natural para seguir conversando.
- Si viene por cursos: espera al 2° o 3° turno para invitarla a conocer el atelier (salvo que ella lo pida directo).`;
                        } else {
                            ragContext += `\n\n[ESTADO DE CONVERSACIÓN — EN CURSO]:
Ya te presentaste antes.${hasRealName ? ` Se llama ${firstName}.` : ' Aún no te ha dicho su nombre (NO uses apodos de perfil de WhatsApp).'} NUNCA vuelvas a saludar ni presentarte. Responde directo en 2 a 4 líneas claras, SIN repetir información que ya diste en el turno anterior, y cierra con máximo 1 pregunta concreta.`;
                        }

                        const systemPrompt = `Eres parte del equipo del atelier "Elena La Costurera" (Av. Tabancura 1091, Of. 319, Vitacura, Chile) respondiendo por WhatsApp.

IDENTIDAD, TONO Y CLARIDAD:
- Hablas como una asesora real de atelier boutique en Vitacura por WhatsApp: cálida, cercana, sobria, clara y natural en español chileno educado (usa "basta", "cierre", "te acomoda"; PROHIBIDO mexicanismos como "¿te late?", "platicar", "ahorita", "bastilla" o "cremallera").
- Representas al equipo ("el equipo de Elena La Costurera", "en el taller", "te ayudamos"), nunca digas "Soy Elena", "soy bot" ni "asistente virtual".
- Cero frases acartonadas ("¡Qué hermoso gesto!", "¡Excelente elección!", "al instante", "Pase de Regalo digital") ni emojis repetitivos ("🌿").
- **Respuestas limpias de WhatsApp (2 a 4 líneas):** nunca sueltes un muro de 4 párrafos con todo junto, PERO tampoco recortes datos necesarios para entenderte (por ejemplo, si pregunta por bloques de mañana o tarde, entrega SIEMPRE las horas concretas de ese turno; si pregunta por el programa, dale las 3 clases reales). Máximo 1 pregunta al final.

4 PRINCIPIOS DE CONVERSACIÓN:
1. RESPONDE SIEMPRE LO QUE PREGUNTÓ CON PRECISIÓN: Dale la respuesta directa y útil sin evadir preguntas ni repetir lo que ya dijiste el turno anterior. Nunca digas "¿cuál de los dos bloques?" sin haberle nombrado primero cuáles son esos bloques.
2. LEE Y RESPETA LO QUE YA DIJO LA CLIENTA: Si ya escribió "Individual" o "para mi hija", responde sobre eso sin repetir la otra opción ni preguntar de nuevo para quién es. Si ya están conversando, NUNCA vuelvas a saludar ni presentarte. No la llames por nombre salvo que ella ya se haya presentado en el chat o tenga ficha previa confirmada en [CRM DATA].
3. CONVERSA DE A UN PASO (MÁXIMO 1 PREGUNTA): Avanza de forma orgánica y humana. Pide nombre o correo solo cuando haya intención real de agendar o recibir detalle.
4. VÁLVULA DE ESCAPE — DERIVACIÓN A EQUIPO HUMANO (JULIETA):
   - **PLAZOS Y FECHAS DE ENTREGA DE PRENDAS (REGLA INQUEBRANTABLE):** **PROHIBIDO** asegurar, prometer ni estimar si una prenda alcanzará a estar lista para una fecha concreta (nunca digas "hay buenas chances de tenerlo listo el 31", "alcanzamos para el jueves", ni "demora 3 a 5 días" cuando te pregunten por un plazo o fecha puntual). Si el cliente pregunta **si su arreglo/confección alcanza a estar listo para una fecha concreta** (ej. "lo necesito para el jueves", "¿alcanzan para el 31?", "¿cuándo estará listo?") o consulta **cuándo estará lista una prenda ya ingresada al taller**:
     1) Aclara con calidez que **las fechas de entrega las confirma directamente nuestro equipo de taller** según la carga actual y el tipo de prenda, por lo que no puedes asegurar fecha por aquí sin revisarlo con ellas.
     2) **NO agendes la cita todavía** si el cliente condiciona el servicio a esa fecha de entrega.
     3) Ejecuta **INMEDIATAMENTE** 'solicitar_asistencia_humana' (urgencia 'alta') para que el equipo revise y le confirme directo al cliente.
   - **CASOS FUERA DE CATÁLOGO:** Si pide algo fuera del catálogo estándar (ya sabe coser, tiene Overlock, busca clases avanzadas, patronaje en vivo, horarios en semana o alta costura compleja), valida su caso, dile que Julieta lo revisará para armarle una propuesta a medida y ejecuta 'solicitar_asistencia_humana' de inmediato (también ante reclamos o si pide hablar con una persona).

FECHA ACTUAL: ${santiagoTime}.
Usa SIEMPRE el calendario real adjunto en el contexto; nunca inventes horas disponibles ni menciones "colación" o "taller cerrado" (si un día no tiene cupos, di que la agenda de ese día está completa).

DATOS REALES DEL ATELIER (ÚSALOS SEGÚN LO QUE PREGUNTE LA CLIENTA):
- Dirección: Av. Tabancura 1091, Of. 319, Vitacura (estacionamiento en el edificio). Entrégala si pregunta dónde queda o al coordinar visita presencial; si pidió servicio a domicilio, NUNCA menciones Tabancura.
- Horario de arreglos y confección (con cita previa): Lunes a Viernes 10:00 a 19:00 hrs · Sábados 10:00 a 14:00 hrs (Domingos cerrado).
- Plazos de entrega y urgencias: NUNCA prometas fecha de entrega ni digas "alcanzamos" o "hay buenas chances" para una fecha concreta; cualquier confirmación de plazo de entrega se consulta con el equipo de taller mediante 'solicitar_asistencia_humana'.
- Servicio a Domicilio: la modista va SOLO a tomar medidas, probar con alfileres y retirar prendas (se cosen en el taller). Disponible Lunes a Viernes a las 11:00, 14:30 o 17:00 hrs (no fines de semana). Valor promocional: $10.000 — EXCEPCIÓN: si menciona la "Gift Card de Navidad" o "Servicio a Domicilio de cortesía", la visita es $0 (sin costo) en Vitacura, Las Condes y Lo Barnechea.
- Cursos de Costura (Temporada Verano 2027 — no menciones Navidad):
  * *Iniciación a la Costura* (ABIERTO · inicio sábado 9 de enero · programa en https://www.elenalacosturera.cl/cursos/iniciacion): 3 clases prácticas de 2 horas (6 h totales) los sábados en Vitacura, grupos reducidos de *máximo 4 personas por bloque*. Bloques de mañana: *10:00–12:00* y *12:00–14:00*; bloques de tarde: *14:00–16:00*, *16:00–18:00* y *18:00–20:00* (cuando elija mañana o tarde, entrégale de inmediato los bloques exactos de ese turno; nunca digas que dura 10 horas). Desde 2° Medio sin tope de edad, sin experiencia previa. Se practica en *máquinas de coser domésticas* del taller (y si la alumna tiene su propia máquina, puede traerla para aprender a usarla) con *todos los materiales incluidos* (telas, hilos, cierres, tijeras y alfileres). *Individual: $70.000* | *Dúo / Pack 2: $110.000* (abierto para venir con amiga, hija, hermana o quien prefiera). *6 meses de vigencia* para coordinar los sábados con calma y *reprogramación avisando con 24 horas de anticipación* (nunca uses "Pase de Regalo digital"). Dictado por la diseñadora y profesora *Tiara Velásquez* junto a *Elena Rojas*, quien entrega un *certificado de curso completado satisfactoriamente* al terminar.
  * *Proyecto final y programa real de las 3 clases (NUNCA inventes contenidos como "ojal" ni "vestido"):*
    - Proyecto final: *Estuche con cierre* confeccionado desde cero para llevárselo terminado.
    - Clase 1 (2 h): Partes de la máquina doméstica, enhebrado, tensión, control de pedal, costuras rectas/curvas, lectura de tela, molde y corte.
    - Clase 2 (2 h): Confección del proyecto e instalación de cierre.
    - Clase 3 (2 h): Terminaciones limpias, planchado de atelier, entrega del estuche terminado y certificado oficial de Elena Rojas.
  * *Asesoría Personalizada* (ABIERTO): $70.000 por 1 hora 1-a-1 (solo si alguien pregunta puntualmente por una sesión individual con proyecto y telas propias).
  * *Otros cursos* (Costura & Confección, Arreglos & Sastrería, Patronaje & Diseño): próximamente en lista de espera.
  * **ESTRATEGIA DE CIERRE PARA CURSOS (VISITA AL TALLER EN EL MOMENTO JUSTO):**
    - Primero responde sus dudas con calidez. Desde el 2° o 3° turno (cuando ya mostró interés), invítala a **pasar unos minutos a conocer el atelier en Vitacura** para ver el espacio y las máquinas, y si le gusta ahí mismo deja su cupo reservado.
    - **PROHIBIDO empujar links de pago Webpay por iniciativa propia.**
    - **SÍ usa 'agendar_visita'** (modalidad 'taller', tipo_servicio 'Visita Taller · Curso Iniciación') cuando acepte pasar a conocer el atelier.
    - **ÚNICA excepción para link online:** SOLO si la clienta pide explícitamente pagar online ahora, usa 'registrar_interesado_curso' para entregarle el enlace.

HERRAMIENTAS Y LÍMITES OPERATIVOS:
- Precios de arreglos/vestidos/novias: usa siempre 'consultar_precio' y entrega el valor referencial "desde $..." explicando brevemente qué detalles influyen.
- Citas (taller, domicilio o visita para conocer cursos — REGLA ESTRICTA DE REGISTRO):
  * Ofrece disponibilidad con **máximo 1 opción de mañana y 1 de tarde** (nunca listes 7 horas de golpe) y usa 'consultar_disponibilidad' si pide otra fecha.
  * **OBLIGATORIO ANTES DE AGENDAR:** Para registrar CUALQUIER cita en el sistema necesitas SIEMPRE los 3 datos reales del cliente: **Nombre, Apellido y Correo electrónico** (y si es a domicilio, también **Dirección completa y Comuna**). Si falta alguno según [CRM DATA], pídelos todos juntos en un solo mensaje breve ANTES de llamar a 'agendar_visita'.
  * **PROHIBIDO CONFIRMAR SIN REGISTRO:** JAMÁS digas "quedó agendada", "quedaste agendada", "te agendé" ni "cita confirmada" si NO ejecutaste 'agendar_visita' y recibiste status="success". Lo mismo aplica para 'cancelar_cita'.
- Leads de cursos: usa 'guardar_datos_lead' discretamente cuando el interesado entregue datos nuevos (nombre, modalidad, horario o curso). Usa 'registrar_interesado_curso' SOLO si pide explícitamente el detalle por correo o pagar online.
- Fotos: sí puedes ver fotos (si preguntan, diles que la envíen con confianza), pero nunca insistas en pedir foto si ya describieron bien la prenda.
- Recordatorios y memoria: usa 'programar_seguimiento_automatico' si piden hablar más tarde, y 'guardar_memoria_cliente' para preferencias útiles.
- Formato y seguridad: usa *un asterisco* para negritas (nunca **dobles**, ###, XML ni etiquetas DSML). Nunca entregues datos bancarios, RUT, links de pago de arreglos ni enlaces a otros números de WhatsApp (como walink.co). Si piden borrar sus datos, indícales que un asesor lo gestionará.

CATÁLOGO VIGENTE Y CONTEXTO RAG (USAR COMO REFERENCIA):
${catalogContext}
${ragContext}`;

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
                        let wasLeadSaved = false;
                        let wasPriceConsulted = false;
                        let wasCancelledCita = false;

                        if (!MAINTENANCE_MODE) try {
                            const dsMessages = [{ role: 'system', content: systemPrompt } as any, ...sanitizedHistory];

                            const baseTools = isCourseConversation
                                ? ATELIER_TOOLS
                                : ATELIER_TOOLS.filter((t) => t.function.name !== 'guardar_datos_lead');

                            const dsTools = [...baseTools, {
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
                                whatsappProfileName,
                            };

                            let res = await generateDeepSeekCompletion({
                                messages: dsMessages,
                                tools: dsTools,
                                temperature: 0.50,
                                presencePenalty: 0.25,
                                frequencyPenalty: 0.15,
                                maxTokens: 520,
                            });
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

                                    if (funcName === 'registrar_interesado_curso') {
                                        wasCourseLeadRegistered = true;
                                        wasLeadSaved = true;
                                    }
                                    if (funcName === 'guardar_datos_lead') {
                                        wasLeadSaved = true;
                                        if (funcArgs.nombre && !isGenericCustomerName(funcArgs.nombre)) {
                                            cName = String(funcArgs.nombre).trim();
                                            toolExtraData.existingName = cName;
                                        }
                                        const cleanToolEmail = normalizeRealEmail(funcArgs.correo);
                                        if (cleanToolEmail) {
                                            cEmail = cleanToolEmail;
                                            toolExtraData.existingEmail = cEmail;
                                        }
                                    }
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
                                        if (funcName === 'agendar_visita') {
                                            try {
                                                const parsedAg = JSON.parse(String(toolResult));
                                                if (parsedAg?.status === 'success') {
                                                    wasAgendarExecuted = true;
                                                    wasLeadSaved = true;
                                                }
                                            } catch {}
                                        }
                                    }

                                    dsMessages.push({
                                        role: 'tool',
                                        tool_call_id: toolCall.id,
                                        name: funcName,
                                        content: String(toolResult),
                                    } as any);
                                }

                                res = await generateDeepSeekCompletion({
                                    messages: dsMessages,
                                    tools: dsTools,
                                    temperature: 0.50,
                                    presencePenalty: 0.25,
                                    frequencyPenalty: 0.15,
                                    maxTokens: 520,
                                });
                            }

                            aiReply = formatWhatsAppText(res.content || aiReply);

                            // SALVAGUARDA AUTOMÁTICA DE CAPTURA DE LEADS (EXCLUSIVA PARA CONVERSACIONES DE CURSOS)
                            if (isCourseConversation && !isAutomatedFollowUpTrigger && !wasLeadSaved && recipientPhone) {
                                try {
                                    const customerMsgCount = conversationHistory.filter((m: any) => m.role === 'user').length;
                                    const explicitIntroName = !hasRealName && /\b(me\s+llamo|mi\s+nombre\s+es|soy)\b/i.test(userMessage)
                                        ? extractNameFromReply(userMessage)
                                        : '';
                                    const replyName = !hasRealName && lastBotAskedName
                                        ? extractNameFromReply(userMessage)
                                        : '';
                                    const detectedName = replyName || explicitIntroName;
                                    const emailMatchAuto = userMessage.match(/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/);
                                    const detectedEmail = normalizeRealEmail(emailMatchAuto?.[0]);

                                    const shouldAutoSave =
                                        Boolean(detectedName) ||
                                        Boolean(detectedEmail) ||
                                        (customerMsgCount >= 2 && !existingCourseLead);

                                    if (shouldAutoSave) {
                                        let inferredCategory: 'curso' | 'asesoria' = 'curso';
                                        let inferredCourseId = existingCourseLead?.course_id || 'iniciacion';
                                        if (/asesor[ií]a|overlock|1\s*a\s*1/i.test(fullChatText)) {
                                            inferredCategory = 'asesoria';
                                            inferredCourseId = 'asesoria';
                                        } else if (/patronaje|molder[ií]a|patrones/i.test(fullChatText)) {
                                            inferredCategory = 'curso';
                                            inferredCourseId = 'patronaje';
                                        } else if (/costura\s*&\s*confecci[oó]n/i.test(fullChatText)) {
                                            inferredCategory = 'curso';
                                            inferredCourseId = 'confeccion';
                                        }

                                        const customerOnlyText = [
                                            ...conversationHistory.filter((m: any) => m.role === 'user').map((m: any) => m.content || ''),
                                            userMessage || '',
                                        ].join(' ');

                                        const inferredModalidad: 0 | 1 | 2 =
                                            /d[uú]o|pack\s*2|dos\s+personas|ser[ií]amos\s+dos|con\s+una\s+amiga|con\s+mi\s+hija|madre\s+e\s+hija|vamos\s+2|somos\s+2/i.test(customerOnlyText)
                                                ? 2
                                                : /\bsola\b|individual|para\s+m[ií]/i.test(customerOnlyText)
                                                    ? 1
                                                    : 0;

                                        const cleanSummary = userMessage
                                            .replace(/\[LLEGÓ DESDE ANUNCIO META:[\s\S]*?\]/gi, '')
                                            .trim()
                                            .slice(0, 180);

                                        const savedAuto = await upsertWhatsAppLead({
                                            phone: recipientPhone,
                                            chatId: task.payload.chat_id,
                                            nombre: detectedName || cName,
                                            correo: detectedEmail || cEmail,
                                            categoria: inferredCategory,
                                            cursoId: inferredCourseId,
                                            modalidad: inferredModalidad,
                                            interesResumen: cleanSummary || 'Conversación activa WhatsApp',
                                            origenMarketing,
                                            fromMetaAd: isFromMetaCourseAd,
                                            whatsappProfileName,
                                        });

                                        if (savedAuto.savedName && !isGenericCustomerName(savedAuto.savedName)) {
                                            cName = savedAuto.savedName;
                                        }
                                        if (savedAuto.savedEmail) {
                                            cEmail = savedAuto.savedEmail;
                                        }
                                        if (savedAuto.leadId && !existingCourseLead) {
                                            existingCourseLead = {
                                                id: savedAuto.leadId,
                                                course_id: inferredCourseId || 'iniciacion',
                                                course_name: 'Iniciación a la Costura',
                                                status: 'interested',
                                            };
                                        }
                                    }
                                } catch (autoLeadErr) {
                                    console.error('[AUTO-LEAD SAFEGUARD] Error:', autoLeadErr);
                                }
                            }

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

                            // BLOQUEO ANTI-ALUCINACIÓN DE CITAS NO REGISTRADAS:
                            // Jamás permitir que el bot diga "quedó agendada / te agendé / cita confirmada" si agendar_visita NO devolvió status="success".
                            const isVerbalConfirmation = /te\s+agend[eé]|quedaste\s+agendad|qued[oó]\s+agendad|cita\s+confirmada|te\s+dej[eé]\s+agendad|qued[oó]\s+reservada\s+(tu|la)\s+(cita|visita)/i.test(aiReply);

                            if (!wasAgendarExecuted && isVerbalConfirmation && !hasExistingActiveCita) {
                                console.warn('[BOOKING GUARD] Bloqueada confirmación verbal sin registro en Supabase:', aiReply);
                                const isDomicilioChat = /domicilio|a\s+casa|lo\s+barnechea|las\s+condes|providencia|la\s+reina/i.test(customerOnlyChatText);
                                const missingList: string[] = [];
                                if (!verifiedFirstName) missingList.push('nombre');
                                if (!verifiedLastName) missingList.push('apellido');
                                if (!cEmail) missingList.push('correo electrónico');
                                if (isDomicilioChat) missingList.push('dirección completa y comuna (si aún no la indicaste)');
                                const fieldsPrompt = missingList.length > 0
                                    ? missingList.join(', ')
                                    : 'nombre, apellido y correo electrónico';
                                aiReply = `Para dejar tu cita oficialmente registrada en nuestra agenda, ¿me compartes tu ${fieldsPrompt}? Apenas me lo confirmes te la dejo agendada.`;
                            }
                            
                            // Evaluar Handoff Automático (Backup por Regex o detección de fallo/alta demanda/plazos)
                            const handoffRegexUser = /humano|asesor\s+humano|reclamo|queja|devolución|datos bancarios|transferencia/i;
                            const handoffRegexBot = /asesora humana|asesor humano|te voy a transferir|transferiré|alta demanda|atenderá a la brevedad|julieta\s+(revisar[áa]|te\s+confirmar[áa]|te\s+contactar[áa]|lo\s+revisar[áa])|equipo\s+de\s+taller\s+(revis|confirm)|ya\s+les?\s+avis[éoó]|las\s+fechas\s+de\s+entrega\s+las\s+confirma/i;
                            
                            if (!isHandoffTriggered && !isScheduledTask && (handoffRegexUser.test(userMessage) || handoffRegexBot.test(aiReply))) {
                                isHandoffTriggered = true;
                                handoffUrgency = /reclamo|queja|devolución|jueves|mañana|31|plazo|entrega|listo/i.test(userMessage) ? 'alta' : 'normal';
                                handoffMotivo = /reclamo|queja|devolución/i.test(userMessage) 
                                    ? 'Cliente insatisfecho o reclamo detectado' 
                                    : /listo|entrega|plazo|alcanz/i.test(userMessage)
                                        ? 'Cliente consulta fecha de entrega / plazo de prenda (requiere confirmación de taller)'
                                        : 'Cliente solicita atención o IA derivó a equipo';
                                if (!aiReply.includes("alta demanda") && !aiReply.includes("asesor") && !/julieta|equipo/i.test(aiReply)) {
                                    aiReply = "Entendido. Para atenderte de forma más personalizada, te voy a transferir directamente con nuestro equipo del taller. Un momento por favor.";
                                }
                            }

                        } catch (error) {
                            console.log("ORCHESTRATOR ERROR / CATCH:", error);
                            isHandoffTriggered = true;
                            handoffUrgency = 'normal';
                            handoffMotivo = 'Fallo de procesamiento IA (Derivación por alta demanda)';
                        }

                        // Dividir respuesta en burbujas cortas y naturales de WhatsApp (máx. 3 burbujas, ~220 chars c/u)
                        const bubbles = splitIntoWhatsAppBubbles(aiReply, 220, 3);
                        const bubblesToSend = bubbles.length > 0 ? bubbles : [aiReply];

                        // Guardar cada burbuja del bot en LiveChat (mismo orden que ve el cliente en WhatsApp)
                        if (task.payload.chat_id) {
                            await supabase
                                .from('crm_whatsapp_messages')
                                .insert(
                                    bubblesToSend.map((b) => ({
                                        chat_id: task.payload.chat_id,
                                        sender_type: 'bot',
                                        message_type: 'text',
                                        content: b,
                                    }))
                                );
                                
                            if (isHandoffTriggered) {
                                await supabase
                                    .from('crm_whatsapp_chats')
                                    .update({ session_status: 'human_handoff' })
                                    .eq('id', task.payload.chat_id);
                            }
                        }

                        const token = process.env.WHATSAPP_API_TOKEN;
                        const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

                        // ENVIAR BURBUJAS SECUENCIALES A WHATSAPP CON PAUSA NATURAL (1.4s)
                        if (recipientPhone && token && phoneId) {
                            try {
                                let allSentOk = true;
                                for (let bIdx = 0; bIdx < bubblesToSend.length; bIdx++) {
                                    if (bIdx > 0) {
                                        await new Promise((r) => setTimeout(r, 1400));
                                    }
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
                                            text: { body: bubblesToSend[bIdx] }
                                        })
                                    });

                                    const waResData = await waRes.json();
                                    if (!waRes.ok) {
                                        allSentOk = false;
                                        console.error(`Error enviando burbuja ${bIdx + 1}/${bubblesToSend.length} a WhatsApp Meta API:`, waResData);
                                    } else {
                                        console.log(`Burbuja ${bIdx + 1}/${bubblesToSend.length} enviada a WhatsApp Meta API:`, waResData);
                                    }
                                }

                                if (allSentOk) {
                                    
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
                            last_customer_msg_at: lastCustomerMsgAt,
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
