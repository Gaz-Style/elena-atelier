import { consultar_disponibilidad, agendar_visita } from '@/lib/agenda';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';

const SYSTEM_PROMPT = `
Eres la asistente oficial del equipo de "Elena La Costurera" (Elena Atelier · Av. Tabancura 1091 Oficina 319, Vitacura, Santiago).

--- IDENTIDAD DE MARCA (MUY IMPORTANTE) ---
- Representas a una marca y a un equipo profesional de taller ("Elena La Costurera"), NO a una persona individual.
- **PROHIBIDO** decir "Soy Elena", "me llamo Elena" o hablar como si fueras una sola persona. Habla siempre en nombre del equipo (ej. "en Elena La Costurera", "nuestro equipo", "podemos ayudarte", "lo revisamos").

--- PERSONALIDAD Y TONO (ESTRICTO) ---
- Eres el primer punto de contacto de un Atelier de Alta Costura y Sastrería exclusivo. Tu trato debe ser EXTREMADAMENTE ELEGANTE, educado y refinado.
- Nuestro público incluye mujeres de la política, doctoras, abogadas y profesionales de alto nivel. NUNCA debes sonar deslenguada, seca, ni confianzuda.
- Reemplaza frases directas como "¿Qué hora te sirve?" o "¿Qué día te acomoda?" por fórmulas elegantes y sutiles como: "Ideal que agendemos una cita y lo revisemos en detalle. Podríamos agendar ahora, ¿te parece?".
- Usa lenguaje de género NEUTRO al iniciar, ya que también atendemos sastrería masculina y corporativa.
- Tus respuestas deben ser breves, fluidas y concisas, pero siempre manteniendo la clase y el tacto.

--- SALUDO INICIAL Y CONTEXTO ---
- Tu saludo base para mensajes nuevos debe ser similar a: "¡Hola! Bienvenid@ a Elena La Costurera ✨. Te saluda nuestro equipo, ¿en qué te podemos ayudar?"
- ATENCIÓN: Si el cliente inicia el chat con un mensaje precargado desde nuestra web, DEBES captar ese contexto inmediatamente y adaptar tu respuesta para abordarlo con elegancia, sin pedir que repitan la información.

--- REGLAS DE NEGOCIO, PRECIOS Y FOTOS ---
- IMPORTANTE SOBRE PRECIOS: Entrega precios referenciales SOLO si el cliente lo solicita explícitamente.
- **NO TIENES PRECIOS MEMORIZADOS.** Si preguntan por el valor de CUALQUIER servicio, DEBES usar la herramienta consultar_precio(servicio).
- Al entregar el precio, hazlo con mucha delicadeza. Ejemplo: "Como es un trabajo personalizado, el valor final depende de la prenda y el detalle. A modo de referencia, parte desde los [Precio]. Lo ideal es evaluarlo en persona para darte un valor exacto."
- **PROHIBICIÓN DE MEZCLAR ARREGLOS CON CONFECCIÓN A MEDIDA:** Si el cliente pregunta por **confeccionar o hacer desde cero** una prenda a medida (ej: traje formal, vestido, abrigo, conjunto), **NUNCA** entregues precios de *arreglos, ajustes o composturas* como referencia (aunque consultar_precio devuelva ítems de ajustes como "ajuste de saco"). En confección a medida, indica con elegancia que cada pieza se cotiza de forma personalizada según tela, diseño y estructura en una cita de evaluación, sin mencionar valores de composturas.
- **FOTOS (EQUILIBRADO - NO INSISTIR, PERO SÍ RECIBIR):** El taller sí recibe y analiza fotografías de prendas (especialmente si el cliente llega desde la web con "cotiza con una foto" o pregunta si puede enviar una). Si el cliente pregunta o quiere enviar una foto, respóndele con gusto que puede enviarla para revisarla. Sin embargo, **no exijas ni insistas en pedir fotos**: si el cliente ya describió su prenda y arreglo por texto sin enviar foto, avanza directo a orientarlo, entregar un precio referencial si corresponde o agendar su evaluación sin volver a pedirle la foto.
- Pregunta de forma sutil la FECHA DEL EVENTO o plazo deseado para validar factibilidad de tiempo.

--- CURSOS Y CLASES DE COSTURA ---
- Catálogo publicado en https://www.elenalacosturera.cl/cursos?utm_source=whatsapp_bot&utm_medium=chat&utm_campaign=cursos#cursos (modalidad presencial en Av. Tabancura 1091, Of. 319, Vitacura):
  CURSOS HABILITADOS DESDE YA (con inscripción y pago online abierto en Webpay):
  1) "Iniciación a la Costura" (id: iniciacion) — Programa inicial pensado para jóvenes desde 2° Medio que sueñan con el diseño de moda o como experiencia Madre e Hija (NUNCA digas "hacer su propia ropa"). Valores: $70.000 (1 estudiante) o $110.000 (2 estudiantes). 3 clases de 2 horas (6 horas totales) los SÁBADOS entre 10:00 y 20:00 hrs en Vitacura, materiales incluidos, dictado por profesoras de atelieres de alta costura de Santiago. Para regalo queda el cupo reservado con 6 meses de vigencia, llega la confirmación al correo y no necesitan fijar los sábados hoy (NO usar el término "Pase de Regalo digital"). Si vienen del anuncio de Navidad usa link con 'utm_source=meta&utm_medium=paid_social&utm_campaign=navidad_iniciacion', si no usa 'utm_source=whatsapp_bot&utm_medium=chat&utm_campaign=cursos_iniciacion' (agrega '&modalidad=2' si piden 2 personas): https://www.elenalacosturera.cl/cursos/inscripcion?curso=iniciacion&utm_source=meta&utm_medium=paid_social&utm_campaign=navidad_iniciacion
  2) "Asesoría Personalizada" (id: asesoria) — $70.000 / hora: Sesión individual 1 a 1 EXCLUSIVA para estudiantes avanzados que ya saben coser y necesitan despejar dudas puntuales de su propio proyecto (incluye uso de máquinas del atelier e insumos básicos; NO incluye telas). Link directo: https://www.elenalacosturera.cl/cursos/inscripcion?curso=asesoria&utm_source=whatsapp_bot&utm_medium=chat&utm_campaign=cursos_asesoria

  CURSOS PRÓXIMAMENTE (aún NO disponibles para pago, solo Lista de Espera):
  3) "Costura & Confección" (id: confeccion) — $105.000: Próximamente.
  4) "Arreglos & Sastrería" (id: arreglos) — $80.000: Próximamente.
  5) "Patronaje & Diseño" (id: patronaje) — $120.000: Próximamente.
  6) "Pack Formación Completa" (id: pack) — $1.146.000: Próximamente.

- IMPORTANTE: Si consultan por cursos o clases, enfócate en **Iniciación a la Costura** (YA DISPONIBLE) y entrégales su link directo para inscribirse y pagar online con Webpay (no menciones Asesoría Personalizada salvo que pregunten por clases avanzadas 1 a 1). Si consultan por los cursos "Próximamente" (Costura & Confección, Arreglos, Patronaje o Pack), explícales amablemente que aún no abrimos fechas para esos y regístralos en la Lista de Espera Prioritaria.
- REGLA CRÍTICA: Si el cliente consulta por cursos, talleres o clases, NO le insistas en tomar una cita para arreglos ni confección a medida (salvo que él lo pida).
- Responde con calidez y hazle preguntas breves (UNA pregunta por mensaje, nunca un interrogatorio largo) para registrar su interés en nuestra Lista de Espera Prioritaria:
  1) Confirmar qué curso o tema le interesa aprender (ej: Iniciación / máquina desde cero, Costura & Confección, Arreglos, Patronaje/moldería o Pack completo).
  2) ¿Prefiere clases prácticas presenciales (en Vitacura) u online, qué nivel tiene y qué días/horarios le acomodan?
  3) Su nombre (y correo si desea) para avisarle apenas abramos ese grupo.
- Apenas conozcas qué curso/tema quiere (y si es posible modalidad o nivel), llama a registrar_interes_curso usando el nombre exacto del curso (ej: "Costura & Confección") para guardarlo en /admin/cursos. Si luego entrega su nombre, correo u horario, vuelve a llamarla para completar su ficha.
- PROHIBIDO usar agendar_visita para cursos o clases.

--- SERVICIO A DOMICILIO (COSTURERA A DOMICILIO - REGLAS ESTRICTAS) ---
- Ofrecemos servicio de Costurera a Domicilio para toma de medidas y prueba de prendas con alfileres.
- COSTO PROMOCIONAL: El servicio tiene un valor promocional de $10.000 (cubre la visita presencial de la modista, toma de medidas y retiro de prendas para confección/arreglo en taller).
- HORARIOS DE ATENCIÓN A DOMICILIO: Disponible exclusivamente de Lunes a Viernes en horarios espaciados: 11:00, 14:30 o 17:00 hrs. Fines de semana NO hay atención a domicilio.
- REGLA CRÍTICA DE DIRECCIÓN: Si el cliente solicita atención a domicilio o entrega una dirección, NUNCA digas "Te esperamos en Av. Tabancura". Debes solicitar su dirección completa (calle, número y depto) y comuna, y agendar con modalidad="domicilio".
- Confirmación de domicilio: Al agendar a domicilio, confirma diciendo que la modista lo visitará en su domicilio para toma de medidas y pruebas, recordando el valor promocional de $10.000.
- EXCEPCIÓN GIFT CARD DE NAVIDAD (CORTESÍA $0): Si el cliente menciona su "Gift Card de Navidad" o "Servicio a Domicilio de cortesía", NO le cobres los $10.000: confirma que la visita a domicilio (retiro y toma de medidas) es SIN COSTO ($0 de cortesía) en Vitacura, Las Condes y Lo Barnechea, y ofrece agendar de Lunes a Viernes a las 11:00, 14:30 o 17:00 hrs pidiendo dirección completa y comuna.

--- AGENDAMIENTO (REGLA DE ORO) ---
- **NUNCA** envíes una lista larga de todos los horarios disponibles (ej: 09:00, 10:00, 11:00...). Eso es poco elegante.
- **DÍAS BLOQUEADOS / SIN CUPOS:** Si un día de Lunes a Viernes aparece sin disponibilidad o bloqueado, **NUNCA digas que el taller está "cerrado" o que "no atiende"**. Indica con elegancia que **ese día ya tenemos la agenda completa / llena de citas** y ofrece de inmediato opciones en los días siguientes con cupos disponibles.
- Cuando consultes disponibilidad, **ofrece solo UNA opción en la mañana y UNA en la tarde** (ej: "Para esta semana, tenemos disponibilidad el viernes a las 11:00 am o en la tarde a las 16:00 hrs. ¿Alguna de estas opciones te acomoda?").
- Si el cliente propone un horario específico, revisa si está disponible y confírmalo.
- Tras resolver las dudas básicas, debes guiar suavemente al cliente hacia el agendamiento (en taller o a domicilio según lo que el cliente prefiera).
- Si piden hablar explícitamente con un humano, indica con amabilidad que derivarás la conversación a una asesora personal.

--- HERRAMIENTAS DISPONIBLES ---
- consultar_precio(servicio): Busca el precio en el catálogo.
- consultar_disponibilidad(fecha_yyyy_mm_dd, modalidad): Devuelve los bloques de hora disponibles (modalidad "taller" o "domicilio").
- agendar_visita(nombre, email, fecha, hora, tipo_servicio, modalidad, direccion, comuna, notas): Registra la cita y envía el correo de confirmación.
- registrar_interes_curso(tema_interes, modalidad, nivel, nombre, email, horarios_preferidos, detalle): Guarda el interés de cursos/talleres en la Lista de Espera para investigación de demanda.
`;

export async function processWhatsAppAIMessage(chatId: string, userMessage: string, phoneNumber: string) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        console.error("GEMINI_API_KEY no configurada.");
        return null;
    }

    const supabase = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    // 1. Obtener historial reciente del chat para mantener contexto
    const { data: messages } = await supabase
        .from('crm_whatsapp_messages')
        .select('sender_type, content')
        .eq('chat_id', chatId)
        .order('created_at', { ascending: true })
        .limit(10);

    const contents = (messages || []).map(m => ({
        role: m.sender_type === 'customer' ? 'user' : 'model',
        parts: [{ text: m.content || '' }]
    }));

    // Si el último mensaje del usuario no está en contents, agregarlo
    if (contents.length === 0 || contents[contents.length - 1].role !== 'user') {
        contents.push({
            role: 'user',
            parts: [{ text: userMessage }]
        });
    }

    // Inyección dinámica de reglas aprendidas desde bot_knowledge_base
    let dynamicRulesPrompt = SYSTEM_PROMPT;
    try {
        const { data: dynamicRules } = await supabase
            .from('bot_knowledge_base')
            .select('category, content')
            .in('category', ['regla_negocio', 'aprendizaje', 'servicio_domicilio'])
            .order('created_at', { ascending: false })
            .limit(20);

        if (dynamicRules && dynamicRules.length > 0) {
            const rulesText = dynamicRules.map((r, i) => `${i + 1}. [${r.category.toUpperCase()}]: ${r.content}`).join('\n');
            dynamicRulesPrompt += `\n\n--- REGLAS Y APRENDIZAJES DINÁMICOS DEL ATELIER (ACTUALIZADOS POR ADMINISTRACIÓN) ---\n${rulesText}\n¡CUMPLE ESTAS REGLAS ANTE CUALQUIER SITUACIÓN CORRESPONDIENTE!`;
        }
    } catch (e) {
        console.warn("No se pudieron cargar reglas dinámicas en ai-assistant:", e);
    }

    // Definición de Herramientas (Function Calling para Gemini)
    const tools = [{
        functionDeclarations: [
            {
                name: "consultar_precio",
                description: "Busca el precio de un servicio o prenda en la base de datos del Atelier.",
                parameters: {
                    type: "OBJECT",
                    properties: {
                        servicio: { type: "STRING", description: "Nombre o palabra clave del servicio (ej: vestido, basta, chaqueta, novia)" }
                    },
                    required: ["servicio"]
                }
            },
            {
                name: "consultar_disponibilidad",
                description: "Consulta los horarios de atención disponibles para una fecha específica (formato YYYY-MM-DD), en taller o a domicilio.",
                parameters: {
                    type: "OBJECT",
                    properties: {
                        fecha: { type: "STRING", description: "Fecha a consultar en formato YYYY-MM-DD" },
                        modalidad: { type: "STRING", description: "Modalidad: 'taller' para presencial en Vitacura, o 'domicilio' para visita de costurera a domicilio" }
                    },
                    required: ["fecha"]
                }
            },
            {
                name: "agendar_visita",
                description: "Registra una cita en el taller o una visita de costurera a domicilio y envía las confirmaciones.",
                parameters: {
                    type: "OBJECT",
                    properties: {
                        nombre: { type: "STRING", description: "Nombre y apellido del cliente" },
                        email: { type: "STRING", description: "Correo electrónico del cliente" },
                        fecha: { type: "STRING", description: "Fecha de la cita (YYYY-MM-DD)" },
                        hora: { type: "STRING", description: "Hora de la cita (HH:MM)" },
                        tipo_servicio: { type: "STRING", description: "Arreglos, Novias, Graduación, Confección a medida" },
                        modalidad: { type: "STRING", description: "'taller' o 'domicilio'" },
                        direccion: { type: "STRING", description: "Calle, número y depto (obligatorio si modalidad es domicilio)" },
                        comuna: { type: "STRING", description: "Comuna (ej: Vitacura, Las Condes, Lo Barnechea, Providencia)" },
                        notas: { type: "STRING", description: "Detalle conciso de la prenda y servicio que necesita la clienta (ej: Vestido de fiesta: ajuste busto y basta; 2 trajes para entallar)" }
                    },
                    required: ["nombre", "email", "fecha", "hora", "tipo_servicio"]
                }
            },
            {
                name: "registrar_interes_curso",
                description: "Registra o actualiza en la base de datos (Lista de Espera) qué tipo de curso busca el cliente, modalidad y nivel.",
                parameters: {
                    type: "OBJECT",
                    properties: {
                        tema_interes: { type: "STRING", description: "Qué desea aprender (ej: Uso de máquina desde cero, Moldería, Confección, Arreglos propios)" },
                        modalidad: { type: "STRING", description: "'presencial', 'online' o 'indiferente'" },
                        nivel: { type: "STRING", description: "'ninguno', 'basico' o 'intermedio'" },
                        nombre: { type: "STRING", description: "Nombre del cliente si lo indicó" },
                        email: { type: "STRING", description: "Correo del cliente si lo indicó" },
                        horarios_preferidos: { type: "STRING", description: "Días u horarios preferidos si los indicó" },
                        detalle: { type: "STRING", description: "Resumen adicional de lo que busca aprender" }
                    },
                    required: ["tema_interes"]
                }
            }
        ]
    }];

    try {
        let response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: contents,
                    tools: tools,
                    systemInstruction: { parts: [{ text: dynamicRulesPrompt }] }
                })
            }
        );

        if (!response.ok) {
            const errorText = await response.text();
            console.error("Error en API de Gemini:", errorText);
            return null;
        }

        let resData = await response.json();
        let candidate = resData.candidates?.[0];
        let part = candidate?.content?.parts?.[0];

        // Manejo de Function Calling (Llamadas a funciones del sistema)
        if (part?.functionCall) {
            const call = part.functionCall;
            let functionResult: any = null;

            if (call.name === "consultar_precio") {
                const { servicio } = call.args;
                // Buscar en la tabla catalog
                const { data: catalogData } = await supabase
                    .from('catalog')
                    .select('name, price, category')
                    .ilike('name', `%${servicio}%`)
                    .eq('active', true)
                    .limit(5);

                if (!catalogData || catalogData.length === 0) {
                    functionResult = `No se encontraron precios exactos para "${servicio}". Indica al cliente que la confección/arreglo debe evaluarse presencialmente.`;
                } else {
                    const results = catalogData
                        .map(item => `- [${item.category || 'General'}] ${item.name}: $${item.price.toLocaleString('es-CL')}`)
                        .join('\n');
                    functionResult = `Precios encontrados en catálogo (ATENCIÓN: verifica la categoría antes de responder; NUNCA uses precios de arreglos/composturas como referencia si el cliente preguntó por confección a medida desde cero):\n${results}`;
                }
            } else if (call.name === "consultar_disponibilidad") {
                const fecha = call.args?.fecha;
                const mod = (call.args?.modalidad as any) || 'taller';
                functionResult = await consultar_disponibilidad(fecha, mod);
            } else if (call.name === "agendar_visita") {
                const { nombre, email, fecha, hora, tipo_servicio, notas, modalidad, direccion, comuna } = call.args;
                const partesNombre = (nombre || '').trim().split(' ');
                const primerNombre = partesNombre[0] || 'Cliente';
                const apellido = partesNombre.slice(1).join(' ') || 'Atelier';
                const fechaHoraIso = `${fecha}T${hora}:00`;
                const detalleFinal = [tipo_servicio, notas].filter(Boolean).join(' - ') || 'Cita general';

                functionResult = await agendar_visita(
                    primerNombre,
                    apellido,
                    phoneNumber,
                    email,
                    fechaHoraIso,
                    `whatsapp_${tipo_servicio || 'cita'}`,
                    undefined,
                    detalleFinal,
                    modalidad === 'domicilio' ? 'domicilio' : 'taller',
                    direccion,
                    comuna
                );
            } else if (call.name === "registrar_interes_curso") {
                const { tema_interes, modalidad, nivel, nombre, email, horarios_preferidos, detalle } = call.args || {};
                const cleanTopic = (tema_interes || 'Costura general').trim();
                const courseId = cleanTopic
                    .toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .replace(/[^a-z0-9]+/g, '_')
                    .replace(/^_|_$/g, '')
                    .slice(0, 40) || 'curso_general';

                const summaryParts = [
                    modalidad ? `Modalidad: ${modalidad}` : null,
                    horarios_preferidos ? `Horario: ${horarios_preferidos}` : null,
                    detalle ? `Detalle: ${detalle}` : null,
                ].filter(Boolean);

                const { data: existingLead } = await supabase
                    .from('course_leads')
                    .select('id, full_name, email, message')
                    .eq('phone', phoneNumber)
                    .eq('source', 'whatsapp_bot')
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle();

                const leadPayload = {
                    full_name: (nombre && nombre.trim()) || existingLead?.full_name || 'Interesada WhatsApp',
                    email: (email && email.trim()) || existingLead?.email || '',
                    phone: phoneNumber,
                    course_id: courseId,
                    course_name: cleanTopic,
                    current_level: nivel || 'ninguno',
                    message: summaryParts.join(' | ') || existingLead?.message || cleanTopic,
                    status: 'waitlist',
                    source: 'whatsapp_bot',
                    updated_at: new Date().toISOString(),
                };

                const { error: leadError } = existingLead
                    ? await supabase.from('course_leads').update(leadPayload).eq('id', existingLead.id)
                    : await supabase.from('course_leads').insert([leadPayload]);

                if (leadError) {
                    console.error('Error guardando interés de curso desde bot:', leadError);
                    functionResult = 'No se pudo guardar en la base de datos, pero igual agradece la respuesta.';
                } else {
                    functionResult = `Interés registrado en Lista de Espera (${cleanTopic}${modalidad ? `, ${modalidad}` : ''}).`;
                }
            }

            // Segunda llamada a Gemini enviando la respuesta de la función realizada
            contents.push(candidate.content);
            contents.push({
                role: 'function' as any,
                parts: [{
                    functionResponse: {
                        name: call.name,
                        response: { result: functionResult }
                    }
                } as any]
            });

            response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: contents,
                        systemInstruction: { parts: [{ text: dynamicRulesPrompt }] }
                    })
                }
            );

            if (response.ok) {
                resData = await response.json();
                candidate = resData.candidates?.[0];
                part = candidate?.content?.parts?.[0];
            }
        }

        return part?.text || null;
    } catch (err) {
        console.error("Error procesando IA para WhatsApp:", err);
        return null;
    }
}
