import nodemailer from 'nodemailer';
import fs from 'fs';
import path from 'path';

// Setup Nodemailer transporter using Google Workspace SMTP settings from .env.local
const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASSWORD,
  },
});

const smtpUser = process.env.SMTP_USER || '';
const fromAddress = smtpUser.includes('gmail.com') ? 'contacto@elenalacosturera.cl' : smtpUser;

/**
 * Helper to load an HTML template and replace variables
 */
const loadTemplate = (templateName: string, variables: Record<string, string> = {}) => {
  try {
    const templatePath = path.join(process.cwd(), 'src', 'lib', 'templates', 'emails', templateName);
    let html = fs.readFileSync(templatePath, 'utf-8');
    
    // Replace all placeholders like {{NAME}}
    Object.entries(variables).forEach(([key, value]) => {
      const regex = new RegExp(`{{${key}}}`, 'g');
      html = html.replace(regex, value);
    });
    
    return html;
  } catch (error) {
    console.error(`Error loading email template ${templateName}:`, error);
    return '';
  }
};

/**
 * Sends the welcome manifesto email to a new subscriber or client.
 */
export const sendWelcomeEmail = async (to: string, name: string) => {
  const html = loadTemplate('welcome.html', { NAME: name });
  
  if (!html) throw new Error('Template not found');

  try {
    const info = await transporter.sendMail({
      from: `"Elena La Costurera" <${fromAddress}>`,
      to,
      subject: 'Bienvenida a Elena La Costurera',
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending welcome email:', error);
    return { success: false, error };
  }
};

/**
 * Sends an appointment confirmation email.
 */
export const sendAppointmentConfirmation = async (to: string, name: string, date: string, time: string, service: string) => {
  const html = loadTemplate('appointment_scheduled.html', {
    NAME: name,
    DATE: date,
    TIME: time,
    SERVICE: service
  });
  
  if (!html) throw new Error('Template not found');

  try {
    const info = await transporter.sendMail({
      from: `"Citas - Elena La Costurera" <${fromAddress}>`,
      to,
      subject: `Tu cita para ${service} está confirmada`,
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending appointment email:', error);
    return { success: false, error };
  }
};

/**
 * Sends a budget reminder / follow up email.
 */
export const sendBudgetReminder = async (to: string, name: string, link: string) => {
  const html = loadTemplate('budget_reminder.html', {
    NAME: name,
    LINK: link
  });
  
  if (!html) throw new Error('Template not found');

  try {
    const info = await transporter.sendMail({
      from: `"Elena La Costurera" <${fromAddress}>`,
      to,
      subject: 'Tu diseño a medida te está esperando',
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending budget reminder email:', error);
    return { success: false, error };
  }
};

/**
 * Sends a payment confirmation email.
 */
export const sendPaymentReceivedEmail = async (to: string, name: string, amount: string, method: string, service: string) => {
  const html = loadTemplate('payment_received.html', {
    NAME: name,
    AMOUNT: amount,
    METHOD: method,
    SERVICE: service
  });
  
  if (!html) throw new Error('Template not found');

  try {
    const info = await transporter.sendMail({
      from: `"Pagos - Elena La Costurera" <${fromAddress}>`,
      to,
      subject: 'Confirmación de Pago - Elena Atelier',
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending payment confirmation email:', error);
    return { success: false, error };
  }
};

/**
 * Sends an order ready notification email.
 */
export const sendOrderReadyEmail = async (to: string, name: string, item: string, hours: string) => {
  const html = loadTemplate('order_ready.html', {
    NAME: name,
    ITEM: item,
    HOURS: hours
  });
  
  if (!html) throw new Error('Template not found');

  try {
    const info = await transporter.sendMail({
      from: `"Taller - Elena La Costurera" <${fromAddress}>`,
      to,
      subject: 'Tu prenda está lista para retiro ✨ - Elena Atelier',
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending order ready email:', error);
    return { success: false, error };
  }
};

/**
 * Sends a general contact notification email.
 */
export const sendGeneralContactEmail = async (
  to: string,
  name: string,
  subject: string,
  message: string,
  headers?: Record<string, string>
) => {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://elenalacosturera.cl';
  const attachments: any[] = [];
  let cardBgUrl = '';
  
  const fs = require('fs');
  const path = require('path');
  const filePath = path.join(process.cwd(), 'public', 'trabajos', 'model_desnuda_bw.png');
  if (fs.existsSync(filePath)) {
    attachments.push({
      filename: 'model_desnuda_bw.png',
      path: filePath,
      cid: 'luxuryPassBg'
    });
    cardBgUrl = 'cid:luxuryPassBg';
  } else {
    cardBgUrl = `${siteUrl}/trabajos/model_desnuda_bw.png`;
  }

  const html = loadTemplate('general_contact.html', {
    NAME: name,
    SUBJECT: subject,
    MESSAGE: message,
    BACKGROUND_URL: cardBgUrl
  });
  
  if (!html) throw new Error('Template not found');

  try {
    const info = await transporter.sendMail({
      from: `"Elena La Costurera" <${fromAddress}>`,
      to,
      subject: subject || 'Mensaje de Elena Atelier',
      html,
      attachments,
      headers
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending general contact email:', error);
    return { success: false, error };
  }
};

/**
 * Sends a raw email containing full custom HTML (e.g. from template compilation).
 */
export const sendRawCustomEmail = async (
  to: string,
  subject: string,
  htmlContent: string,
  headers?: Record<string, string>
) => {
  try {
    const info = await transporter.sendMail({
      from: `"Elena La Costurera" <${fromAddress}>`,
      to,
      subject: subject || 'Notificación - Elena Atelier',
      html: htmlContent,
      headers
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending raw custom email:', error);
    return { success: false, error };
  }
};

/**
 * Sends a raw email to multiple recipients in bulk/batches.
 */
export const sendBulkEmail = async (
  recipients: string[],
  subject: string,
  htmlContent: string
) => {
  const results = await Promise.all(
    recipients.map(async (to) => {
      try {
        const info = await transporter.sendMail({
          from: `"Elena La Costurera" <${fromAddress}>`,
          to,
          subject,
          html: htmlContent,
        });
        return { to, success: true, messageId: info.messageId };
      } catch (error) {
        console.error(`Error sending bulk email to ${to}:`, error);
        return { to, success: false, error };
      }
    })
  );
  return results;
};

/**
 * Sends a custom Luxury Pass invitation email.
 */
export const sendLuxuryPassEmail = async (
  to: string,
  name: string,
  subject: string,
  title: string,
  subtitle: string,
  field1Label: string,
  field1Value: string,
  field2Label: string,
  field2Value: string,
  details: string,
  barcodeText: string
) => {
  const html = loadTemplate('luxury_pass.html', {
    NAME: name,
    SUBJECT: subject,
    TITLE: title,
    SUBTITLE: subtitle,
    FIELD1_LABEL: field1Label,
    FIELD1_VALUE: field1Value,
    FIELD2_LABEL: field2Label,
    FIELD2_VALUE: field2Value,
    DETAILS: details,
    BARCODE_TEXT: barcodeText
  });
  
  if (!html) throw new Error('Template not found');

  try {
    const info = await transporter.sendMail({
      from: `"Luxury Pass - Elena La Costurera" <${fromAddress}>`,
      to,
      subject: subject || 'Tu Luxury Pass Exclusivo - Elena Atelier',
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending luxury pass email:', error);
    return { success: false, error };
  }
};

/**
 * Sends a client review / opinion request email.
 */
export const sendReviewEmail = async (to: string, name: string) => {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://elenalacosturera.cl';
  const attachments: any[] = [];
  let cardBgUrl = '';
  
  const fs = require('fs');
  const path = require('path');
  const filePath = path.join(process.cwd(), 'public', 'elena-torso.webp');
  if (fs.existsSync(filePath)) {
    attachments.push({
      filename: 'elena-torso.webp',
      path: filePath,
      cid: 'reviewBg'
    });
    cardBgUrl = 'cid:reviewBg';
  } else {
    cardBgUrl = `${siteUrl}/elena-torso.webp`;
  }

  const html = loadTemplate('review.html', {
    NAME: name,
    SITE_URL: siteUrl,
    BACKGROUND_URL: cardBgUrl
  });
  
  if (!html) throw new Error('Template not found');

  try {
    const info = await transporter.sendMail({
      from: `"Elena La Costurera" <${fromAddress}>`,
      to,
      subject: '¡Tu opinión es importante! - Elena Atelier',
      html,
      attachments
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending review email:', error);
    return { success: false, error };
  }
};

/**
 * Sends the Luxury Welcome Email + Digital Pass upon course enrollment payment.
 */
export const sendCourseWelcomeEmail = async (params: {
  to: string;
  name: string;
  courseName: string;
  amount: number;
  buyOrder: string;
  authCode?: string;
}) => {
  const { to, name, courseName, amount, buyOrder, authCode } = params;
  if (!to) return { success: false, error: 'Missing recipient email' };

  const firstName = (name || 'Alumna').trim().split(' ')[0];
  const formattedAmount = new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(amount || 0);
  const isAsesoria = courseName.toLowerCase().includes('asesor');
  const waText = encodeURIComponent(
    `¡Hola Elena! Soy ${name}. Acabo de inscribirme en "${courseName}" (Orden ${buyOrder}) y me gustaría coordinar mi horario.`
  );

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Bienvenida a Elena La Costurera</title>
</head>
<body style="margin:0;padding:0;background-color:#0e0e0f;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#f5f2eb;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0e0e0f;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#161618;border:1px solid rgba(197,168,128,0.35);border-radius:4px;overflow:hidden;">
          <tr>
            <td align="center" style="padding:36px 32px 24px;border-bottom:1px solid rgba(255,255,255,0.08);background:linear-gradient(180deg,#1d1917 0%,#161618 100%);">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:700;letter-spacing:10px;color:#ffffff;line-height:1;">ELENA</div>
              <div style="font-size:9px;font-weight:700;letter-spacing:4px;text-transform:uppercase;color:#c5a880;margin-top:6px;">LA COSTURERA · VITACURA</div>
            </td>
          </tr>
          <tr>
            <td style="padding:36px 32px 12px;text-align:center;">
              <p style="margin:0 0 10px;font-size:10px;letter-spacing:4px;text-transform:uppercase;color:#c5a880;font-weight:700;">Matrícula Confirmada</p>
              <h1 style="margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:400;color:#ffffff;line-height:1.25;">
                Bienvenida a nuestro Atelier, <span style="font-style:italic;color:#f5e1a4;">${firstName}</span>
              </h1>
              <p style="margin:0;font-size:14px;line-height:1.7;color:rgba(245,242,235,0.75);">
                Es un privilegio recibirte en nuestro espacio de alta costura. Tu cupo ya está reservado y nuestro equipo coordinará contigo el horario que mejor se adapte a tu rutina.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#101012;border:1px solid rgba(197,168,128,0.45);border-radius:4px;">
                <tr>
                  <td style="padding:24px;">
                    <div style="font-size:9px;letter-spacing:3px;text-transform:uppercase;color:#c5a880;font-weight:700;margin-bottom:6px;">Digital Luxury Pass</div>
                    <div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;color:#ffffff;margin-bottom:18px;">${courseName}</div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;border-top:1px solid rgba(255,255,255,0.08);padding-top:14px;">
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Alumna</td>
                        <td align="right" style="padding:6px 0;color:#ffffff;font-weight:600;">${name}</td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Inversión pagada</td>
                        <td align="right" style="padding:6px 0;color:#f5e1a4;font-weight:700;">${formattedAmount}</td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Orden Webpay</td>
                        <td align="right" style="padding:6px 0;color:rgba(255,255,255,0.85);font-family:monospace;font-size:12px;">${buyOrder}</td>
                      </tr>
                      ${authCode ? `<tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Código autorización</td>
                        <td align="right" style="padding:6px 0;color:rgba(255,255,255,0.85);font-family:monospace;font-size:12px;">${authCode}</td>
                      </tr>` : ''}
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Atelier</td>
                        <td align="right" style="padding:6px 0;color:#ffffff;">Av. Tabancura 1091, Of. 319, Vitacura</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 24px;">
              <p style="margin:0 0 10px;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#c5a880;font-weight:700;">Próximos Pasos</p>
              <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.75;color:rgba(245,242,235,0.78);">
                <li><strong style="color:#ffffff;">Coordinación de horario:</strong> Definiremos contigo el día y bloque horario según tu disponibilidad.</li>
                <li><strong style="color:#ffffff;">Qué debes traer:</strong> ${isAsesoria ? 'Tu propio proyecto y telas (las máquinas e insumos básicos te esperan en el taller).' : 'Nada — las máquinas y todos los materiales están incluidos (si prefieres traer tu propia máquina, eres bienvenida).'}</li>
                <li><strong style="color:#ffffff;">Vigencia:</strong> Tu reserva tiene 6 meses de vigencia, ideal también si es un regalo especial.</li>
              </ul>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:4px 32px 36px;">
              <a href="https://wa.me/56972812907?text=${waText}" style="display:inline-block;padding:14px 32px;background-color:#f5f2eb;color:#161618;text-decoration:none;font-size:11px;font-weight:700;letter-spacing:2.5px;text-transform:uppercase;border-radius:999px;">
                Coordinar mi horario por WhatsApp
              </a>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:20px 32px;border-top:1px solid rgba(255,255,255,0.08);background-color:#111113;font-size:11px;color:rgba(245,242,235,0.45);line-height:1.6;">
              ELENA La Costurera · Av. Tabancura 1091, Oficina 319, Vitacura, Santiago<br/>
              Lun–Vie 10:00 a 19:00 hrs · Sáb 10:00 a 14:00 hrs
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  try {
    const info = await transporter.sendMail({
      from: `"Elena La Costurera" <${fromAddress}>`,
      to,
      subject: `✨ Bienvenida a Elena La Costurera · Tu pase para ${courseName}`,
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending course welcome email:', error);
    return { success: false, error };
  }
};

/**
 * Sends a Luxury Dark-Gold Course Proposal / Follow-Up Email with a 1-click prefilled checkout link.
 * Complements sendCourseWelcomeEmail (which stays strictly for confirmed post-payment enrollments).
 */
export const sendCourseProposalEmail = async (params: {
  to: string;
  name: string;
  courseName: string;
  modalidad: 1 | 2;
  price: number;
  checkoutUrl: string;
  isGift?: boolean;
  followUpStep?: 0 | 3 | 4; // 0 = immediate proposal, 3 = T+48h follow-up, 4 = T+7d reactivation
}) => {
  const {
    to,
    name,
    courseName,
    modalidad,
    price,
    checkoutUrl,
    isGift = false,
    followUpStep = 0,
  } = params;
  if (!to) return { success: false, error: 'Missing recipient email' };

  const firstName = (name || 'Amiga').trim().split(' ')[0];
  const formattedPrice = new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(price || (modalidad === 2 ? 110000 : 70000));

  const isSummerSeason = new Date() >= new Date('2026-12-25T00:00:00-03:00');
  const waText = encodeURIComponent(
    `Hola equipo Elena La Costurera, soy ${name}. Revisé el correo de "${courseName}" y tengo una consulta rápida.`
  );

  let badgeLabel = 'Reserva de Interés · Atelier Vitacura';
  let headlineHtml = `Tu programa de <span style="font-style:italic;color:#f5e1a4;">${courseName}</span>`;
  let introText = isGift
    ? 'Tal como conversamos por WhatsApp, te enviamos el resumen completo del curso y el enlace directo para realizar la inscripción cuando quieras. Recuerda que el cupo queda reservado con 6 meses de vigencia, así que no necesitas definir los sábados hoy.'
    : 'Tal como conversamos por WhatsApp, te enviamos el detalle completo del curso en nuestro atelier de Vitacura junto con el enlace para completar tu inscripción cuando gustes.';
  let subject = `✨ ${firstName}, aquí está el programa y tu enlace de inscripción · ${courseName}`;

  if (followUpStep === 3) {
    badgeLabel = 'Cupos Reducidos · Sábados en Vitacura';
    headlineHtml = `¿Aún te gustaría asegurar tu lugar, <span style="font-style:italic;color:#f5e1a4;">${firstName}</span>?`;
    introText = isGift
      ? 'Pasábamos a recordarte que el enlace de inscripción sigue activo. Recuerda que no necesitas elegir los sábados hoy: al inscribirte te llega la confirmación al correo y tiene 6 meses de vigencia para coordinar con calma.'
      : 'Pasábamos a contarte que tu enlace de inscripción sigue listo. Nuestros grupos son muy reducidos para acompañar a cada alumna paso a paso, y puedes coordinar tus bloques de sábado con 6 meses de flexibilidad.';
    subject = `✨ ${firstName}, tu enlace de inscripción sigue activo · Elena Atelier`;
  } else if (followUpStep === 4) {
    badgeLabel = isSummerSeason ? 'Temporada Verano 2027 · Vitacura' : 'Experiencia de Atelier · Vitacura';
    headlineHtml = `Un espacio creativo te espera en <span style="font-style:italic;color:#f5e1a4;">Vitacura</span>`;
    introText = 'Queríamos saber si finalmente te gustaría sumarte a nuestros próximos sábados de Iniciación a la Costura (o regalar esta experiencia a alguien especial). Si prefieres resolver cualquier duda antes, respóndenos directo por WhatsApp.';
    subject = `🧵 ${firstName}, nuevos bloques de sábado en nuestro Atelier de Vitacura`;
  }

  const modalidadLabel =
    modalidad === 2
      ? 'Pack 2 Estudiantes / Madre e Hija (ahorro $30.000)'
      : 'Individual (1 Estudiante)';

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${courseName} — Elena La Costurera</title>
</head>
<body style="margin:0;padding:0;background-color:#0e0e0f;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#f5f2eb;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0e0e0f;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#161618;border:1px solid rgba(197,168,128,0.35);border-radius:4px;overflow:hidden;">
          <tr>
            <td align="center" style="padding:34px 32px 22px;border-bottom:1px solid rgba(255,255,255,0.08);background:linear-gradient(180deg,#1d1917 0%,#161618 100%);">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:700;letter-spacing:10px;color:#ffffff;line-height:1;">ELENA</div>
              <div style="font-size:9px;font-weight:700;letter-spacing:4px;text-transform:uppercase;color:#c5a880;margin-top:6px;">LA COSTURERA · ATELIER VITACURA</div>
            </td>
          </tr>
          <tr>
            <td style="padding:34px 32px 12px;text-align:center;">
              <p style="margin:0 0 10px;font-size:10px;letter-spacing:4px;text-transform:uppercase;color:#c5a880;font-weight:700;">${badgeLabel}</p>
              <h1 style="margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:400;color:#ffffff;line-height:1.25;">
                ${headlineHtml}
              </h1>
              <p style="margin:0;font-size:14px;line-height:1.7;color:rgba(245,242,235,0.78);">
                ${introText}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#101012;border:1px solid rgba(197,168,128,0.45);border-radius:4px;">
                <tr>
                  <td style="padding:22px 24px;">
                    <div style="font-size:9px;letter-spacing:3px;text-transform:uppercase;color:#c5a880;font-weight:700;margin-bottom:6px;">Resumen de tu Selección</div>
                    <div style="font-family:Georgia,'Times New Roman',serif;font-size:20px;color:#ffffff;margin-bottom:14px;">${courseName}</div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;border-top:1px solid rgba(255,255,255,0.08);padding-top:12px;">
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Modalidad</td>
                        <td align="right" style="padding:6px 0;color:#ffffff;font-weight:600;">${modalidadLabel}</td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Valor Total</td>
                        <td align="right" style="padding:6px 0;color:#f5e1a4;font-weight:700;">${formattedPrice}</td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Duración</td>
                        <td align="right" style="padding:6px 0;color:#ffffff;">3 clases de 2 horas (6 h totales)</td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Horarios</td>
                        <td align="right" style="padding:6px 0;color:#ffffff;">Sábados (bloques de 2h entre 10:00 y 20:00)</td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Incluye</td>
                        <td align="right" style="padding:6px 0;color:#ffffff;">Materiales, máquinas y 6 meses de vigencia</td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;color:rgba(245,242,235,0.5);">Dirección</td>
                        <td align="right" style="padding:6px 0;color:#ffffff;">Av. Tabancura 1091, Of. 319, Vitacura</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:12px 32px 14px;">
              <a href="${checkoutUrl}" style="display:inline-block;padding:15px 34px;background-color:#f5f2eb;color:#161618;text-decoration:none;font-size:11px;font-weight:700;letter-spacing:2.5px;text-transform:uppercase;border-radius:999px;">
                Completar Inscripción con Webpay
              </a>
              <p style="margin:12px 0 0;font-size:11px;color:rgba(245,242,235,0.5);">
                Tus datos ya vienen prellenados — pago seguro con débito o crédito.
              </p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:6px 32px 32px;">
              <a href="https://wa.me/56972812907?text=${waText}" style="display:inline-block;padding:10px 22px;border:1px solid rgba(197,168,128,0.45);color:#f5e1a4;text-decoration:none;font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase;border-radius:999px;">
                ¿Tienes dudas? Escríbenos por WhatsApp
              </a>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:18px 32px;border-top:1px solid rgba(255,255,255,0.08);background-color:#111113;font-size:11px;color:rgba(245,242,235,0.45);line-height:1.6;">
              ELENA La Costurera · Av. Tabancura 1091, Oficina 319, Vitacura, Santiago<br/>
              Si no deseas recibir más recordatorios, simplemente respóndenos por WhatsApp.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  try {
    const info = await transporter.sendMail({
      from: `"Elena La Costurera" <${fromAddress}>`,
      to,
      subject,
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending course proposal/follow-up email:', error);
    return { success: false, error };
  }
};

/**
 * Envía recordatorio administrativo / facturación (ej. pago Vercel Pro)
 */
export const sendAdminReminderEmail = async (params: {
  to: string;
  recipientName: string;
  subject: string;
  title: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  badgeText?: string;
}) => {
  const {
    to,
    recipientName,
    subject,
    title,
    bodyLines,
    ctaLabel,
    ctaUrl,
    badgeText = 'RECORDATORIO ADMINISTRATIVO',
  } = params;

  const paragraphsHtml = bodyLines
    .map(
      (line) =>
        `<p style="margin:0 0 12px;font-size:15px;line-height:1.65;color:#1f2937;">${line}</p>`
    )
    .join('');

  const ctaHtml =
    ctaLabel && ctaUrl
      ? `<tr>
          <td align="center" style="padding:10px 32px 26px;">
            <a href="${ctaUrl}" style="display:inline-block;padding:14px 28px;background-color:#dc2626;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;border-radius:8px;">
              ${ctaLabel}
            </a>
          </td>
        </tr>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:24px 32px;background-color:#111827;color:#ffffff;">
              <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#fbbf24;font-weight:700;">${badgeText}</div>
              <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;font-weight:700;">${title}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 14px;">
              <p style="margin:0 0 16px;font-size:15px;color:#111827;">Hola <strong>${recipientName}</strong>,</p>
              ${paragraphsHtml}
            </td>
          </tr>
          ${ctaHtml}
          <tr>
            <td style="padding:16px 32px;border-top:1px solid #e5e7eb;background-color:#f9fafb;font-size:12px;color:#6b7280;">
              Recordatorio automático del sistema · Elena La Costurera (elenalacosturera.cl)
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  try {
    const info = await transporter.sendMail({
      from: `"Alertas Elena Atelier" <${fromAddress}>`,
      to,
      subject,
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending admin reminder email:', error);
    return { success: false, error };
  }
};



