import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import { toSantiagoISO } from './timezone';
import { getColacionConfig, generateTallerSlots, overlapsColacion, parseTimeToMinutes } from './horarios';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabase = createClient(supabaseUrl, supabaseServiceKey);

const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com', // Assuming gmail based on SMTP_USER ending in @gmail.com or Google Workspace
    port: 465,
    secure: true,
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD,
    },
});

// Feriados / días sin atención (taller ni domicilio), en formato YYYY-MM-DD (America/Santiago)
const FERIADOS_BLOQUEADOS: Record<string, string> = {
    '2026-12-25': 'Navidad',
    '2027-01-01': 'Año Nuevo',
    '2027-01-02': 'Cierre de Año Nuevo (retomamos el lunes 4 de enero)',
    '2027-01-03': 'Cierre de Año Nuevo (retomamos el lunes 4 de enero)',
};

// Fecha de inicio habilitada para visitas a domicilio (desde lunes 28 dic 2026)
const DOMICILIO_MIN_DATE = '2026-12-28';

export async function consultar_disponibilidad(fecha_inicial: string, modalidad: 'taller' | 'domicilio' = 'taller') {
    try {
        const slotsEncontrados = [];
        const maxDiasBusqueda = 7;
        let fechaActual = new Date(toSantiagoISO(fecha_inicial, '12:00:00'));

        const { data: configs } = await supabase.from('configuracion_horarios').select('*').eq('activo', true);
        if (!configs || configs.length === 0) return "El taller no tiene horarios configurados.";

        const colacion = await getColacionConfig(supabase);

        const startOfSearch = new Date(toSantiagoISO(fecha_inicial, '00:00:00'));
        const endOfSearch = new Date(startOfSearch);
        endOfSearch.setDate(endOfSearch.getDate() + maxDiasBusqueda);

        const { data: eventos, error } = await supabase
            .from('agendamientos')
            .select('fecha_hora')
            .gte('fecha_hora', startOfSearch.toISOString())
            .lte('fecha_hora', endOfSearch.toISOString())
            .neq('estado', 'cancelado');
            
        if (error) throw error;

        const { data: milestones } = await supabase
            .from('bridal_milestones')
            .select('scheduled_date')
            .gte('scheduled_date', startOfSearch.toISOString())
            .lte('scheduled_date', endOfSearch.toISOString())
            .neq('status', 'completed')
            .not('scheduled_date', 'is', null);

        const horasOcupadas = [
            ...(eventos ? eventos.map((e) => new Date(e.fecha_hora).toISOString()) : []),
            ...(milestones ? milestones.map((m) => new Date(m.scheduled_date).toISOString()) : [])
        ];

        let lineasDisponibilidad: string[] = [];

        // Horarios espaciados exclusivos para salidas a terreno / domicilio (Lunes a Viernes)
        const BLOQUES_DOMICILIO = ['11:00', '14:30', '17:00'];

        for (let i = 0; i < maxDiasBusqueda; i++) {
            const dayOfWeek = fechaActual.getDay();
            const configDia = configs.find(c => c.dia_semana === dayOfWeek);

            const fechaStr = fechaActual.toISOString().split('T')[0];
            const diaLegible = fechaActual.toLocaleDateString('es-CL', { weekday: 'long', timeZone: 'America/Santiago' });
            const feriado = FERIADOS_BLOQUEADOS[fechaStr];

            if (feriado) {
                lineasDisponibilidad.push(`- ${diaLegible} ${fechaStr}: Sin atención (feriado ${feriado}).`);
            } else if (modalidad === 'domicilio') {
                // Visitas a domicilio habilitadas a partir de DOMICILIO_MIN_DATE y solo Lunes a Viernes (1 a 5)
                if (fechaStr < DOMICILIO_MIN_DATE) {
                    lineasDisponibilidad.push(`- ${diaLegible} ${fechaStr}: Visitas a domicilio disponibles a partir del lunes 28 de diciembre.`);
                } else if (dayOfWeek === 0 || dayOfWeek === 6) {
                    lineasDisponibilidad.push(`- ${diaLegible} ${fechaStr}: Sin servicio a domicilio los fines de semana (solo Lunes a Viernes).`);
                } else if (configDia) {
                    const horasLibresDia: string[] = [];
                    for (const horaSlot of BLOQUES_DOMICILIO) {
                        if (overlapsColacion(horaSlot, colacion)) continue;
                        const bloqueISO = toSantiagoISO(fechaStr, `${horaSlot}:00`);
                        const bloqueDate = new Date(bloqueISO);

                        if (bloqueDate > new Date()) {
                            if (!horasOcupadas.includes(bloqueDate.toISOString())) {
                                horasLibresDia.push(horaSlot);
                                slotsEncontrados.push({ fecha: fechaStr, diaLegible, hora: horaSlot });
                            }
                        }
                    }

                    if (horasLibresDia.length > 0) {
                        lineasDisponibilidad.push(`- ${diaLegible} ${fechaStr}: Horas disponibles a domicilio -> ${horasLibresDia.join(', ')}`);
                    } else {
                        lineasDisponibilidad.push(`- ${diaLegible} ${fechaStr}: Sin disponibilidad a domicilio (Agenda llena).`);
                    }
                } else {
                    lineasDisponibilidad.push(`- ${diaLegible} ${fechaStr}: No disponible.`);
                }
            } else {
                // Modalidad Taller (horarios normales)
                if (configDia) {
                    const horasLibresDia: string[] = [];
                    const slotsDia = generateTallerSlots(configDia.hora_inicio, configDia.hora_fin, colacion);

                    for (const horaSlot of slotsDia) {
                        const bloqueISO = toSantiagoISO(fechaStr, `${horaSlot}:00`);
                        const bloqueDate = new Date(bloqueISO);

                        if (bloqueDate > new Date()) {
                            if (!horasOcupadas.includes(bloqueDate.toISOString())) {
                                horasLibresDia.push(horaSlot);
                                slotsEncontrados.push({ fecha: fechaStr, diaLegible, hora: horaSlot });
                            }
                        }
                    }

                    if (horasLibresDia.length > 0) {
                        lineasDisponibilidad.push(`- ${diaLegible} ${fechaStr}: Horas disponibles -> ${horasLibresDia.join(', ')}`);
                    } else {
                        lineasDisponibilidad.push(`- ${diaLegible} ${fechaStr}: Sin disponibilidad (Agenda llena).`);
                    }
                } else {
                    const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
                    lineasDisponibilidad.push(
                        isWeekday
                            ? `- ${diaLegible} ${fechaStr}: Agenda completa (sin cupos disponibles para este día).`
                            : `- ${diaLegible} ${fechaStr}: Sin atención presencial fin de semana.`
                    );
                }
            }
            
            fechaActual.setDate(fechaActual.getDate() + 1);
        }

        if (slotsEncontrados.length === 0) {
            return modalidad === 'domicilio'
                ? `No hay horas disponibles para visitas a domicilio en los próximos días a partir de ${fecha_inicial}.`
                : `No hay horas disponibles en la agenda para los próximos días a partir de ${fecha_inicial}.`;
        }

        if (modalidad === 'domicilio') {
            return `Disponibilidad real para Visitas a Domicilio (Lunes a Viernes en horarios espaciados - Costo promocional: $10.000):\n${lineasDisponibilidad.join('\n')}\n*Nota: La costurera asiste a domicilio para toma de medidas y prueba de prendas con alfileres.*`;
        }

        return `Disponibilidad real de la agenda en Atelier (Supabase):\n${lineasDisponibilidad.join('\n')}`;

    } catch (err: any) {
        console.error('Error consultar_disponibilidad:', err);
        return `Hubo un error al consultar la disponibilidad real de la agenda.`;
    }
}

import fs from 'fs';
import path from 'path';

export async function enviar_correo_confirmacion(
    nombre: string, 
    apellido: string, 
    celular: string, 
    correo: string, 
    fechaAjustada: string,
    detalleServicio?: string,
    modalidad: 'taller' | 'domicilio' = 'taller',
    direccion?: string,
    comuna?: string,
    skipClientWhatsApp: boolean = false
) {
    if (!correo) return;
    
    const isDomicilio = modalidad === 'domicilio';
    const dateObj = new Date(fechaAjustada);
    const horaLegible = dateObj.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' });
    const fechaLegible = dateObj.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Santiago' });

    const smtpUser = process.env.SMTP_USER || '';
    const fromAddress = smtpUser.includes('gmail.com') ? 'contacto@elenalacosturera.cl' : smtpUser;

    const attachments = [];
    let cardBgUrl = '';

    const filePath = path.join(process.cwd(), 'public', 'trabajos', 'model_desnuda_bw.png');
    if (fs.existsSync(filePath)) {
        attachments.push({
            filename: 'model_desnuda_bw.png',
            path: filePath,
            cid: 'luxuryPassBg'
        });
        cardBgUrl = 'cid:luxuryPassBg';
    } else {
        cardBgUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAGUlEQVR4nO3BMQEAAADCoPVPbQ0PoAAAAAAAAAAA8F8bGgABxZqVdgAAAABJRU5ErkJggg==';
    }

    const promises = [];

    // 1. Correo al cliente
    const cardSubtitleHtml = isDomicilio
        ? `Nos emociona visitarte. Tu cita de atención a domicilio para toma de medidas y prueba de prendas ha sido confirmada en nuestro sistema.`
        : `Nos emociona recibirte. Tu cita para Premium Custom Upcycling & Alta Costura ha sido confirmada en nuestro sistema.`;

    const cardLocationHtml = isDomicilio
        ? `<p style="font-size: 8.5px; color: #E5A988; font-style: italic; margin-top: 12px; line-height: 1.4; margin-bottom: 0;">
            *Visita a Domicilio: ${direccion || 'En tu domicilio'}${comuna ? ` (${comuna})` : ''}. Nuestra modista asistirá con alfileres y cinta métrica. (Costo promocional del servicio: $10.000).
          </p>`
        : `<p style="font-size: 8px; color: #8A857D; font-style: italic; margin-top: 12px; line-height: 1.4; margin-bottom: 0;">
            *Si asistes por Upcycling Fit & Repair, recuerda traer tus prendas. Te esperamos en Av. Tabancura 1091, Of. 319, Vitacura.
          </p>`;

    const cardFooterHtml = isDomicilio
        ? `<p style="font-size: 8.5px; color: #E5A988; letter-spacing: 2px; margin-top: 28px; font-weight: 600; font-family: 'Inter', sans-serif; text-transform: uppercase;">
            🏠 A Domicilio: ${direccion || 'Domicilio del Cliente'}${comuna ? ` · ${comuna}` : ''}
          </p>`
        : `<p style="font-size: 8px; color: #8A857D; letter-spacing: 2.5px; margin-top: 28px; font-weight: 400; font-family: 'Inter', sans-serif;">
            Av. Tabancura 1091, Of. 319 · Vitacura
          </p>`;

    promises.push(
        transporter.sendMail({
            from: `"ELENA La Costurera" <${fromAddress}>`,
            to: correo,
            subject: isDomicilio 
                ? 'Confirmación de Visita a Domicilio — ELENA La Costurera' 
                : 'Confirmación de Cita — ELENA La Costurera',
            attachments: attachments,
            html: `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Elena La Costurera — Luxury Pass</title>
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,300;0,400;0,700;1,300&family=Inter:wght@200;300;400;500;600&display=swap" rel="stylesheet">
</head>
<body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; background-color: #F0EDE8; margin: 0; padding: 24px; -webkit-font-smoothing: antialiased;">
  <!-- Card Container -->
  <div style="max-width: 360px; margin: 0 auto; background-color: #1A1A1A; background-image: linear-gradient(to bottom, rgba(26, 26, 26, 0.25) 0%, rgba(26, 26, 26, 0.85) 60%, #1A1A1A 100%), url('${cardBgUrl}'); background-size: cover; background-position: center; border-radius: 24px; box-shadow: 0 25px 50px rgba(0,0,0,0.2); border: 1px solid rgba(245, 242, 235, 0.15); overflow: hidden; color: #F5F5F0;">
    
    <!-- Tag Hole -->
    <div style="width: 12px; height: 12px; background-color: #F0EDE8; border-radius: 50%; margin: 28px auto 0 auto; opacity: 0.9;"></div>
    
    <!-- Header -->
    <div style="text-align: center; padding: 28px 20px 24px 20px;">
      <table align="center" border="0" cellpadding="0" cellspacing="0" style="margin: 0 auto; width: 130px; border-collapse: collapse;">
        <tr>
          <td>
            <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td align="left" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">L</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">N</td>
                <td align="right" style="font-family:'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding-top: 8px; line-height: 1; font-size: 1px;">&nbsp;</td>
        </tr>
        <tr>
          <td>
            <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">L</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0; width: 6px;">&nbsp;</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">C</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">O</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">S</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">T</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">U</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">R</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">R</td>
                <td align="right" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 7.5px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>
    
    <!-- Table-based Ticket Divider -->
    <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; margin: 0; border-collapse: collapse;">
      <tr>
        <td style="width: 8px; height: 16px; background-color: #F0EDE8; border-radius: 0 8px 8px 0;"></td>
        <td style="border-bottom: 1px dashed rgba(245, 242, 235, 0.12); vertical-align: middle; height: 8px; line-height: 1px; font-size: 1px;">&nbsp;</td>
        <td style="width: 8px; height: 16px; background-color: #F0EDE8; border-radius: 8px 0 0 8px;"></td>
      </tr>
    </table>
    
    <!-- Body -->
    <div style="padding: 36px 30px 40px 30px; text-align: center;">
      <p style="font-size: 8px; font-weight: 600; color: #C17F5F; letter-spacing: 5px; text-transform: uppercase; margin: 0 0 4px 0; font-family: 'Inter', sans-serif;">${isDomicilio ? 'Visita a Domicilio' : 'Confirmación Cita'}</p>
      
      <p style="font-family: 'Playfair Display', Georgia, serif; font-size: 24px; font-style: italic; font-weight: 400; color: #F5F5F0; margin: 0 0 36px 0; letter-spacing: 0.5px;">¡Hola ${nombre}!</p>
      
      <div style="margin-bottom: 30px;">
        <p style="color: #F5F5F0; font-size: 13px; line-height: 1.6; font-weight: 300; margin-bottom: 30px; opacity: 0.9;">
          ${cardSubtitleHtml}
        </p>
        
        <div style="border: 1px solid rgba(245, 242, 235, 0.15); border-radius: 4px; display: inline-block; padding: 16px 24px; background-color: rgba(255, 255, 255, 0.03); margin-bottom: 20px; text-align: center; width: 85%;">
          <p style="font-size: 8px; font-weight: 600; color: #C17F5F; letter-spacing: 2px; text-transform: uppercase; margin: 0 0 6px 0; font-family: 'Inter', sans-serif;">LUXURY PASS & RESERVA</p>
          <hr style="border: 0; border-top: 1px solid rgba(245, 242, 235, 0.1); margin: 8px 0 12px 0;">
          <span style="font-size: 8px; text-transform: uppercase; color: #8A857D; letter-spacing: 1px;">Fecha de Visita</span><br>
          <strong style="font-size: 14px; color: #FFFFFF; font-family: 'Playfair Display', Georgia, serif; display: inline-block; margin-top: 4px; margin-bottom: 12px;">${fechaLegible}</strong><br>
          <span style="font-size: 8px; text-transform: uppercase; color: #8A857D; letter-spacing: 1px;">Horario Exclusivo</span><br>
          <strong style="font-size: 12px; color: #C17F5F; font-family: 'Inter', sans-serif; display: inline-block; margin-top: 4px;">${horaLegible} hrs</strong>
          ${cardLocationHtml}
        </div>
      </div>
      
      <!-- Barcode -->
      <div style="margin: 36px 0 12px 0; text-align: center; opacity: 0.7;">
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 2px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 3px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 2px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 4px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1.5px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <span style="display: inline-block; width: 1px; height: 24px; background-color: #F5F5F0; margin: 0 1px;"></span>
        <div style="font-size: 7.5px; color: #8A857D; letter-spacing: 4px; margin-top: 6px; text-transform: uppercase; font-family: 'Inter', sans-serif;">ELENA*CITA*LA*COSTURERA</div>
      </div>
      
      ${cardFooterHtml}
    </div>
  </div>
</body>
</html>`
        }).then(info => {
            console.log('Correo cliente enviado exitosamente:', info.messageId);
        }).catch(err => {
            console.error('Error al enviar correo de confirmación de cita al cliente:', err);
        })
    );
    
    // 2. Notificación interna a Elena y equipo
    const mapsQuery = encodeURIComponent(`${direccion || ''}, ${comuna || ''}, Chile`);
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;
    const detalleLinea = detalleServicio ? `\nDetalle / Prenda: ${detalleServicio}` : '';

    const subjectInterno = isDomicilio
        ? `🏠 NUEVA CITA A DOMICILIO ($10.000): ${nombre} ${apellido}${comuna ? ` (${comuna})` : ''} - ${fechaLegible} ${horaLegible}`
        : `🏢 NUEVA CITA EN ATELIER: ${nombre} ${apellido}${detalleServicio ? ` (${detalleServicio})` : ''} - ${fechaLegible} ${horaLegible}`;

    const textInterno = isDomicilio
        ? `Se ha agendado una VISITA A DOMICILIO:\n\nModalidad: 🏠 A DOMICILIO (Costo promocional $10.000)\nCliente: ${nombre} ${apellido}\nCelular: ${celular}\nCorreo: ${correo}\nDirección: ${direccion || 'No especificada'}\nComuna: ${comuna || 'No especificada'}\nRuta Maps: ${mapsUrl}\nFecha: ${fechaLegible} a las ${horaLegible}${detalleLinea}`
        : `Se ha agendado una nueva cita:\n\nModalidad: 🏢 EN ATELIER (Av. Tabancura 1091, Of 319)\nCliente: ${nombre} ${apellido}\nCelular: ${celular}\nCorreo: ${correo}\nFecha: ${fechaLegible} a las ${horaLegible}${detalleLinea}`;

    promises.push(
        transporter.sendMail({
            from: `"Atelier Bot" <${process.env.SMTP_USER}>`,
            to: process.env.SMTP_USER,
            subject: subjectInterno,
            text: textInterno
        }).then(info => {
            console.log('Correo interno de alerta enviado exitosamente:', info.messageId);
        }).catch(err => {
            console.error('Error al enviar correo interno de alerta:', err);
        })
    );

    // 3. Notificaciones por WhatsApp
    const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const WHATSAPP_API_TOKEN = process.env.WHATSAPP_API_TOKEN;
    if (WHATSAPP_PHONE_NUMBER_ID && WHATSAPP_API_TOKEN) {
        const numerosEncargados = ['56984021940', '56937667709'];
        const detalleTextoWsp = detalleServicio ? `\n*Prenda / Detalle:* ${detalleServicio}` : '';
        const direccionCompleta = [direccion, comuna].filter(Boolean).join(', ') || 'Dirección por coordinar';
        
        const mensajeWsp = isDomicilio
            ? `🏠 *Nueva Cita a Domicilio*\n\n*Cliente:* ${nombre} ${apellido}\n*Modalidad:* A Domicilio ($10.000)\n*Dirección:* ${direccionCompleta}\n*Fecha:* ${fechaLegible}\n*Hora:* ${horaLegible}\n*Tel:* ${celular}\n*Maps:* ${mapsUrl}${detalleTextoWsp}`
            : `🔔 *Nueva Cita en Atelier*\n\n*Cliente:* ${nombre} ${apellido}\n*Modalidad:* En Atelier (Tabancura)\n*Fecha:* ${fechaLegible}\n*Hora:* ${horaLegible}\n*Tel:* ${celular}${detalleTextoWsp}`;
        
        const nombreConDetalle = isDomicilio
            ? `🏠 ${nombre} ${apellido} (Domicilio)`
            : (detalleServicio ? `${nombre} ${apellido} (${detalleServicio})` : `${nombre} ${apellido}`);
        
        for (const numeroEncargado of numerosEncargados) {
            import('@/lib/notifications')
                .then(({ registrarNotificacionEnLiveChat }) => {
                    registrarNotificacionEnLiveChat(numeroEncargado, isDomicilio ? 'Nueva Cita a Domicilio' : 'Nueva Cita Agendada', mensajeWsp);
                })
                .catch(err => console.error('Error registrando alerta de cita en LiveChat:', err));

            // Intentar con plantilla dedicada para domicilio (alerta_cita_domicilio) o estándar
            const templateEncargadoName = isDomicilio ? 'alerta_cita_domicilio' : 'alerta_nueva_cita';
            const paramsEncargado = isDomicilio ? [
                { type: 'text', text: `${nombre} ${apellido}` },
                { type: 'text', text: fechaLegible },
                { type: 'text', text: horaLegible },
                { type: 'text', text: direccionCompleta },
                { type: 'text', text: celular }
            ] : [
                { type: 'text', text: nombreConDetalle },
                { type: 'text', text: fechaLegible },
                { type: 'text', text: horaLegible },
                { type: 'text', text: celular }
            ];

            promises.push(
                fetch(`https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${WHATSAPP_API_TOKEN}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        messaging_product: 'whatsapp',
                        to: numeroEncargado,
                        type: 'template',
                        template: {
                            name: templateEncargadoName,
                            language: { code: 'es_CL' },
                            components: [{
                                type: 'body',
                                parameters: paramsEncargado
                            }]
                        }
                    })
                }).then(async (resp) => {
                    const data = await resp.json();
                    if (data.error && isDomicilio) {
                        // Fallback automático si alerta_cita_domicilio aún está en revisión en Meta
                        console.warn(`[WSP Fallback Encargado] Reintentando con alerta_nueva_cita:`, data.error.message);
                        await fetch(`https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
                            method: 'POST',
                            headers: { 'Authorization': `Bearer ${WHATSAPP_API_TOKEN}`, 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                messaging_product: 'whatsapp',
                                to: numeroEncargado,
                                type: 'template',
                                template: {
                                    name: 'alerta_nueva_cita',
                                    language: { code: 'es_CL' },
                                    components: [{
                                        type: 'body',
                                        parameters: [
                                            { type: 'text', text: `🏠 ${nombre} ${apellido} (${direccionCompleta})` },
                                            { type: 'text', text: fechaLegible },
                                            { type: 'text', text: horaLegible },
                                            { type: 'text', text: celular }
                                        ]
                                    }]
                                }
                            })
                        });
                    } else {
                        console.log(`WhatsApp Encargado (${numeroEncargado}):`, data);
                    }
                }).catch(err => {
                    console.error(`Error al enviar WhatsApp de alerta a encargado (${numeroEncargado}):`, err);
                })
            );
        }
        
        // Notificación por WhatsApp al CLIENTE (omitir si viene desde el Bot WhatsApp, porque el propio Bot ya confirma en el chat evitando doble mensaje)
        if (celular && !skipClientWhatsApp) {
            const cleanPhone = celular.replace(/\D/g, '');
            const finalPhone = cleanPhone.startsWith('56') ? cleanPhone : `56${cleanPhone}`;

            const templateClienteName = isDomicilio ? 'confirmacion_cita_domicilio' : 'cita_confirmada_cliente';
            const paramsCliente = isDomicilio ? [
                { type: 'text', text: `${nombre} ${apellido}` },
                { type: 'text', text: fechaLegible },
                { type: 'text', text: horaLegible },
                { type: 'text', text: direccionCompleta },
                { type: 'text', text: '$10.000' }
            ] : [
                { type: 'text', text: `${nombre} ${apellido}` },
                { type: 'text', text: fechaLegible },
                { type: 'text', text: horaLegible }
            ];

            promises.push(
                fetch(`https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${WHATSAPP_API_TOKEN}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        messaging_product: 'whatsapp',
                        to: finalPhone,
                        type: 'template',
                        template: {
                            name: templateClienteName,
                            language: { code: 'es_CL' },
                            components: [{
                                type: 'body',
                                parameters: paramsCliente
                            }]
                        }
                    })
                }).then(async (resp) => {
                    const dataClient = await resp.json();
                    
                    // Si confirmacion_cita_domicilio da error por estar pendiente de aprobación en Meta
                    if (dataClient.error && isDomicilio) {
                        console.warn(`[WSP Fallback Cliente] La plantilla confirmacion_cita_domicilio aún no está activa en Meta:`, dataClient.error.message);
                        // Enviar como mensaje de texto directo (si está dentro de la ventana de 24h)
                        await fetch(`https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
                            method: 'POST',
                            headers: { 'Authorization': `Bearer ${WHATSAPP_API_TOKEN}`, 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                messaging_product: 'whatsapp',
                                to: finalPhone,
                                type: 'text',
                                text: {
                                    body: `📅 *Confirmación de Visita a Domicilio*\n\n¡Hola ${nombre}! Tu visita a domicilio ha sido confirmada con éxito para el *${fechaLegible}* a las *${horaLegible} hrs*.\n\n📍 *Lugar de visita:* ${direccionCompleta}\n✨ Nuestra modista asistirá para la toma de medidas y prueba de tus prendas.\n🏷️ *Costo del servicio:* $10.000 promocional.\n\n¡Cualquier duda o indicación de llegada, avísanos por este chat!`
                                }
                            })
                        }).catch(() => {});
                    } else {
                        console.log(`WhatsApp Cliente (${finalPhone}):`, dataClient);
                    }
                    
                    // Registrar el mensaje en LiveChat
                    try {
                        const fullName = `${nombre} ${apellido}`.trim();
                        const msgContent = isDomicilio
                            ? `📅 *Confirmación de Visita a Domicilio*\n\n¡Hola ${fullName}! Tu visita a domicilio ha sido agendada con éxito para el *${fechaLegible}* a las *${horaLegible} hrs*.\n\n📍 *Lugar de visita:* ${direccionCompleta}\n✨ Nuestra modista asistirá para la toma de medidas y prueba de tus prendas.\n🏷️ *Costo del servicio:* $10.000 promocional.\n\n¡Cualquier duda o indicación de llegada, avísanos por este chat!`
                            : `📅 *Confirmación de Cita*\n\n¡Hola ${fullName}! Tu cita ha sido agendada con éxito para el *${fechaLegible}* a las *${horaLegible} hrs*. ¡Te esperamos en Elena Atelier (Av. Tabancura 1091, Of. 319, Vitacura)!`;
                        await registrarMensajeSalienteLiveChat(finalPhone, fullName, msgContent);
                    } catch (chatErr) {
                        console.error('Error registrando mensaje de confirmación en LiveChat:', chatErr);
                    }
                }).catch(err => {
                    console.error(`Error al enviar WhatsApp de confirmación al cliente (${finalPhone}):`, err);
                })
            );
        }
    }

    try {
        await Promise.allSettled(promises);
    } catch (mailError) {
        console.error('Error enviando notificaciones en paralelo:', mailError);
    }
}

export async function registrarMensajeSalienteLiveChat(
    finalPhone: string, 
    nombreCliente: string, 
    textoMensaje: string, 
    timestamp?: string
) {
    try {
        const { createClient: createAdminClient } = await import('@supabase/supabase-js');
        const adminClient = createAdminClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.SUPABASE_SERVICE_ROLE_KEY!
        );

        const cleanDigits = (n: string) => n ? n.replace(/\D/g, '') : '';
        const phoneDigits = cleanDigits(finalPhone);
        if (!phoneDigits) return;

        const formattedPhone = phoneDigits.startsWith('56') ? phoneDigits : `56${phoneDigits}`;

        // 1. Buscar si ya existe la sesión de chat por el número
        const { data: existingChats } = await adminClient
            .from('crm_whatsapp_chats')
            .select('id, phone_number, customer_id')
            .order('last_interaction', { ascending: false });

        let chat = existingChats?.find(c => {
            const cd = cleanDigits(c.phone_number);
            return cd && cd.slice(-9) === phoneDigits.slice(-9);
        });

        let chatId = chat?.id;
        const msgTime = timestamp || new Date().toISOString();

        if (!chatId) {
            // Buscar customer_id en la tabla customers
            const { data: customers } = await adminClient
                .from('customers')
                .select('id, phone')
                .not('phone', 'is', null);

            let matchedCustomerId = null;
            if (customers) {
                const match = customers.find(c => {
                    const custDigits = cleanDigits(c.phone);
                    return custDigits && (custDigits.slice(-9) === phoneDigits.slice(-9));
                });
                if (match) matchedCustomerId = match.id;
            }

            // Si no existe el cliente en customers y tenemos su nombre, crearlo
            if (!matchedCustomerId && nombreCliente) {
                const { data: newCust } = await adminClient
                    .from('customers')
                    .insert([{
                        full_name: nombreCliente,
                        phone: formattedPhone
                    }])
                    .select('id')
                    .single();
                if (newCust) matchedCustomerId = newCust.id;
            }

            // Crear nuevo chat
            const { data: newChat, error: newChatErr } = await adminClient
                .from('crm_whatsapp_chats')
                .insert([{
                    phone_number: formattedPhone,
                    session_status: 'bot',
                    customer_id: matchedCustomerId,
                    last_interaction: msgTime
                }])
                .select('id')
                .single();

            if (newChatErr) {
                console.error('Error al crear chat en LiveChat:', newChatErr);
                return;
            }
            chatId = newChat.id;
        } else {
            // Si el chat existía pero no estaba enrolado a un customer, intentar vincularlo
            if (!chat?.customer_id && nombreCliente) {
                const { data: customers } = await adminClient
                    .from('customers')
                    .select('id, phone')
                    .not('phone', 'is', null);
                let matchedCustomerId = customers?.find(c => {
                    const custDigits = cleanDigits(c.phone);
                    return custDigits && (custDigits.slice(-9) === phoneDigits.slice(-9));
                })?.id;

                if (!matchedCustomerId) {
                    const { data: newCust } = await adminClient
                        .from('customers')
                        .insert([{ full_name: nombreCliente, phone: formattedPhone }])
                        .select('id')
                        .single();
                    if (newCust) matchedCustomerId = newCust.id;
                }

                if (matchedCustomerId) {
                    await adminClient
                        .from('crm_whatsapp_chats')
                        .update({ customer_id: matchedCustomerId, last_interaction: msgTime })
                        .eq('id', chatId);
                } else {
                    await adminClient
                        .from('crm_whatsapp_chats')
                        .update({ last_interaction: msgTime })
                        .eq('id', chatId);
                }
            } else {
                await adminClient
                    .from('crm_whatsapp_chats')
                    .update({ last_interaction: msgTime })
                    .eq('id', chatId);
            }
        }

        // 2. Insertar el mensaje en crm_whatsapp_messages si no existe uno idéntico en esa hora
        await adminClient
            .from('crm_whatsapp_messages')
            .insert([{
                chat_id: chatId,
                sender_type: 'bot',
                message_type: 'text',
                content: textoMensaje,
                created_at: msgTime
            }]);

        console.log(`[LiveChat] Notificación registrada para ${formattedPhone}`);
    } catch (err) {
        console.error('Error en registrarMensajeSalienteLiveChat:', err);
    }
}

export async function agendar_visita(
    nombre: string, 
    apellido: string, 
    celular: string, 
    correo: string, 
    fecha_hora: string, 
    origen: string = 'whatsapp',
    utms?: { utm_source?: string; utm_medium?: string; utm_campaign?: string; utm_term?: string },
    detalleServicio?: string,
    modalidad: 'taller' | 'domicilio' = 'taller',
    direccion?: string,
    comuna?: string
) {
    try {
        // Defensa en profundidad: desde WhatsApp JAMÁS permitir registrar citas sin nombre, apellido ni correo real
        const cleanNombreArg = String(nombre || '').trim();
        const cleanApellidoArg = String(apellido || '').trim();
        const cleanCorreoArg = String(correo || '').trim().toLowerCase();
        if (origen === 'whatsapp') {
            const faltanDatos: string[] = [];
            if (cleanNombreArg.length < 2) faltanDatos.push('nombre');
            if (cleanApellidoArg.length < 2) faltanDatos.push('apellido');
            if (!cleanCorreoArg || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanCorreoArg) || cleanCorreoArg.endsWith('@cliente.elenalacosturera.cl')) {
                faltanDatos.push('correo electrónico');
            }
            if (modalidad === 'domicilio') {
                if (!String(direccion || '').trim()) faltanDatos.push('dirección');
                if (!String(comuna || '').trim()) faltanDatos.push('comuna');
            }
            if (faltanDatos.length > 0) {
                return `No se pudo registrar la cita porque faltan datos obligatorios: ${faltanDatos.join(', ')}.`;
            }
        }

        // Extraer fecha (YYYY-MM-DD) y hora (HH:mm) expresadas en hora local de Santiago
        const parts = fecha_hora.split('T');
        const fechaStr = parts[0];
        let horaStr = parts[1] ? parts[1].substring(0, 5) : '12:00';
        if (horaStr.length === 5) horaStr = `${horaStr}:00`;

        const fechaAjustada = toSantiagoISO(fechaStr, horaStr);
        const dateObj = new Date(fechaAjustada);

        // Obtener el día de la semana en hora local de Santiago
        const dayOfWeekStr = dateObj.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Santiago' });
        const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
        const dayOfWeek = dayMap[dayOfWeekStr] ?? dateObj.getDay();

        const colacion = await getColacionConfig(supabase);
        const horaHHMM = horaStr.substring(0, 5);

        // 0. Bloqueo de feriados y días sin atención (taller y domicilio)
        const feriado = FERIADOS_BLOQUEADOS[fechaStr];
        if (feriado) {
            return `El ${fechaStr} no atendemos (${feriado}). Atendemos del lunes 28 al jueves 31 de diciembre y en enero retomamos el lunes 4 de enero. Por favor escoge otro día hábil disponible.`;
        }

        // 1. Validar horario según modalidad
        if (modalidad === 'domicilio') {
            if (fechaStr < DOMICILIO_MIN_DATE) {
                return "Las visitas a domicilio comienzan a partir del lunes 28 de diciembre (de lunes a viernes a las 11:00, 14:30 o 17:00 hrs). Por favor escoge un día desde el lunes 28 en adelante.";
            }

            // Regla estricta: Visitas a domicilio solo de Lunes a Viernes
            if (dayOfWeek === 0 || dayOfWeek === 6) {
                return "Las visitas a domicilio se realizan exclusivamente de Lunes a Viernes en horarios espaciados (11:00, 14:30 o 17:00). Por favor escoge un día de lunes a viernes.";
            }

            const requestedHourNum = parseInt(horaStr.split(':')[0], 10);
            if (requestedHourNum < 10 || requestedHourNum > 18) {
                return "El horario para visitas a domicilio es de Lunes a Viernes en horarios espaciados: 11:00, 14:30 o 17:00 hrs. Por favor selecciona uno de estos bloques.";
            }

            if (overlapsColacion(horaHHMM, colacion)) {
                return "Ese horario no se encuentra disponible. Para visitas a domicilio disponemos de las 11:00, 14:30 o 17:00 hrs.";
            }
        } else {
            // Modalidad en Taller
            const { data: config, error: configError } = await supabase
                .from('configuracion_horarios')
                .select('*')
                .eq('dia_semana', dayOfWeek)
                .single();

            if (configError || !config || !config.activo) {
                const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
                const dayLabel = dateObj.toLocaleDateString('es-CL', { weekday: 'long', timeZone: 'America/Santiago' });
                return isWeekday
                    ? `Nuestra agenda para el ${dayLabel} ya está completamente llena de citas (sin cupos disponibles). Por favor, revisemos otro día disponible.`
                    : `No tenemos atención presencial los días ${dayLabel}.`;
            }

            const requestedMin = parseTimeToMinutes(horaHHMM);
            const startMin = parseTimeToMinutes(config.hora_inicio);
            const endMin = parseTimeToMinutes(config.hora_fin);

            if (requestedMin < startMin || requestedMin >= endMin) {
                return `El horario de atención para los ${dateObj.toLocaleDateString('es-CL', { weekday: 'long', timeZone: 'America/Santiago' })} es de ${config.hora_inicio.substring(0, 5)} a ${config.hora_fin.substring(0, 5)}.`;
            }
            
            const colEndMin = parseTimeToMinutes(colacion.fin);
            if (endMin > colEndMin && overlapsColacion(horaHHMM, colacion)) {
                return "Ese horario no se encuentra disponible en nuestra agenda. Por favor escoge otra hora disponible.";
            }
        }

        // Verificar de nuevo que no esté ocupada
        const { data: existente } = await supabase
            .from('agendamientos')
            .select('id')
            .eq('fecha_hora', fechaAjustada)
            .neq('estado', 'cancelado');

        const { data: hitoExistente } = await supabase
            .from('bridal_milestones')
            .select('id')
            .eq('scheduled_date', fechaAjustada)
            .neq('status', 'completed');

        if ((existente && existente.length > 0) || (hitoExistente && hitoExistente.length > 0)) {
            return `Lo siento, el bloque de las ${dateObj.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })} acaba de ser ocupado. Por favor, elige otra hora.`;
        }

        // REGISTRO DE CLIENTE: Asegurarnos de que el cliente quede guardado oficialmente en el sistema sin duplicados
        const cleanPhone = celular ? celular.replace(/\D/g, '') : '';
        const formattedPhone = cleanPhone.startsWith('56') ? cleanPhone : (cleanPhone ? `56${cleanPhone}` : null);
        const phoneSuffix = cleanPhone.slice(-9);
        const fullName = `${cleanNombreArg} ${cleanApellidoArg}`.trim();
        const validEmail = cleanCorreoArg && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanCorreoArg) && !cleanCorreoArg.endsWith('@cliente.elenalacosturera.cl')
            ? cleanCorreoArg
            : null;
        let resolvedCustomerId: string | null = null;
        
        if (formattedPhone || validEmail) {
            let existingCustomer: { id: string; email?: string | null; phone?: string | null } | null = null;

            if (validEmail) {
                const { data: byEmail } = await supabase
                    .from('customers')
                    .select('id, email, phone')
                    .ilike('email', validEmail)
                    .maybeSingle();
                existingCustomer = byEmail || null;
            }
            if (!existingCustomer && phoneSuffix.length >= 8) {
                const { data: byPhone } = await supabase
                    .from('customers')
                    .select('id, email, phone')
                    .ilike('phone', `%${phoneSuffix}`)
                    .order('created_at', { ascending: false })
                    .limit(1);
                existingCustomer = byPhone?.[0] || null;
            }

            if (!existingCustomer) {
                const emailToInsert = validEmail || (formattedPhone ? `wa.${formattedPhone}@cliente.elenalacosturera.cl` : `cita.${Date.now()}@cliente.elenalacosturera.cl`);
                const { data: createdCust, error: insCustErr } = await supabase.from('customers').insert([{
                    full_name: fullName,
                    email: emailToInsert,
                    phone: formattedPhone || null,
                    utm_source: utms?.utm_source || null,
                    utm_medium: utms?.utm_medium || null,
                    utm_campaign: utms?.utm_campaign || null,
                    utm_term: utms?.utm_term || null
                }]).select('id').single();
                if (!insCustErr && createdCust?.id) {
                    resolvedCustomerId = createdCust.id;
                }
            } else {
                resolvedCustomerId = existingCustomer.id;
                const updateData: any = {};
                if (fullName.length >= 2) updateData.full_name = fullName;
                if (validEmail) updateData.email = validEmail;
                if (formattedPhone) updateData.phone = formattedPhone;
                if (utms?.utm_source) updateData.utm_source = utms.utm_source;
                if (utms?.utm_medium) updateData.utm_medium = utms.utm_medium;
                if (utms?.utm_campaign) updateData.utm_campaign = utms.utm_campaign;
                if (utms?.utm_term) updateData.utm_term = utms.utm_term;
                
                if (Object.keys(updateData).length > 0) {
                    const { error: updErr } = await supabase.from('customers').update(updateData).eq('id', existingCustomer.id);
                    if (updErr && updErr.code === '23505' && updateData.email) {
                        delete updateData.email;
                        if (Object.keys(updateData).length > 0) {
                            await supabase.from('customers').update(updateData).eq('id', existingCustomer.id);
                        }
                    }
                }
            }
        }

        // Estructurar notas con etiqueta de modalidad para la agenda y el equipo
        let prefijoNotas = '';
        if (modalidad === 'domicilio') {
            const locDesc = [direccion, comuna].filter(Boolean).join(', ') || 'Dirección por coordinar';
            prefijoNotas = `[🏠 A DOMICILIO: ${locDesc}]`;
        } else {
            prefijoNotas = `[🏢 EN ATELIER]`;
        }
        const notasFinales = detalleServicio ? `${prefijoNotas} ${detalleServicio}` : prefijoNotas;

        // Insertar en Supabase la Cita/Agendamiento
        const { data, error } = await supabase
            .from('agendamientos')
            .insert([{
                nombre: cleanNombreArg,
                apellido: cleanApellidoArg,
                celular: formattedPhone || celular,
                correo: validEmail || cleanCorreoArg,
                fecha_hora: fechaAjustada,
                origen: origen,
                tipo_evento: 'cita_cliente',
                estado: 'confirmado',
                notas: notasFinales,
                customer_id: resolvedCustomerId,
                utm_source: utms?.utm_source || null,
                utm_medium: utms?.utm_medium || null,
                utm_campaign: utms?.utm_campaign || null,
                utm_term: utms?.utm_term || null
            }])
            .select();

        if (error) throw error;

        // Enviar Correo Electrónico y Notificaciones (si viene desde WhatsApp Bot, evitamos doble mensaje al cliente)
        await enviar_correo_confirmacion(
            nombre, 
            apellido, 
            celular, 
            correo, 
            fechaAjustada, 
            detalleServicio, 
            modalidad, 
            direccion, 
            comuna,
            origen === 'whatsapp'
        );

        const horaLegible = dateObj.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' });
        const fechaLegible = dateObj.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Santiago' });
        
        if (modalidad === 'domicilio') {
            return `¡Reserva a domicilio confirmada con éxito! Nuestra modista te visitará el ${fechaLegible} a las ${horaLegible} en ${direccion || 'tu domicilio'}${comuna ? `, ${comuna}` : ''}. Te hemos enviado un correo de respaldo a ${correo}. (Costo promocional del servicio: $10.000).`;
        }

        return `¡Reserva confirmada con éxito! Quedaste agendad@ para el ${fechaLegible} a las ${horaLegible} en nuestro Atelier en Av. Tabancura 1091, Of. 319, Vitacura. Te hemos enviado un correo de respaldo a ${correo}.`;

    } catch (err: any) {
        console.error('Error agendar_visita:', err);
        return `Hubo un error interno al intentar guardar tu cita. Por favor, inténtalo más tarde.`;
    }
}
