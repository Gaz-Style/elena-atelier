import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

// OpenAI client will be initialized lazily inside the route handler

const COURSES_INFO = {
    iniciacion: { name: 'Iniciación a la Costura', price: 70000, duoPrice: 110000, level: 'Principiante (desde 2° Medio)', duration: '3 clases de 2 horas (6 horas totales) los días sábados', includes: 'Desde 2° Medio en adelante (~15+ años). Uso de máquina de coser recta, funciones y partes principales, primer proyecto (estuche con cierre), materiales incluidos, vigencia 6 meses para regalo y profesoras profesionales con trayectoria en los más prestigiosos atelieres de alta costura de Santiago' },
    confeccion: { name: 'Costura & Confección', price: 105000, level: 'Intermedio', duration: '3 sesiones de 2 horas (6 horas)', includes: 'Materiales incluidos (Próximamente)' },
    arreglos: { name: 'Arreglos & Sastrería', price: 80000, level: 'Intermedio', duration: '2 sesiones de 2 horas', includes: 'Materiales incluidos (Próximamente)' },
    patronaje: { name: 'Patronaje & Diseño', price: 120000, level: 'Avanzado', duration: '4 sesiones de 2 horas', includes: 'Materiales incluidos (Próximamente)' },
    pack: { name: 'Pack Formación Completa', price: 1146000, level: 'Todos los niveles', duration: '12 meses de acceso', includes: 'Todos los cursos + materiales (Próximamente)' },
    asesoria: { name: 'Asesoría Personalizada (1 hora)', price: 70000, level: 'Avanzado', duration: '1 hora cronológica (1 a 1)', includes: 'Exclusivo para estudiantes avanzados que ya saben coser y necesitan despejar dudas de su propio proyecto. Uso de máquinas e insumos básicos (no incluye telas).' },
};

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const { messages, leadId, leadName, courseId, courseName, currentLevel } = body;

        if (!messages || !Array.isArray(messages)) {
            return NextResponse.json({ error: 'Mensajes inválidos.' }, { status: 400 });
        }

        const courseInfo = COURSES_INFO[courseId as keyof typeof COURSES_INFO] || { name: courseName, price: 'a consultar' };
        const formatCLP = (n: number) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);

        const systemPrompt = `Eres Elena IA, la asistente virtual de Elena Atelier, un exclusivo atelier de costura y alta costura en Vitacura, Santiago.
Estás hablando con ${leadName}, quien está interesada en el "${courseInfo.name}".
Su nivel de experiencia actual: ${currentLevel || 'no especificado'}.

INFORMACIÓN DEL CURSO QUE LE INTERESA:
- Nombre: ${courseInfo.name}
- Nivel: ${courseInfo.level}
- Duración: ${courseInfo.duration}
- Precio: ${typeof courseInfo.price === 'number' ? formatCLP(courseInfo.price) : courseInfo.price}${'duoPrice' in courseInfo && courseInfo.duoPrice ? ` (o Pack 2 estudiantes / Madre e Hija: ${formatCLP(courseInfo.duoPrice)})` : ''}
- Incluye: ${courseInfo.includes}
- Horarios: Sábados desde las 10:00 hasta las 20:00 hrs (bloques de 2 horas con clases de 45 min y break de 15 min: 10:00, 12:00, 14:00, 16:00 y 18:00 hrs)
- Lugar: Tabancura 1091, Of. 319, Vitacura

TU OBJETIVO:
1. Responde sus dudas sobre el curso con calidez y precisión
2. Genera entusiasmo genuino, no presión agresiva
3. Si muestra intención de inscribirse → guíala con un CTA claro ("te puedo reservar un lugar ahora mismo")
4. Si tiene una duda muy específica que no puedes resolver, o pide hablar con una persona → dile que la conectarás con Elena directamente

ESTILO: Amable, cálida, experta, sofisticada. Usa "tú" informal. Respuestas concisas (máx 3 párrafos). No uses asteriscos ni markdown.

NUNCA inventes precios que no están arriba. NUNCA prometas descuentos adicionales sin confirmar.`;

        const openai = new OpenAI({ 
            apiKey: process.env.OPENAI_API_KEY || 'placeholder_for_build',
            baseURL: 'https://api.deepseek.com/v1' 
        });

        const completion = await openai.chat.completions.create({
            model: 'deepseek-chat',
            messages: [
                { role: 'system', content: systemPrompt },
                ...messages
            ],
            max_tokens: 400,
            temperature: 0.7,
        });

        const reply = completion.choices[0].message.content || '';

        // Detect if AI is handing off to human
        const isHandoff = /elena directamente|conectar.*elena|hablar.*persona|asesora humana|transferir/i.test(reply);

        // Update chat transcript in Supabase if we have a leadId
        if (leadId) {
            const updatedTranscript = [...messages, { role: 'assistant', content: reply }];
            await supabase
                .from('course_leads')
                .update({
                    chat_transcript: updatedTranscript,
                    status: isHandoff ? 'handoff' : 'chatting',
                    updated_at: new Date().toISOString()
                })
                .eq('id', leadId);
        }

        return NextResponse.json({ reply, isHandoff });
    } catch (err) {
        console.error('Chat API error:', err);
        return NextResponse.json({ error: 'Error al conectar con el asistente. Por favor intenta de nuevo.' }, { status: 500 });
    }
}
