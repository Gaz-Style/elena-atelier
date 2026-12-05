export interface ColacionConfig {
    activo: boolean;
    inicio: string; // HH:mm
    fin: string;    // HH:mm
}

export const DEFAULT_COLACION: ColacionConfig = {
    activo: true,
    inicio: '13:30',
    fin: '14:30',
};

export function parseTimeToMinutes(timeStr: string): number {
    const [hh = '0', mm = '0'] = timeStr.split(':');
    return parseInt(hh, 10) * 60 + parseInt(mm, 10);
}

export function formatMinutesToHHMM(totalMinutes: number): string {
    const hh = Math.floor(totalMinutes / 60).toString().padStart(2, '0');
    const mm = (totalMinutes % 60).toString().padStart(2, '0');
    return `${hh}:${mm}`;
}

export async function getColacionConfig(supabaseClient: any): Promise<ColacionConfig> {
    try {
        const { data } = await supabaseClient
            .from('bot_knowledge_base')
            .select('content')
            .eq('category', 'horario_colacion')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (data?.content) {
            const parsed = JSON.parse(data.content);
            if (typeof parsed?.inicio === 'string' && typeof parsed?.fin === 'string') {
                return {
                    activo: parsed.activo !== false,
                    inicio: parsed.inicio.substring(0, 5),
                    fin: parsed.fin.substring(0, 5),
                };
            }
        }
    } catch (err) {
        console.error('Error leyendo horario_colacion:', err);
    }

    return DEFAULT_COLACION;
}

export function generateTallerSlots(
    horaInicio: string,
    horaFin: string,
    colacion: ColacionConfig,
    slotDurationMinutes = 60
): string[] {
    const startMin = parseTimeToMinutes(horaInicio);
    const endMin = parseTimeToMinutes(horaFin);
    const slots: string[] = [];

    const colStartMin = parseTimeToMinutes(colacion.inicio);
    const colEndMin = parseTimeToMinutes(colacion.fin);

    // Media jornada (ej: sábado hasta las 14:00): no aplica colación
    if (!colacion.activo || endMin <= colEndMin) {
        for (let t = startMin; t + slotDurationMinutes <= endMin; t += slotDurationMinutes) {
            slots.push(formatMinutesToHHMM(t));
        }
        return slots;
    }

    // Bloques de mañana (terminan antes o justo al inicio de la colación)
    const morningLimit = Math.min(colStartMin, endMin);
    for (let t = startMin; t + slotDurationMinutes <= morningLimit; t += slotDurationMinutes) {
        slots.push(formatMinutesToHHMM(t));
    }

    // Bloques de tarde (comienzan al término de la colación)
    const afternoonStart = Math.max(colEndMin, startMin);
    for (let t = afternoonStart; t + slotDurationMinutes <= endMin; t += slotDurationMinutes) {
        slots.push(formatMinutesToHHMM(t));
    }

    return slots;
}

export function overlapsColacion(
    horaStr: string,
    colacion: ColacionConfig,
    slotDurationMinutes = 60
): boolean {
    if (!colacion.activo) return false;
    const slotStart = parseTimeToMinutes(horaStr);
    const slotEnd = slotStart + slotDurationMinutes;
    const colStart = parseTimeToMinutes(colacion.inicio);
    const colEnd = parseTimeToMinutes(colacion.fin);
    return slotStart < colEnd && slotEnd > colStart;
}
