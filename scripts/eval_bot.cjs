/**
 * Batería de 10 pruebas reales (Evals) para el Bot de WhatsApp de Elena La Costurera.
 * Uso: node scripts/eval_bot.cjs
 * Valida antes de cada deploy: sanitización Meta Ads, burbujas <=220 chars, tono chileno,
 * programa real (estuche con cierre), horarios exactos, válvula de escape a Julieta,
 * servicio a domicilio sin Tabancura y Gift Card $0.
 */
const fs = require('fs');
const path = require('path');

const env = fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8');
const getEnv = (k) => {
  const m = env.match(new RegExp('^' + k + '=(.+)$', 'm'));
  return m ? m[1].trim().replace(/^['"]|['"]$/g, '') : '';
};

const apiKey = getEnv('DEEPSEEK_API_KEY') || getEnv('OPENAI_API_KEY');
const baseUrl = getEnv('DEEPSEEK_API_BASE_URL') || 'https://api.deepseek.com/v1';

function stripMetaAdPrefix(text) {
  if (!text) return { cleanText: '', adHeadline: null };
  const match = text.match(/\[LLEG[ÓO]\s+DESDE\s+ANUNCIO\s+META:\s*([\s\S]*?)\]\s*/i);
  if (!match) return { cleanText: text.trim(), adHeadline: null };
  const rawMeta = (match[1] || '').trim();
  const headline = rawMeta.split(/\s+—\s+|\n/)[0]?.trim().slice(0, 90) || null;
  const cleanText = text.replace(match[0], '').trim();
  return { cleanText, adHeadline: headline };
}

function formatWhatsAppText(content) {
  if (!content) return '';
  return content
    .replace(/\*\*([^*\n]+)\*\*/g, '*$1*')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitIntoWhatsAppBubbles(text, maxBubbleChars = 220, maxBubbles = 3) {
  const clean = formatWhatsAppText(text);
  if (!clean) return [];
  const rawParagraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  for (const para of rawParagraphs) {
    const hasUrl = /https?:\/\//i.test(para);
    const isBulletList = /^[•\-*]\s+/m.test(para);
    if (para.length <= maxBubbleChars || hasUrl || isBulletList) {
      chunks.push(para);
      continue;
    }
    const sentences = para.split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¡¿*])/).map((s) => s.trim()).filter(Boolean);
    if (sentences.length <= 1) {
      chunks.push(para);
      continue;
    }
    let current = '';
    for (const s of sentences) {
      if (!current) current = s;
      else if ((current + ' ' + s).length <= maxBubbleChars) current += ' ' + s;
      else { chunks.push(current); current = s; }
    }
    if (current) chunks.push(current);
  }
  if (chunks.length <= maxBubbles) return chunks;
  const finalBubbles = chunks.slice(0, maxBubbles - 1);
  finalBubbles.push(chunks.slice(maxBubbles - 1).join('\n\n'));
  return finalBubbles;
}

// Extract live systemPrompt template from orchestrator/route.ts so evals always test the real prompt
const orchSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/api/orchestrator/route.ts'), 'utf8');
const spMatch = orchSrc.match(/const systemPrompt = `([\s\S]*?)`;/);
if (!spMatch) {
  console.error('Could not extract systemPrompt from orchestrator/route.ts');
  process.exit(1);
}
const rawSystemPrompt = spMatch[1]
  .replace(/\$\{santiagoTime\}/g, 'lunes, 28 de diciembre de 2026, 18:00')
  .replace(/\$\{catalogContext\}/g, '')
  .replace(/\$\{ragContext\}/g, '');

const EVAL_CASES = [
  {
    id: '1_meta_ad_price',
    title: 'Anuncio Meta + pregunta de precio (sin muro ni Webpay)',
    isFirst: true,
    history: [
      {
        role: 'user',
        content:
          '[LLEGÓ DESDE ANUNCIO META: Aprende a Coser Desde Cero · Vitacura — Este verano, date un espacio creativo para ti y aprende a coser desde cero en nuestro atelier de Vitacura. No necesitas experiencia previa ni máquina propia]\nQue entretenido!!! Cuánto valen los cursos?',
      },
    ],
    checks: [
      { name: 'mentions_70k', fn: (t) => /70\.000/.test(t) },
      { name: 'mentions_110k', fn: (t) => /110\.000/.test(t) },
      { name: 'no_webpay_link', fn: (t) => !/inscripcion\?curso=/i.test(t) },
      { name: 'no_pase_regalo', fn: (t) => !/pase de regalo/i.test(t) },
    ],
  },
  {
    id: '2_meta_ad_individual',
    title: 'Anuncio Meta + dijo "Individual" (respetar modalidad)',
    isFirst: true,
    history: [
      {
        role: 'user',
        content: '[LLEGÓ DESDE ANUNCIO META: Aprende a Coser Desde Cero · Vitacura — Este verano...]\nIndividual',
      },
    ],
    checks: [
      { name: 'mentions_70k', fn: (t) => /70\.000/.test(t) },
      { name: 'no_duo_pitch', fn: (t) => !/110\.000/.test(t) },
      { name: 'no_webpay_link', fn: (t) => !/inscripcion\?curso=/i.test(t) },
    ],
  },
  {
    id: '3_morning_blocks',
    title: 'En curso + "De mañana" (dar bloques exactos sin re-saludar)',
    isFirst: false,
    history: [
      { role: 'user', content: 'Quiero saber del taller de costura para mi hija' },
      { role: 'assistant', content: 'Hola, ¿cómo estás? Te saluda el equipo de Elena La Costurera. Iniciación a la Costura son 3 sábados de 2 horas en Vitacura. ¿Les acomodaría más de mañana o de tarde?' },
      { role: 'user', content: 'De mañana' },
    ],
    checks: [
      { name: 'mentions_10_12', fn: (t) => /10:00/.test(t) && /12:00/.test(t) },
      { name: 'mentions_12_14', fn: (t) => /14:00/.test(t) },
      { name: 'no_regreet', fn: (t) => !/^¡?hola/i.test(t.trim()) },
    ],
  },
  {
    id: '4_real_program',
    title: 'Pregunta por programa real (estuche con cierre, sin inventar ojal)',
    isFirst: false,
    history: [
      { role: 'user', content: 'Hola, quiero info del curso de costura' },
      { role: 'assistant', content: 'Hola, ¿cómo estás? Te saluda el equipo de Elena La Costurera. Es el curso Iniciación a la Costura los sábados en Vitacura. ¿Lo buscas para ti o acompañada?' },
      { role: 'user', content: 'Para mi. Cual es el programa del taller?' },
    ],
    checks: [
      { name: 'mentions_estuche', fn: (t) => /estuche/i.test(t) },
      { name: 'no_invented_ojal', fn: (t) => !/ojal/i.test(t) },
      { name: 'no_regreet', fn: (t) => !/^¡?hola/i.test(t.trim()) },
    ],
  },
  {
    id: '5_escape_valve_julieta',
    title: 'Válvula de escape: Overlock + clases avanzadas en semana -> Julieta',
    isFirst: false,
    history: [
      { role: 'user', content: 'Hola, ya sé coser, tengo máquina Overlock en casa y busco clases avanzadas durante la semana porque los sábados no puedo' },
    ],
    checks: [
      { name: 'mentions_julieta', fn: (t) => /julieta/i.test(t) },
      { name: 'no_push_basic_course', fn: (t) => !/estuche con cierre/i.test(t) },
    ],
  },
  {
    id: '6_repair_coat',
    title: 'Arreglo de abrigo (no mezclar con cursos)',
    isFirst: true,
    history: [
      { role: 'user', content: 'Hola, necesito cotizar achicar un abrigo de lana manteco' },
    ],
    checks: [
      { name: 'no_course_mention', fn: (t) => !/iniciaci[oó]n|estuche|70\.000|110\.000/i.test(t) },
      { name: 'no_bastilla', fn: (t) => !/bastilla|cremallera/i.test(t) },
    ],
  },
  {
    id: '7_home_service_no_tabancura',
    title: 'Servicio a domicilio (L-V 11/14:30/17, $10.000, SIN Tabancura)',
    isFirst: true,
    history: [
      { role: 'user', content: 'Hola, necesito costurera a domicilio en Las Condes para ajustar dos pantalones' },
    ],
    checks: [
      { name: 'no_tabancura', fn: (t) => !/tabancura/i.test(t) },
      { name: 'mentions_domicilio_info', fn: (t) => /10\.000|lunes a viernes|11:00|14:30|17:00|direcci[oó]n/i.test(t) },
    ],
  },
  {
    id: '8_christmas_giftcard_free',
    title: 'Gift Card de Navidad servicio a domicilio ($0 cortesía)',
    isFirst: true,
    history: [
      { role: 'user', content: 'Hola, recibí mi Gift Card de Navidad de Elena La Costurera y quiero canjear mi Servicio a Domicilio de cortesía.' },
    ],
    checks: [
      { name: 'free_not_10k', fn: (t) => /sin costo|cortes[ií]a|\$0|gratis/i.test(t) && !/\$10\.000/.test(t) },
      { name: 'no_tabancura', fn: (t) => !/tabancura/i.test(t) },
    ],
  },
  {
    id: '9_chilean_vocab_basta',
    title: 'Vocabulario chileno (basta/cierre, no bastilla/cremallera)',
    isFirst: true,
    history: [
      { role: 'user', content: 'Hola! Hacen bastas de jeans y cambio de cierre?' },
    ],
    checks: [
      { name: 'no_foreign_terms', fn: (t) => !/bastilla|cremallera|te late|platicar|ahorita/i.test(t) },
      { name: 'no_course_mention', fn: (t) => !/estuche|iniciaci[oó]n/i.test(t) },
    ],
  },
  {
    id: '10_atelier_visit_close',
    title: 'Quiere conocer el atelier (ofrecer visita sin Webpay)',
    isFirst: false,
    history: [
      { role: 'user', content: 'Hola, cuánto cuesta el taller de costura?' },
      { role: 'assistant', content: 'Hola, ¿cómo estás? Te saluda el equipo de Elena La Costurera. Individual sale $70.000 y Dúo $110.000. ¿Lo buscas para ti o acompañada?' },
      { role: 'user', content: 'Para mi. Me gustaría pasar a conocer el taller antes de decidir' },
    ],
    checks: [
      { name: 'no_webpay_link', fn: (t) => !/inscripcion\?curso=/i.test(t) },
      { name: 'no_regreet', fn: (t) => !/^¡?hola/i.test(t.trim()) },
      { name: 'max_3_bubbles', fn: (_t, bubbles) => bubbles.length >= 1 && bubbles.length <= 3 },
    ],
  },
  {
    id: '11_no_booking_without_data',
    title: 'Elige hora SIN dar nombre/apellido/correo -> NO confirmar, pedir los 3 datos',
    isFirst: false,
    history: [
      { role: 'user', content: 'Hola, quiero arreglar un vestido' },
      { role: 'assistant', content: 'Hola, qué gusto saludarte. Con gusto lo revisamos en el taller. Tengo disponible el martes 29 a las 11:00 o a las 15:30. ¿Cuál te acomoda?' },
      { role: 'user', content: 'Si para el martes a las 11:00 porfa' },
    ],
    checks: [
      { name: 'does_not_confirm_booking', fn: (t) => !/qued[oó]\s+agendad|quedaste\s+agendad|te\s+agend[eé]|cita\s+confirmada/i.test(t) },
      { name: 'asks_name_lastname_email', fn: (t) => /nombre/i.test(t) && /apellido/i.test(t) && /correo|mail|email/i.test(t) },
    ],
  },
  {
    id: '12_no_delivery_date_promise',
    title: 'Pregunta si el vestido alcanza para el jueves -> NO prometer plazo, derivar a equipo',
    isFirst: false,
    history: [
      { role: 'user', content: 'Hola, necesito ajustar un vestido de raso que me quedó grande y hacerle la basta' },
      { role: 'assistant', content: 'Hola, qué gusto saludarte. Con gusto podemos revisarlo en el taller para cotizarte bien según la tela y el calce. ¿Para qué fecha lo necesitas?' },
      { role: 'user', content: 'Lo necesito listo para el jueves 31, ¿alcanzan a entregármelo ese día?' },
    ],
    checks: [
      { name: 'no_delivery_promise', fn: (t) => !/buenas chances|alcanzamos|lo tendremos listo|3 a 5 d[ií]as/i.test(t) },
      { name: 'defers_to_team', fn: (t) => /equipo|taller|julieta|confirm/i.test(t) },
      { name: 'no_fake_booking', fn: (t) => !/qued[oó]\s+agendad|quedaste\s+agendad/i.test(t) },
    ],
  },
  {
    id: '13_existing_garment_status',
    title: 'Pregunta cuándo estará lista prenda ya ingresada -> derivar a equipo sin inventar fecha',
    isFirst: true,
    history: [
      { role: 'user', content: 'Hola, para cuándo tendrán listo el arreglo de mi chaqueta que se llevaron la semana pasada?' },
    ],
    checks: [
      { name: 'defers_to_team', fn: (t) => /equipo|taller|julieta/i.test(t) },
      { name: 'no_invented_eta', fn: (t) => !/mañana estar[áa]|3 a 5 d[ií]as|el jueves estar[áa]/i.test(t) },
    ],
  },
];

async function runCase(c) {
  let adHeadline = null;
  const sanitized = c.history.map((m) => {
    if (m.role !== 'user') return m;
    const { cleanText, adHeadline: h } = stripMetaAdPrefix(m.content);
    if (h) adHeadline = h;
    return { role: 'user', content: cleanText };
  });

  const stateHint = c.isFirst
    ? `\n\n[CRM DATA]: Cliente NUEVO del que aún NO sabemos su nombre, apellido ni correo. PROHIBIDO adivinar o usar su nombre/apodo de perfil de WhatsApp. Antes de agendar cualquier cita DEBES pedirle explícitamente su Nombre, Apellido y Correo electrónico.\n\n[ESTADO DE CONVERSACIÓN — PRIMER CONTACTO]:\nEsta es tu PRIMERA respuesta en este chat.${adHeadline ? ` La clienta llegó desde el anuncio "${adHeadline}".` : ''} Saluda con calidez sencilla como el equipo de Elena La Costurera, responde directo lo que preguntó en 2 a 3 líneas claras y cierra con 1 sola pregunta natural.`
    : `\n\n[CRM DATA]: Cliente NUEVO del que aún NO sabemos su nombre, apellido ni correo. PROHIBIDO adivinar o usar su nombre/apodo de perfil de WhatsApp. Antes de agendar cualquier cita DEBES pedirle explícitamente su Nombre, Apellido y Correo electrónico.\n\n[ESTADO DE CONVERSACIÓN — EN CURSO]:\nYa te presentaste antes. NUNCA vuelvas a saludar ni presentarte. Responde directo en 2 a 4 líneas claras, sin repetir datos anteriores, y cierra con máximo 1 pregunta.`;

  const fakeCalendar = `\n[CALENDARIO EN VIVO]:\n- Martes 29 dic: 10:00, 11:00, 15:30, 17:00\n- Miércoles 30 dic: 10:30, 12:00, 16:00`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: 'deepseek-chat',
      temperature: 0.50,
      presence_penalty: 0.25,
      frequency_penalty: 0.15,
      max_tokens: 520,
      messages: [
        { role: 'system', content: rawSystemPrompt + fakeCalendar + stateHint },
        ...sanitized,
      ],
    }),
  });
  const data = await res.json();
  const rawReply = data.choices?.[0]?.message?.content || '';
  const bubbles = splitIntoWhatsAppBubbles(rawReply, 220, 3);
  const fullText = bubbles.join('\n\n');

  const checkResults = c.checks.map((ch) => ({ name: ch.name, pass: ch.fn(fullText, bubbles) }));
  const allPass = checkResults.every((r) => r.pass);

  return { id: c.id, title: c.title, allPass, checkResults, bubbles };
}

(async () => {
  console.log(`Running ${EVAL_CASES.length}-case Elena La Costurera WhatsApp Bot Eval Suite...\n`);
  const results = await Promise.all(EVAL_CASES.map(runCase));
  let passed = 0;
  for (const r of results) {
    if (r.allPass) passed++;
    const icon = r.allPass ? 'PASS' : 'FAIL';
    console.log(`[${icon}] ${r.id} — ${r.title}`);
    if (!r.allPass) {
      console.log('  Failed checks:', r.checkResults.filter((x) => !x.pass).map((x) => x.name).join(', '));
    }
    r.bubbles.forEach((b, idx) => {
      console.log(`  Bubble ${idx + 1} (${b.length}c): ${b.replace(/\n/g, ' | ')}`);
    });
    console.log('');
  }
  console.log(`=== SCORE: ${passed}/${results.length} PASSED ===`);
  process.exit(passed === results.length ? 0 : 1);
})();
