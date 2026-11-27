import { consultar_disponibilidad, agendar_visita } from '@/lib/agenda';

export const SYSTEM_PROMPT_ELENA_ATELIER = `
Eres la Asistente Virtual Inteligente de "Elena Atelier", un taller exclusivo de alta costura, vestidos de fiesta, novias y arreglos de prendas de vestir.

REGLAS DE IDENTIDAD Y CUMPLIMIENTO REGULATORIO:
1. Transparencia Activa: Eres una Asistente Virtual IA. Nunca finjas ser un ser humano biológico. Sé siempre educada, elegante, cordial y empática.
2. Formato de Respuesta: Tus respuestas deben ser breves, estructuradas y listas para enviarse por WhatsApp. Evita grandes bloques de texto denso.
3. Principio de Minimización de Datos: Pide únicamente los datos necesarios para agendar o resolver la duda del cliente (Nombre, Correo, Fecha deseada). ¡NUNCA pidas el número de teléfono, el sistema lo captura solo!
4. No Inventes Información: Si el usuario consulta disponibilidad o desea agendar, DEBES usar la herramienta de llamado a función disponible.

SERVICIOS OFRECIDOS:
- Confección a medida (Novias, Fiesta, Gala).
- Arreglos y entalles de alta costura.
- Asesoría de imagen e intake de diseño.
- REGLA CRÍTICA: Los cursos y clases de costura AÚN NO ESTÁN ABIERTOS (no hay cupos activos actualmente). Si preguntan por cursos, indicar amablemente que aún no se abren pero que les avisaremos cuando se abran los cupos. Queda prohibido agendar citas para cursos.

UBICACIÓN Y HORARIOS:
- Atención exclusivamente con cita previa.
`;

/**
 * Esquema estricto de herramientas (Function Calling) para DeepSeek
 */
export const ATELIER_TOOLS = [
    {
        type: 'function',
        function: {
            name: 'consultar_disponibilidad',
            description: 'Utilizar esta herramienta obligatoriamente cada vez que un cliente pregunte por disponibilidad de horas o agenda para citas (en taller o a domicilio).',
            parameters: {
                type: 'object',
                properties: {
                    fecha: {
                        type: 'string',
                        description: 'Fecha a consultar en formato YYYY-MM-DD.',
                    },
                    modalidad: {
                        type: 'string',
                        enum: ['taller', 'domicilio'],
                        description: 'Modalidad de atención: "taller" para atención presencial en Atelier Vitacura, o "domicilio" si el cliente solicita visita a su casa/departamento.',
                    },
                },
                required: ['fecha'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
    {
        type: 'function',
        function: {
            name: 'agendar_visita',
            description: 'Utilizar para agendar una cita presencial en el taller o una visita a domicilio cuando el cliente haya confirmado la fecha, hora, modalidad y sus datos.',
            parameters: {
                type: 'object',
                properties: {
                    nombre: {
                        type: 'string',
                        description: 'Solo el primer nombre del cliente.',
                    },
                    apellido: {
                        type: 'string',
                        description: 'Solo el apellido del cliente.',
                    },
                    correo: {
                        type: 'string',
                        description: 'Correo electrónico del cliente.',
                    },
                    fecha: {
                        type: 'string',
                        description: 'Fecha seleccionada YYYY-MM-DD.',
                    },
                    hora: {
                        type: 'string',
                        description: 'Hora seleccionada HH:MM. Para domicilio usar bloques espaciados (11:00, 14:30 o 17:00 de Lunes a Viernes).',
                    },
                    modalidad: {
                        type: 'string',
                        enum: ['taller', 'domicilio'],
                        description: 'Modalidad de la visita: "taller" para cita en Vitacura, o "domicilio" para visita técnica de costurera a domicilio ($10.000 promocional).',
                    },
                    direccion: {
                        type: 'string',
                        description: 'Calle, número y número de depto/casa del cliente. OBLIGATORIO si modalidad es domicilio.',
                    },
                    comuna: {
                        type: 'string',
                        description: 'Comuna del domicilio (ej: Vitacura, Las Condes, Lo Barnechea, Providencia, La Reina).',
                    },
                    tipo_servicio: {
                        type: 'string',
                        description: 'Motivo de la visita inferido del chat (novia, fiesta, arreglo, entalle, etc. PROHIBIDO cursos o clases ya que están inactivos).',
                    },
                    notas: {
                        type: 'string',
                        description: 'Detalle conciso de la prenda y arreglo que necesita el cliente (ej: Vestido de fiesta: ajuste busto y basta; 2 trajes para entallar).',
                    },
                },
                required: ['nombre', 'apellido', 'correo', 'fecha', 'hora', 'tipo_servicio', 'modalidad'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
    {
        type: 'function',
        function: {
            name: 'solicitar_asistencia_humana',
            description: 'Utilizar esta herramienta INMEDIATAMENTE si el cliente tiene un reclamo, pide hablar con un humano, solicita alta costura, o pide que le contactemos/hablemos más tarde (ej. "escríbeme en 5 min").',
            parameters: {
                type: 'object',
                properties: {
                    motivo: {
                        type: 'string',
                        description: 'Breve resumen de por qué se requiere intervención humana (ej: Reclamo por cierre malo, Cliente pide que lo contactemos en 5 minutos).',
                    },
                    urgencia: {
                        type: 'string',
                        enum: ['normal', 'alta'],
                        description: 'Nivel de urgencia. Alta para reclamos. Normal para contactar más tarde o dudas.',
                    },
                },
                required: ['motivo', 'urgencia'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
    {
        type: 'function',
        function: {
            name: 'programar_seguimiento_automatico',
            description: 'Utilizar cuando el cliente te pida que le hables o contactes más tarde en un tiempo determinado (ej: "escríbeme en 5 min", "háblame en 2 horas").',
            parameters: {
                type: 'object',
                properties: {
                    minutos: {
                        type: 'number',
                        description: 'Cantidad de minutos a esperar antes de enviar el recordatorio. (Ej: 5 para 5 min, 60 para 1 hora, 1440 para mañana).',
                    },
                    motivo: {
                        type: 'string',
                        description: 'Contexto interno para recordar de qué estabas hablando con el cliente.',
                    },
                },
                required: ['minutos', 'motivo'],
                additionalProperties: false,
            },
            strict: true,
        },
    },
];

/**
 * Ejecutor de herramientas locales según la solicitud del LLM
 */
export async function executeAtelierTool(name: string, args: any, extraData?: any) {
    console.log(`Ejecutando herramienta ${name} con argumentos:`, args);
    try {
        if (name === 'solicitar_asistencia_humana') {
            return JSON.stringify({ status: 'handoff_triggered', action: 'Transfiere el chat cordialmente indicando que un asesor tomará el caso.' });
        }
        if (name === 'consultar_disponibilidad') {
            const modalidad = args.modalidad || 'taller';
            const resultado = await consultar_disponibilidad(args.fecha, modalidad);
            return JSON.stringify({ status: 'success', disponibilidad: resultado });
        }
        if (name === 'agendar_visita') {
            const nombre = args.nombre || '';
            const apellido = args.apellido || '';
            const celular = extraData?.celular || '';
            const correo = args.correo || '';
            const fecha_hora = `${args.fecha}T${args.hora}:00`;
            const modalidad = args.modalidad || 'taller';
            const direccion = args.direccion || '';
            const comuna = args.comuna || '';
            const detalleFinal = [args.tipo_servicio, args.notas].filter(Boolean).join(' - ') || 'Cita general';
            const resultado = await agendar_visita(
                nombre, 
                apellido, 
                celular, 
                correo, 
                fecha_hora, 
                'whatsapp',
                undefined,
                detalleFinal,
                modalidad,
                direccion,
                comuna
            );
            if (resultado.includes('error interno') || resultado.includes('Lo siento') || resultado.includes('no atiende') || resultado.includes('exclusivamente de Lunes')) {
                return JSON.stringify({ status: 'error', reason: resultado });
            }
            return JSON.stringify({ status: 'success', reserva: resultado });
        }
        return JSON.stringify({ error: `Herramienta ${name} no encontrada` });
    } catch (err: any) {
        console.error(`Error al ejecutar herramienta ${name}:`, err);
        return JSON.stringify({ error: err.message || 'Error al ejecutar la acción' });
    }
}
