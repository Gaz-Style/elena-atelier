import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { MAINTENANCE_MODE, MAINTENANCE_CONFIG } from '@/lib/maintenance';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabase = createClient(supabaseUrl, supabaseServiceKey);

export async function GET(req: Request) {
    const url = new URL(req.url);
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');

    if (mode && token) {
        if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
            console.log('WEBHOOK_VERIFIED');
            return new NextResponse(challenge, { status: 200 });
        } else {
            return new NextResponse('Forbidden', { status: 403 });
        }
    }
    return new NextResponse('Bad Request', { status: 400 });
}

export async function POST(req: Request) {
    try {
        const body = await req.json();

        if (body.object === 'whatsapp_business_account') {
            for (const entry of body.entry) {
                for (const change of entry.changes) {
                    const value = change.value;
                    const message = value.messages?.[0];

                    if (!message) continue;

                    const phoneNumber = value.contacts?.[0]?.wa_id;
                    const contactName = value.contacts?.[0]?.profile?.name || 'Cliente';
                    const messageId = message.id;

                    // 1. Get or create Chat Session
                    let { data: chatData } = await supabase
                        .from('crm_whatsapp_chats')
                        .select('*')
                        .eq('phone_number', phoneNumber)
                        .single();

                    if (!chatData) {
                        const { data: newChat, error: chatError } = await supabase
                            .from('crm_whatsapp_chats')
                            .insert([{
                                phone_number: phoneNumber,
                                session_status: 'bot',
                                last_interaction: new Date().toISOString()
                            }])
                            .select()
                            .single();

                        if (chatError || !newChat) {
                            console.error('Error creating chat session:', chatError);
                            continue;
                        }
                        chatData = newChat;

                        // Try to link to existing customer
                        const { data: customers } = await supabase
                            .from('customers')
                            .select('id, phone')
                            .not('phone', 'is', null);
                        
                        const cleanDigits = (n: string) => n ? n.replace(/\D/g, '') : '';
                        const chatDigits = cleanDigits(phoneNumber);
                        
                        if (customers) {
                            const match = customers.find(c => {
                                const custDigits = cleanDigits(c.phone);
                                return custDigits && (custDigits.slice(-9) === chatDigits.slice(-9));
                            });
                            if (match) {
                                await supabase
                                    .from('crm_whatsapp_chats')
                                    .update({ customer_id: match.id })
                                    .eq('id', chatData.id);
                            }
                        }
                    }

                    // 2. Parse message content
                    let content = '';
                    let messageType = 'text';
                    let mediaUrl = null;
                    let geminiAnalysis = null;

                    if (message.type === 'text') {
                        content = message.text.body;
                    } else if (message.type === 'image') {
                        messageType = 'image';
                        mediaUrl = message.image.id; 
                        content = message.image.caption || '';
                        
                        // El procesamiento de la imagen con Gemini Vision se ha movido al orquestador asíncrono
                        // para evitar que WhatsApp de timeout (límite de 3 segundos).
                        if (mediaUrl) {
                            console.log(`[Webhook] Imagen recibida: ${mediaUrl}. Se procesará en background.`);
                        }
                    } else if (message.type === 'audio') {
                        messageType = 'audio';
                        mediaUrl = message.audio.id;
                    } else if (message.type === 'document') {
                        // Muchos clientes envían fotos como documentos para no perder calidad.
                        // Lo pasamos como 'image' para que la IA intente procesar la Media ID.
                        messageType = 'image';
                        mediaUrl = message.document.id;
                        content = message.document.caption || '';
                        console.log(`[Webhook] Documento adjunto recibido: ${mediaUrl}. Intentando procesar como imagen.`);
                    } else if (message.type === 'sticker') {
                        messageType = 'text';
                        content = '[Sticker enviado]';
                    } else if (message.type === 'reaction') {
                        messageType = 'text';
                        content = `[Reaccionó con ${message.reaction?.emoji || 'un emoji'}]`;
                    } else if (message.type === 'video') {
                        messageType = 'text';
                        content = '[Video enviado - Formato no soportado por IA]';
                    } else {
                        messageType = 'text';
                        content = `[Formato de archivo o mensaje no soportado: ${message.type}]`;
                    }

                    // Capturar contexto de anuncio Meta (Click-to-WhatsApp referral) para que el bot sepa de qué anuncio viene
                    if (message.referral) {
                        const refHeadline = message.referral.headline || '';
                        const refBody = message.referral.body || '';
                        const refInfo = [refHeadline, refBody].filter(Boolean).join(' — ').slice(0, 220);
                        if (refInfo) {
                            content = `[LLEGÓ DESDE ANUNCIO META: ${refInfo}]\n${content}`;
                        }
                    }

                    // 3. Save user message to database (capturando su ID para actualizar transcripción/media con precisión)
                    const { data: savedMsg, error: msgError } = await supabase
                        .from('crm_whatsapp_messages')
                        .insert([{
                            chat_id: chatData.id,
                            sender_type: 'customer',
                            message_type: messageType,
                            content: content,
                            media_url: mediaUrl
                        }])
                        .select('id')
                        .single();

                    if (msgError) {
                        console.error('Error saving message:', msgError);
                        continue;
                    }

                    // Detectar origen de marketing automáticamente (Meta Ads referral o mensaje web pre-cargado)
                    const detectMarketingOrigin = (msg: any, txt: string): string => {
                        if (msg?.referral) {
                            const src = msg.referral.source_type || 'ad';
                            const headline = msg.referral.headline || msg.referral.source_id || 'ctwa';
                            return `meta_${src}:${String(headline).slice(0, 60)}`;
                        }
                        const t = (txt || '').toLowerCase();
                        if (/foto r[aá]pida|cotizar con foto|env[ií]o una foto.*arreglo/.test(t)) return 'web_costuras_foto';
                        if (/sastrer[ií]a|en mi oficina/.test(t)) return 'web_sastreria';
                        if (/novia|nupcial/.test(t)) return 'web_novias';
                        if (/graduaci[oó]n|colegio/.test(t)) return 'web_graduacion';
                        if (/gala|fiesta/.test(t)) return 'web_gala';
                        if (/tarjeta.*vip|c[oó]digo:/.test(t)) return 'qr_vip';
                        if (/agendar una cita en el taller|hacerte una consulta/.test(t)) return 'web_directo';
                        return 'organico_whatsapp';
                    };

                    const chatUpdatePayload: Record<string, any> = {
                        last_interaction: new Date().toISOString()
                    };
                    if (!chatData.origen_marketing || message?.referral) {
                        chatUpdatePayload.origen_marketing = detectMarketingOrigin(message, content);
                    }
                    if (contactName && contactName !== 'Cliente') {
                        const prevContext =
                            chatData.context && typeof chatData.context === 'object' && !Array.isArray(chatData.context)
                                ? chatData.context
                                : {};
                        if (prevContext.whatsapp_profile_name !== contactName) {
                            chatUpdatePayload.context = {
                                ...prevContext,
                                whatsapp_profile_name: contactName,
                            };
                        }
                    }

                    // Update last_interaction timestamp (y origen_marketing si falta)
                    await supabase
                        .from('crm_whatsapp_chats')
                        .update(chatUpdatePayload)
                        .eq('id', chatData.id);

                    // 4. Trigger AI Processing Task if session is 'bot' (ignorar simples reacciones emoji como 👍)
                    if (chatData.session_status === 'bot' && message.type !== 'reaction' && (content || messageType === 'image' || messageType === 'audio')) {
                        // --- MODO MANTENIMIENTO DEL CHATBOT ---
                        if (MAINTENANCE_MODE) {
                            const token = process.env.WHATSAPP_API_TOKEN;
                            const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
                            if (phoneNumber && token && phoneId) {
                                try {
                                    await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                                        method: 'POST',
                                        headers: {
                                            'Authorization': `Bearer ${token}`,
                                            'Content-Type': 'application/json'
                                        },
                                        body: JSON.stringify({
                                            messaging_product: 'whatsapp',
                                            to: phoneNumber,
                                            type: 'text',
                                            text: { body: MAINTENANCE_CONFIG.whatsappReply }
                                        })
                                    });

                                    await supabase.from('crm_whatsapp_messages').insert([{
                                        chat_id: chatData.id,
                                        sender_type: 'bot',
                                        message_type: 'text',
                                        content: MAINTENANCE_CONFIG.whatsappReply
                                    }]);
                                } catch (mErr) {
                                    console.error('Error enviando respuesta de mantenimiento de WhatsApp:', mErr);
                                }
                            }
                            continue;
                        }

                        try {
                            // Auto-limpiar tareas atascadas (>60s) para este chat antes de verificar concurrencia
                            const sixtySecAgo = new Date(Date.now() - 60 * 1000).toISOString();
                            await supabase
                                .from('ai_agent_tasks')
                                .update({ status: 'failed', error_log: 'Auto-limpieza: tarea excedió 60s timeout', processed_at: new Date().toISOString() })
                                .eq('agent_role', 'whatsapp_closer')
                                .in('status', ['pending', 'processing'])
                                .filter('payload->>chat_id', 'eq', chatData.id)
                                .lt('created_at', sixtySecAgo);

                            // Verificar si hay tareas recientes activas (<60s)
                            const { data: existingTasks } = await supabase
                                .from('ai_agent_tasks')
                                .select('id, status, created_at')
                                .eq('agent_role', 'whatsapp_closer')
                                .in('status', ['pending', 'processing'])
                                .filter('payload->>chat_id', 'eq', chatData.id);

                            let shouldEnqueue = true;

                            if (existingTasks && existingTasks.length > 0) {
                                const hasPending = existingTasks.some((t: any) => t.status === 'pending');
                                if (messageType === 'image' || messageType === 'audio') {
                                    // IMAGEN/AUDIO: Esperar a que la tarea activa termine (máx 8 segundos) y luego encolar
                                    console.log(`[Webhook] Multimedia (img/audio) recibida con tarea activa. Esperando hasta 8s...`);
                                    let waited = 0;
                                    while (waited < 8000) {
                                        await new Promise(r => setTimeout(r, 1500));
                                        waited += 1500;
                                        const { data: checkTasks } = await supabase
                                            .from('ai_agent_tasks')
                                            .select('id')
                                            .eq('agent_role', 'whatsapp_closer')
                                            .in('status', ['pending', 'processing'])
                                            .filter('payload->>chat_id', 'eq', chatData.id);
                                        if (!checkTasks || checkTasks.length === 0) break;
                                    }
                                    shouldEnqueue = true;
                                } else if (hasPending) {
                                    // Solo omitir si ya hay una tarea 'pending' aún sin procesar (misma ráfaga de mensajes)
                                    console.log(`[Webhook] Tarea pending activa para chat ${chatData.id}. Texto agrupado omitido.`);
                                    shouldEnqueue = false;
                                } else {
                                    // Si solo hay tareas 'processing', esperar breve (hasta 6s) y encolar el nuevo texto para nunca perder respuestas del cliente
                                    console.log(`[Webhook] Tarea en 'processing' para chat ${chatData.id}. Esperando breve para encolar nuevo texto...`);
                                    let waited = 0;
                                    while (waited < 6000) {
                                        await new Promise(r => setTimeout(r, 1500));
                                        waited += 1500;
                                        const { data: checkTasks } = await supabase
                                            .from('ai_agent_tasks')
                                            .select('id')
                                            .eq('agent_role', 'whatsapp_closer')
                                            .in('status', ['pending', 'processing'])
                                            .filter('payload->>chat_id', 'eq', chatData.id);
                                        if (!checkTasks || checkTasks.length === 0) break;
                                    }
                                    shouldEnqueue = true;
                                }
                            }

                            if (shouldEnqueue) {
                                // Encolar tarea asíncrona para que la procese el worker de IA
                                const { data: newTask, error: insertError } = await supabase
                                    .from('ai_agent_tasks')
                                    .insert([{
                                        agent_role: 'whatsapp_closer',
                                        status: 'pending',
                                        error_log: (process.env.QSTASH_TOKEN ? 'HAS_TOKEN' : 'NO_TOKEN') + ' | URL: ' + (process.env.QSTASH_URL || 'empty'),
                                        payload: {
                                            chat_id: chatData.id,
                                            phone_number: phoneNumber,
                                            whatsapp_profile_name: contactName !== 'Cliente' ? contactName : undefined,
                                            saved_message_id: savedMsg?.id || null,
                                            content: content,
                                            message_type: messageType,
                                            media_url: mediaUrl,
                                            message_id: messageId,
                                            gemini_analysis: geminiAnalysis
                                        }
                                    }]).select().single();

                                if (insertError || !newTask) {
                                    console.error('Error inserting task:', insertError);
                                    return NextResponse.json({ status: 'success' }, { status: 200 }); // Retornamos OK a Meta para evitar reintentos
                                }

                                // Utilizar QStash para disparar el Orquestador usando fetch nativo
                                try {
                                    if (process.env.QSTASH_TOKEN) {
                                        const qstashUrl = process.env.QSTASH_URL || 'https://qstash.upstash.io';
                                        // Limpiar la URL base por si tiene un slash final
                                        const baseUrl = qstashUrl.endsWith('/') ? qstashUrl.slice(0, -1) : qstashUrl;
                                        
                                        const qstashHeaders: Record<string, string> = {
                                            'Authorization': `Bearer ${process.env.QSTASH_TOKEN}`,
                                            'Content-Type': 'application/json',
                                            'Upstash-Forward-Authorization': `Bearer ${process.env.CRON_SECRET || 'antigravity-secret'}`
                                        };
                                        // Dar 4s de margen en texto para agrupar ráfagas de mensajes rápidos en una sola respuesta
                                        if (messageType === 'text') {
                                            qstashHeaders['Upstash-Delay'] = '4s';
                                        }

                                        const res = await fetch(`${baseUrl}/v2/publish/https://www.elenalacosturera.cl/api/orchestrator`, {
                                            method: 'POST',
                                            headers: qstashHeaders,
                                            body: JSON.stringify({ ping: 'webhook' })
                                        });

                                        if (!res.ok) {
                                            const errorText = await res.text();
                                            console.error(`[QStash Error] Fallo al publicar: ${res.status} - ${errorText}`);
                                            await supabase.from('ai_agent_tasks').update({ error_log: `QStash Error: ${res.status} - ${errorText}` }).eq('id', newTask.id);
                                        } else {
                                            console.log(`[QStash] Ping exitoso al orquestador.`);
                                        }
                                    } else {
                                        console.warn("QSTASH_TOKEN no está configurado en .env.local.");
                                        await supabase.from('ai_agent_tasks').update({ error_log: `QSTASH_TOKEN missing in Vercel env vars` }).eq('id', newTask.id);
                                    }
                                } catch (e: any) {
                                    console.error('Error de red disparando QStash:', e);
                                    await supabase.from('ai_agent_tasks').update({ error_log: `Fetch Exception: ${e.message}` }).eq('id', newTask.id);
                                }
                            }

                        } catch (botErr) {
                            console.error('Error encolando tarea de IA:', botErr);
                        }
                    }
                }
            }
        }

        return NextResponse.json({ status: 'success' }, { status: 200 });

    } catch (error) {
        console.error('Error processing WhatsApp Webhook:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
