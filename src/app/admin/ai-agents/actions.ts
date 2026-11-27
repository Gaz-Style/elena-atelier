'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { generateEmbedding } from '@/lib/ai/rag';

export type BotLearning = {
    id: number;
    category: string;
    content: string;
    created_at: string;
    metadata?: any;
};

export async function getBotLearnings(): Promise<BotLearning[]> {
    try {
        const supabase = await createClient();
        const { data, error } = await supabase
            .from('bot_knowledge_base')
            .select('id, category, content, created_at, metadata')
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Error fetching bot learnings:', error);
            return [];
        }

        return data || [];
    } catch (e) {
        console.error('Exception fetching bot learnings:', e);
        return [];
    }
}

export async function addBotLearning(formData: FormData) {
    const content = (formData.get('content') as string)?.trim();
    const category = (formData.get('category') as string)?.trim() || 'regla_negocio';

    if (!content) {
        return { error: 'El contenido de la regla o aprendizaje no puede estar vacío.' };
    }

    try {
        const supabase = await createClient();
        
        // Generar embedding opcional para búsqueda vectorial
        let embedding = null;
        try {
            embedding = await generateEmbedding(content);
        } catch (embErr) {
            console.warn('No se pudo generar embedding, se insertará sin vector:', embErr);
        }

        const insertPayload: any = {
            category,
            content,
            metadata: {
                created_by: 'admin_panel',
                source: 'feedback_loop'
            }
        };

        if (embedding && embedding.length > 0) {
            insertPayload.embedding = embedding;
        }

        const { error } = await supabase
            .from('bot_knowledge_base')
            .insert([insertPayload]);

        if (error) {
            console.error('Error adding bot learning:', error);
            return { error: error.message };
        }

        revalidatePath('/admin/ai-agents');
        return { success: true };
    } catch (e: any) {
        console.error('Exception adding bot learning:', e);
        return { error: e.message || 'Error al guardar la regla.' };
    }
}

export async function deleteBotLearning(id: number) {
    try {
        const supabase = await createClient();
        const { error } = await supabase
            .from('bot_knowledge_base')
            .delete()
            .eq('id', id);

        if (error) {
            console.error('Error deleting bot learning:', error);
            return { error: error.message };
        }

        revalidatePath('/admin/ai-agents');
        return { success: true };
    } catch (e: any) {
        console.error('Exception deleting bot learning:', e);
        return { error: e.message || 'Error al eliminar la regla.' };
    }
}
