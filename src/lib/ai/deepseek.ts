import { createClient } from '@supabase/supabase-js';

// Modelos soportados para el enrutamiento asimétrico
export const DEEPSEEK_MODELS = {
    FLASH: 'deepseek-chat', // Representa V4 Flash / V3 para respuestas ultra rápidas
    REASONER: 'deepseek-reasoner', // Representa R1 para razonamiento complejo
};

export interface DeepSeekMessage {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string;
    name?: string;
    reasoning_content?: string;
    tool_calls?: any[];
    tool_call_id?: string;
}

/**
 * Formatea respuestas del LLM a sintaxis nativa limpia de WhatsApp
 * (convierte **negrita** markdown a *negrita* de WhatsApp y remueve encabezados ###).
 */
export function formatWhatsAppText(content: string): string {
    if (!content) return '';
    return content
        .replace(/\*\*([^*\n]+)\*\*/g, '*$1*')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * Filtra y remueve bloques de razonamiento <think>...</think> si existen en el texto
 */
export function sanitizeDeepSeekResponse(content: string): string {
    if (!content) return '';
    // Erradicar cualquier contenido encerrado entre <think> y </think>
    let cleaned = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    // Limpiar posibles etiquetas sueltas por truncación
    cleaned = cleaned.replace(/<\/?think>/gi, '').trim();
    
    // Limpiar fuga de tokens internos de herramientas (DeepSeek DSML)
    cleaned = cleaned.replace(/<\s*\|\s*DSML\s*\|[\s\S]*$/gi, '').trim();
    
    return cleaned;
}

/**
 * Fallback Enterprise automático con Gemini 2.5 Flash si DeepSeek falla o alcanza cuota.
 */
async function generateGeminiFallbackCompletion({
    messages,
    tools = [],
    temperature = 0.50,
    maxTokens = 520,
}: {
    messages: DeepSeekMessage[];
    tools?: any[];
    temperature?: number;
    maxTokens?: number;
}) {
    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) throw new Error('GEMINI_API_KEY no disponible para failover');

    const systemParts = messages
        .filter((m) => m.role === 'system')
        .map((m) => ({ text: m.content }));

    const contents: any[] = [];
    for (const m of messages) {
        if (m.role === 'system') continue;
        if (m.role === 'tool') {
            contents.push({
                role: 'user',
                parts: [{ text: `[Resultado herramienta ${m.name || 'tool'}]: ${m.content}` }],
            });
            continue;
        }
        const role = m.role === 'assistant' ? 'model' : 'user';
        const text = m.content || (m.tool_calls ? `[Tool call solicitada]` : '');
        if (!text) continue;
        contents.push({ role, parts: [{ text }] });
    }

    const geminiTools = tools.length > 0
        ? [{
            functionDeclarations: tools
                .filter((t) => t?.function?.name)
                .map((t) => {
                    const params = t.function.parameters ? { ...t.function.parameters } : { type: 'object', properties: {} };
                    delete params.additionalProperties;
                    return {
                        name: t.function.name,
                        description: t.function.description || '',
                        parameters: params,
                    };
                }),
        }]
        : undefined;

    const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                systemInstruction: systemParts.length > 0 ? { parts: systemParts } : undefined,
                contents,
                tools: geminiTools,
                generationConfig: { temperature, maxOutputTokens: maxTokens },
            }),
        }
    );

    if (!res.ok) {
        throw new Error(`Gemini Failover HTTP ${res.status}: ${await res.text()}`);
    }

    const data = await res.json();
    const parts = data.candidates?.[0]?.content?.parts || [];
    const textParts = parts.filter((p: any) => typeof p.text === 'string').map((p: any) => p.text);
    const fnCalls = parts
        .filter((p: any) => p.functionCall)
        .map((p: any, idx: number) => ({
            id: `gem_call_${Date.now()}_${idx}`,
            type: 'function',
            function: {
                name: p.functionCall.name,
                arguments: JSON.stringify(p.functionCall.args || {}),
            },
        }));

    return {
        content: sanitizeDeepSeekResponse(textParts.join('\n')),
        reasoningContent: null,
        toolCalls: fnCalls.length > 0 ? fnCalls : null,
        usage: data.usageMetadata || null,
        provider: 'gemini-fallback',
    };
}

/**
 * Cliente de Inferencia DeepSeek para Elena Atelier con Failover automático a Gemini 2.5 Flash
 */
export async function generateDeepSeekCompletion({
    messages,
    model = DEEPSEEK_MODELS.FLASH,
    tools = [],
    temperature = 0.50,
    presencePenalty = 0.25,
    frequencyPenalty = 0.15,
    maxTokens = 520,
}: {
    messages: DeepSeekMessage[];
    model?: string;
    tools?: any[];
    temperature?: number;
    presencePenalty?: number;
    frequencyPenalty?: number;
    maxTokens?: number;
}) {
    const apiKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY; // Fallback para compatibilidad
    const baseUrl = process.env.DEEPSEEK_API_BASE_URL || 'https://api.deepseek.com/v1';

    if (!apiKey) {
        console.warn('DEEPSEEK_API_KEY no configurada. Intentando failover a Gemini...');
        return generateGeminiFallbackCompletion({ messages, tools, temperature, maxTokens });
    }

    try {
        const payload: any = {
            model,
            messages,
            temperature,
            max_tokens: maxTokens,
            presence_penalty: presencePenalty,
            frequency_penalty: frequencyPenalty,
            stream: false,
        };

        if (tools && tools.length > 0) {
            payload.tools = tools;
        }

        const response = await fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
            },
            body: JSON.stringify(payload),
        });

        if (!response.ok) {
            const errorBody = await response.text();
            throw new Error(`DeepSeek API Error HTTP ${response.status}: ${errorBody}`);
        }

        const data = await response.json();
        const choice = data.choices?.[0];
        const message = choice?.message;

        // Separar reasoning_content (DeepSeek R1 / V3 con modo reflexivo) del contenido público
        const reasoningContent = message?.reasoning_content || null;
        let content = message?.content || '';

        // Aplicar filtro de desinfección de trazas de pensamiento
        content = sanitizeDeepSeekResponse(content);

        return {
            content,
            reasoningContent,
            toolCalls: message?.tool_calls || null,
            usage: data.usage || null,
            provider: 'deepseek',
        };
    } catch (error) {
        console.error('Error al llamar a DeepSeek API, activando failover a Gemini 2.5 Flash:', error);
        try {
            return await generateGeminiFallbackCompletion({ messages, tools, temperature, maxTokens });
        } catch (fallbackErr) {
            console.error('Failover Gemini también falló:', fallbackErr);
            throw error;
        }
    }
}
