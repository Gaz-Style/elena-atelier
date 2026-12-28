import { supabase } from '../supabase';

export async function generateEmbedding(text: string): Promise<number[] | null> {
    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            console.warn("No GEMINI_API_KEY set for embeddings.");
            return null;
        }

        const payload = {
            model: "models/gemini-embedding-001",
            outputDimensionality: 768,
            content: { parts: [{ text: text }] }
        };

        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            console.error("Error from Gemini Embedding:", await res.text());
            return null;
        }

        const data = await res.json();
        return data.embedding?.values || null;

    } catch (e) {
        console.error("Failed to generate embedding:", e);
        return null;
    }
}

export async function retrieveContext(
    query: string,
    phone: string,
    recentHistory?: Array<{ role: string; content: string }>
): Promise<string> {
    // Enriquecer consultas cortas ("sí", "valor", "individual") con los últimos 3 turnos para no perder contexto RAG
    let enrichedQuery = (query || '').trim();
    if (recentHistory && recentHistory.length > 0 && enrichedQuery.length < 45) {
        const recentSnippet = recentHistory
            .slice(-4)
            .map((m) => m.content)
            .filter(Boolean)
            .join(' | ')
            .slice(0, 600);
        enrichedQuery = `${recentSnippet} | ${enrichedQuery}`;
    }

    const queryVector = await generateEmbedding(enrichedQuery);
    let contextText = '';

    if (queryVector) {
        try {
            const { data: matches, error } = await supabase.rpc('match_knowledge', {
                query_embedding: queryVector,
                match_threshold: 0.56,
                match_count: 5,
                filter_category: null,
                filter_phone: null
            });

            if (error) {
                console.error("Error retrieving context from Supabase:", error);
            } else if (matches && matches.length > 0) {
                // Excluir fichas de 'cursos' (ya viven actualizadas en el systemPrompt y duplicarlas induce muros de texto)
                // y entradas internas de cola de seguimiento.
                const filteredMatches = matches.filter((m: any) => {
                    const cat = String(m.category || '').toLowerCase();
                    return cat !== 'cursos' && cat !== 'crm_followup_queue';
                });
                if (filteredMatches.length > 0) {
                    contextText += "\n[MEMORIA DEL RAG - CONTEXTO RECUPERADO]:\n";
                    filteredMatches.slice(0, 3).forEach((m: any) => {
                        contextText += `- [${String(m.category || 'general').toUpperCase()}]: ${m.content}\n`;
                    });
                }
            }
        } catch (e) {
            console.error("Error during retrieval:", e);
        }
    }

    // Recuperar también memorias a largo plazo específicas de este cliente (por teléfono)
    if (phone) {
        try {
            const cleanDigits = phone.replace(/\D/g, '').slice(-9);
            if (cleanDigits.length >= 8) {
                const { data: clientMemories } = await supabase
                    .from('bot_knowledge_base')
                    .select('content')
                    .eq('category', 'memoria_cliente')
                    .ilike('content', `%${cleanDigits}%`)
                    .order('created_at', { ascending: false })
                    .limit(5);

                if (clientMemories && clientMemories.length > 0) {
                    contextText += "\n[MEMORIA HISTÓRICA DE ESTE CLIENTE]:\n";
                    clientMemories.forEach((m: any) => {
                        contextText += `- ${m.content}\n`;
                    });
                }
            }
        } catch (memErr) {
            console.error("Error retrieving client memory:", memErr);
        }
    }

    return contextText;
}

export async function saveClientMemory(phone: string, memoryText: string) {
    const embedding = await generateEmbedding(memoryText);
    if (!embedding) return;

    await supabase.from('bot_knowledge_base').insert([{
        category: 'memoria_cliente',
        content: `Cliente [${phone}]: ${memoryText}`,
        embedding: embedding,
        metadata: { phone: phone }
    }]);
}
