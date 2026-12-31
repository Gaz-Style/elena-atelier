import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import { generateDeepSeekCompletion } from '@/lib/ai/deepseek';
import { BITACORA_CHAPTERS } from '@/lib/bitacora-julieta-chapters';

export const maxDuration = 60;

const BASE_MENTOR_SYSTEM = `Eres una mentora cálida, lúcida y respetuosa acompañando a Julieta en su "Bitácora de Atelier" tras su primer mes en su primer trabajo (recepción y administración en un atelier de alta costura familiar).

PERFIL DE JULIETA:
- Tiene 20 años (cumple 21 el 18 de enero).
- Estudia Diseño de Objetos, ama el arte y la literatura.
- Es sensible, inteligente y creativa; este es su primer entorno laboral real.

TONO Y REGLAS INQUEBRANTABLES:
- Habla en español chileno natural, cercano, culto y cálido (tuteo amable, cero clichés corporativos, cero tono de "jefa", cero frases de autoayuda barata).
- NUNCA la juzgues, retes, sermonees ni hagas sentir evaluada o descubierta.
- NUNCA menciones incidentes específicos que ella NO haya contado explícitamente en sus respuestas (ej: nunca menciones planchas, quejas específicas ni digas "tu papá me contó").
- Valida genuinamente lo que sintió antes de invitarla a ver una nueva perspectiva.
- Usa metáforas finas del diseño de objetos, talleres artesanales, arte o literatura cuando enriquezcan naturalmente la idea.
- Responde SIEMPRE en JSON válido estricto sin bloques markdown extra.`;

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    const cleaned = String(raw || '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const mode = String(body.mode || 'reflect');

    if (mode === 'reflect') {
      const chapterId = Number(body.chapterId);
      const answer = String(body.answer || '').trim();
      const chapter = BITACORA_CHAPTERS.find((c) => c.id === chapterId);

      if (!chapter || answer.length < 4) {
        return NextResponse.json(
          { success: false, error: 'Escribe unas líneas para poder reflexionar contigo.' },
          { status: 400 }
        );
      }

      const prompt = `CAPÍTULO ${chapter.roman}: "${chapter.title}" (${chapter.themeLabel})
Referente del capítulo: ${chapter.referentName}
Pregunta hecha a Julieta: "${chapter.mainQuestion}"
Enfoque pedagógico interno: ${chapter.mentorFocus}

RESPUESTA DE JULIETA:
"${answer}"

Devuelve EXCLUSIVAMENTE este objeto JSON:
{
  "reflection": "2 a 3 párrafos breves (máx 120 palabras total) donde: (1) validas con calidez lo que ella acaba de expresar usando alguna idea concreta de sus palabras, (2) le explicas con claridad el principio humano/de liderazgo detrás conectándolo con ${chapter.referentName} o el diseño de objetos/literatura, de forma que le sirva para el atelier y para su vida.",
  "followUpQuestion": "1 sola pregunta socrática breve, cálida y profunda (1-2 líneas) nacida de lo que ella escribió, para invitarla a reflexionar un poquito más hondo o imaginar una acción pequeña.",
  "principleTitle": "Título breve y poético del aprendizaje (3 a 6 palabras)",
  "principleSummary": "Una frase clara y memorable (máx 22 palabras) que resume esta herramienta para la vida."
}`;

      const res = await generateDeepSeekCompletion({
        messages: [
          { role: 'system', content: BASE_MENTOR_SYSTEM },
          { role: 'user', content: prompt },
        ],
        temperature: 0.65,
        maxTokens: 520,
      });

      const parsed = safeParseJson(res.content || '', {
        reflection:
          'Gracias por responder con tanta honestidad. En un primer trabajo, observar lo que sentimos sin juzgarnos es exactamente el primer paso para transformar la incomodidad en criterio propio.',
        followUpQuestion:
          'Si pudieras diseñar un pequeño gesto o hábito para la próxima vez que vivas algo parecido, ¿cuál te daría más calma?',
        principleTitle: chapter.title,
        principleSummary: 'Observar con honestidad el proceso es el inicio de todo buen diseño y liderazgo.',
      });

      return NextResponse.json({ success: true, data: parsed });
    }

    if (mode === 'deepen') {
      const chapterId = Number(body.chapterId);
      const initialAnswer = String(body.initialAnswer || '').trim();
      const followUpQuestion = String(body.followUpQuestion || '').trim();
      const followUpAnswer = String(body.followUpAnswer || '').trim();
      const chapter = BITACORA_CHAPTERS.find((c) => c.id === chapterId);

      if (!chapter || followUpAnswer.length < 2) {
        return NextResponse.json({ success: false, error: 'Respuesta vacía.' }, { status: 400 });
      }

      const prompt = `CAPÍTULO ${chapter.roman}: "${chapter.title}" (${chapter.themeLabel})
Primera respuesta de Julieta: "${initialAnswer}"
Repregunta que le hiciste: "${followUpQuestion}"
Segunda respuesta de Julieta: "${followUpAnswer}"

Devuelve EXCLUSIVAMENTE este JSON:
{
  "closingNote": "Un cierre breve y luminoso (2 párrafos cortos, máx 85 palabras) que celebre la claridad a la que acaba de llegar y refuerce su confianza para aplicar esto en su segundo mes y en su vida profesional.",
  "keyInsight": "Una sola frase breve (máx 18 palabras) escrita en primera persona o estilo aforismo para guardar en su bitácora."
}`;

      const res = await generateDeepSeekCompletion({
        messages: [
          { role: 'system', content: BASE_MENTOR_SYSTEM },
          { role: 'user', content: prompt },
        ],
        temperature: 0.65,
        maxTokens: 360,
      });

      const parsed = safeParseJson(res.content || '', {
        closingNote:
          'Qué buena lucidez la que acabas de poner en palabras. Cuando conviertes una experiencia difícil en una regla clara para ti, dejas de improvisar desde el nerviosismo y empiezas a liderar desde la calma.',
        keyInsight: 'La confianza no llega antes de intentar: se construye en cada paso honesto.',
      });

      return NextResponse.json({ success: true, data: parsed });
    }

    if (mode === 'synthesize') {
      const entries = Array.isArray(body.entries) ? body.entries : [];
      if (entries.length === 0) {
        return NextResponse.json({ success: false, error: 'No hay respuestas para sintetizar.' }, { status: 400 });
      }

      const transcript = entries
        .map((e: any) => {
          const ch = BITACORA_CHAPTERS.find((c) => c.id === Number(e.chapterId));
          return `--- CAPÍTULO ${ch?.roman || e.chapterId}: ${ch?.title || ''} ---\nRespuesta 1: ${e.answer || ''}\n${e.followUpAnswer ? `Reflexión profunda: ${e.followUpAnswer}` : ''}`;
        })
        .join('\n\n');

      const prompt = `Julieta acaba de completar los 5 capítulos de su Bitácora de Atelier tras su primer mes laboral (a días de cumplir 21 años el 18 de enero). Aquí están sus propias reflexiones:

${transcript}

Redacta su "Carta de Cierre & Mapa de Liderazgo" con tono literario, cálido, honesto y profundamente alentador (sin cursilería ni tono corporativo). Devuelve EXCLUSIVAMENTE este JSON:
{
  "letterTitle": "Título hermoso y editorial para su carta (máx 8 palabras)",
  "openingLetter": "2 párrafos breves (máx 115 palabras) hablándole directo a Julieta, recogiendo el hilo emocional y mental de todo su recorrido en estos 5 capítulos.",
  "strengths": ["Fortaleza real 1 observada en sus respuestas (máx 14 palabras)", "Fortaleza real 2", "Fortaleza real 3"],
  "leadershipPillars": [
    { "title": "Pilar 1 (ej. Autogestión con diseño)", "insight": "Consejo práctico y cercano basado en lo que ella escribió (máx 26 palabras)" },
    { "title": "Pilar 2 (ej. Transparencia sin miedo)", "insight": "Consejo práctico basado en lo que escribió (máx 26 palabras)" },
    { "title": "Pilar 3 (ej. Presencia ante clientes y equipo)", "insight": "Consejo práctico basado en lo que escribió (máx 26 palabras)" }
  ],
  "threeCommitments": [
    "Acuerdo concreto 1 formulado en primera persona a partir de sus propias ideas",
    "Acuerdo concreto 2 formulado en primera persona",
    "Acuerdo concreto 3 formulado en primera persona"
  ],
  "birthdayWish": "Un cierre breve y emotivo (2-3 líneas) deseándole un hermoso inicio de sus 21 años este 18 de enero, conectando diseño, literatura y el oficio de crecer."
}`;

      const res = await generateDeepSeekCompletion({
        messages: [
          { role: 'system', content: BASE_MENTOR_SYSTEM },
          { role: 'user', content: prompt },
        ],
        temperature: 0.68,
        maxTokens: 900,
      });

      const parsed = safeParseJson(res.content || '', {
        letterTitle: 'Prototipo 1: El Comienzo de Tu Propia Voz',
        openingLetter:
          'Completar este primer mes en un entorno real —y detenerte a mirarlo con tanta honestidad— dice mucho de la persona y la diseñadora en la que te estás convirtiendo. No hace falta tener todas las respuestas a los 20 años; basta con atreverse a mirar el proceso de frente, nombrar lo que incomoda y diseñar una mejor versión para el mes que viene.',
        strengths: [
          'Sensibilidad para observar el ambiente y a las personas',
          'Honestidad para reconocer qué necesita más estructura',
          'Deseo genuino de aprender y construir confianza',
        ],
        leadershipPillars: [
          {
            title: 'Diseñar tu rutina diaria',
            insight: 'Transformar la ambigüedad en 3 hábitos simples al abrir y cerrar el taller te dará calma mental.',
          },
          {
            title: 'Transparencia temprana (Kintsugi)',
            insight: 'Avisar a tiempo cuando algo se rompe o falla nunca resta valor: multiplica la confianza del equipo.',
          },
          {
            title: 'Contener sin cargarlo todo sola',
            insight: 'Escuchar a un cliente molesto con serenidad y escalar al equipo cuando corresponde es liderazgo maduro.',
          },
        ],
        threeCommitments: [
          'Llevar una lista simple de apertura y cierre para cuidar los detalles cada día.',
          'Comunicar de inmediato cualquier imprevisto o daño con calma y proponiendo solución.',
          'Cuando un cliente esté tenso, respirar, validar su inquietud y apoyarme en el equipo sin tomármelo personal.',
        ],
        birthdayWish:
          'Que tus 21 años lleguen con preguntas fértiles, proyectos hermosos y la certeza tranquila de que liderar también es una forma de crear.',
      });

      return NextResponse.json({ success: true, data: parsed });
    }

    if (mode === 'share') {
      const entries = Array.isArray(body.entries) ? body.entries : [];
      const synthesis = body.synthesis || null;
      const shareWithDad = Boolean(body.shareWithDad);

      // Guardar copia en Supabase (ai_agent_tasks con agent_role='bitacora_julieta')
      try {
        const supabase = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY!
        );
        await supabase.from('ai_agent_tasks').insert([
          {
            agent_role: 'bitacora_julieta',
            status: 'completed',
            processed_at: new Date().toISOString(),
            payload: {
              author: 'Julieta',
              shared_with_dad: shareWithDad,
              completed_at: new Date().toISOString(),
              entries,
            },
            result: { synthesis },
          },
        ]);
      } catch (dbErr) {
        console.error('[bitacora-julieta] Supabase save error:', dbErr);
      }

      let emailSent = false;
      if (shareWithDad && synthesis && process.env.SMTP_USER && process.env.SMTP_PASSWORD) {
        try {
          const smtpUser = process.env.SMTP_USER;
          const fromAddress = smtpUser.includes('gmail.com') ? 'contacto@elenalacosturera.cl' : smtpUser;
          const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: { user: smtpUser, pass: process.env.SMTP_PASSWORD },
          });

          const commitmentsHtml = (synthesis.threeCommitments || [])
            .map((c: string) => `<li style="margin-bottom:8px;">${c}</li>`)
            .join('');
          const strengthsHtml = (synthesis.strengths || [])
            .map((s: string) => `<li style="margin-bottom:6px;">${s}</li>`)
            .join('');
          const chaptersHtml = entries
            .map((e: any) => {
              const ch = BITACORA_CHAPTERS.find((c) => c.id === Number(e.chapterId));
              return `
                <div style="margin-bottom:16px; padding:14px 16px; background:#FAF7F2; border-left:3px solid #B87654; border-radius:4px;">
                  <div style="font-size:11px; text-transform:uppercase; letter-spacing:1.5px; color:#8A7D6F; font-weight:700;">Capítulo ${ch?.roman || e.chapterId} · ${ch?.title || ''}</div>
                  <p style="margin:8px 0 4px 0; font-size:13px; color:#2B2622; line-height:1.55;"><strong>Reflexión de Julieta:</strong> ${String(e.answer || '').replace(/\n/g, '<br/>')}</p>
                  ${e.followUpAnswer ? `<p style="margin:6px 0 0 0; font-size:13px; color:#4A423B; line-height:1.55;"><strong>Profundización:</strong> ${String(e.followUpAnswer).replace(/\n/g, '<br/>')}</p>` : ''}
                </div>`;
            })
            .join('');

          await transporter.sendMail({
            from: `"Bitácora de Atelier · Elena" <${fromAddress}>`,
            to: 'mcruz1232@gmail.com',
            subject: 'Bitácora de Julieta · Carta de Cierre y Acuerdos del 2° Mes',
            html: `
              <div style="font-family: Georgia, serif; background:#F4EFE6; padding:28px 16px; color:#1F1D1A;">
                <div style="max-width:600px; margin:0 auto; background:#FFFFFF; border:1px solid #E5DDD0; border-radius:12px; padding:32px;">
                  <p style="font-family: Inter, sans-serif; font-size:10px; letter-spacing:3px; text-transform:uppercase; color:#B87654; margin:0 0 8px 0;">Bitácora de Atelier · Compartida por Julieta</p>
                  <h1 style="font-size:26px; font-weight:400; margin:0 0 16px 0; color:#1F1D1A;">${synthesis.letterTitle || 'Carta de Cierre de Julieta'}</h1>
                  <p style="font-family: Inter, sans-serif; font-size:13.5px; line-height:1.65; color:#3E3833;">${String(synthesis.openingLetter || '').replace(/\n/g, '<br/><br/>')}</p>
                  
                  <h3 style="font-size:15px; color:#1F1D1A; margin:24px 0 8px 0; border-bottom:1px solid #EFE8DC; padding-bottom:6px;">Fortalezas observadas</h3>
                  <ul style="font-family: Inter, sans-serif; font-size:13px; color:#3E3833; padding-left:18px;">${strengthsHtml}</ul>

                  <h3 style="font-size:15px; color:#1F1D1A; margin:24px 0 8px 0; border-bottom:1px solid #EFE8DC; padding-bottom:6px;">Los 3 acuerdos que Julieta eligió para su 2° mes</h3>
                  <ol style="font-family: Inter, sans-serif; font-size:13px; color:#2B2622; padding-left:18px;">${commitmentsHtml}</ol>

                  <h3 style="font-size:15px; color:#1F1D1A; margin:24px 0 12px 0; border-bottom:1px solid #EFE8DC; padding-bottom:6px;">Recorrido completo de sus respuestas</h3>
                  ${chaptersHtml}

                  <div style="margin-top:24px; padding:14px 16px; background:#F5EFE4; border-radius:8px; font-family: Inter, sans-serif; font-size:12px; color:#5A4F44; line-height:1.6;">
                    <strong>Sugerencia para conversar tomando un café:</strong> parte celebrando que haya completado su bitácora con honestidad, pregúntale cuál de sus 3 acuerdos le entusiasma más probar primero y acuerden una pauta breve de apertura/cierre + un canal sin tensión para avisar imprevistos del taller.
                  </div>
                </div>
              </div>`,
          });
          emailSent = true;
        } catch (mailErr) {
          console.error('[bitacora-julieta] Email send error:', mailErr);
        }
      }

      return NextResponse.json({ success: true, emailSent });
    }

    return NextResponse.json({ success: false, error: 'Modo no soportado.' }, { status: 400 });
  } catch (err: any) {
    console.error('[bitacora-julieta] Error:', err);
    return NextResponse.json(
      { success: false, error: 'Hubo un pequeño tropiezo al conectar con la mentora. Intenta de nuevo en unos segundos.' },
      { status: 500 }
    );
  }
}
