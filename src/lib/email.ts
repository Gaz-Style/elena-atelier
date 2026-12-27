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

  const waVisitText = encodeURIComponent(
    `Hola equipo Elena La Costurera, soy ${name}. Revisé el detalle de "${courseName}" y me gustaría agendar una visita breve para conocer el atelier.`
  );

  let badgeLabel = 'Talleres de Verano 2027 · Vitacura';
  let headlineHtml = `Te compartimos el detalle de <br /><span style="color:#E5D5C5;">${courseName}</span>`;
  let introText = isGift
    ? `Hola ${firstName}, tal como conversamos por WhatsApp, aquí tienes toda la información del taller. Si quieres conocer nuestro atelier antes de inscribirte, estaremos encantadas de recibirte para mostrarte el espacio y las máquinas.`
    : `Hola ${firstName}, tal como conversamos por WhatsApp, te enviamos la ficha con todo el detalle del taller. Si prefieres conocer primero nuestro atelier y conversar con nosotras en persona, te invitamos a agendar una visita breve sin compromiso.`;
  let subject = `${firstName}, el detalle de ${courseName} · Elena La Costurera`;

  if (followUpStep === 3) {
    badgeLabel = 'Grupos Reducidos · Máx. 4 por Bloque';
    headlineHtml = `¿Te gustaría pasar a conocer el atelier, <span style="color:#E5D5C5;">${firstName}</span>?`;
    introText =
      'Pasábamos a recordarte que nuestros grupos son de máximo 4 personas por bloque para acompañarte paso a paso. Si quieres venir unos minutos a ver el espacio, las máquinas y resolver dudas en persona, coordínalo directo por WhatsApp.';
    subject = `${firstName}, te invitamos a conocer nuestro atelier · Elena La Costurera`;
  } else if (followUpStep === 4) {
    badgeLabel = 'Temporada Verano 2027 · Vitacura';
    headlineHtml = `Un espacio creativo te espera en <span style="color:#E5D5C5;">Vitacura</span>`;
    introText =
      'Queríamos saber si finalmente te gustaría sumarte a nuestros sábados de Iniciación a la Costura (partimos el sábado 9 de enero, con 6 meses de vigencia para coordinar tus bloques con calma). Cuando gustes, puedes venir a conocer el taller.';
    subject = `${firstName}, nuevos bloques de sábado en nuestro atelier · Elena La Costurera`;
  }

  const modalidadLabel =
    modalidad === 2
      ? 'Dúo / Pack 2 (amiga, hija o quien prefieras)'
      : 'Individual (1 Estudiante)';

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${courseName} · Elena La Costurera</title>
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;0,900;1,400&family=Inter:wght@300;400;600;700&display=swap" rel="stylesheet">
</head>
<body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; background-color: #F0EDE8; margin: 0; padding: 24px 14px; -webkit-font-smoothing: antialiased;">
  <!-- Card Container (Official Garment Tag) -->
  <div style="max-width: 480px; margin: 0 auto; background-color: #1A1A1A; border-radius: 24px; box-shadow: 0 25px 50px rgba(0,0,0,0.25); border: 1px solid rgba(245, 242, 235, 0.15); overflow: hidden; color: #F5F5F0;">

    <!-- Tag Hole -->
    <div style="width: 12px; height: 12px; background-color: #F0EDE8; border-radius: 50%; margin: 26px auto 0 auto; opacity: 0.92;"></div>

    <!-- Header Logo (Official Untouched) -->
    <div style="text-align: center; padding: 24px 20px 22px 20px;">
      <table align="center" border="0" cellpadding="0" cellspacing="0" style="margin: 0 auto; width: 150px; border-collapse: collapse;">
        <tr>
          <td>
            <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td align="left" style="font-family:'Playfair Display', Georgia, serif; font-size: 26px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 26px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">L</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 26px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Playfair Display', Georgia, serif; font-size: 26px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">N</td>
                <td align="right" style="font-family:'Playfair Display', Georgia, serif; font-size: 26px; font-weight: 900; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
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
                <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">L</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0; width: 6px;">&nbsp;</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">C</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">O</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">S</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">T</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">U</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">R</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">E</td>
                <td align="center" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">R</td>
                <td align="right" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 8px; font-weight: 700; color: #FFFFFF; line-height: 1; padding: 0;">A</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>

    <!-- Decorative Divider Line -->
    <table border="0" cellpadding="0" cellspacing="0" style="width: 100%; margin: 0; border-collapse: collapse;">
      <tr>
        <td style="width: 8px; height: 16px; background-color: #F0EDE8; border-radius: 0 8px 8px 0;"></td>
        <td style="border-bottom: 1px dashed rgba(245, 242, 235, 0.18); vertical-align: middle; height: 8px; line-height: 1px; font-size: 1px;">&nbsp;</td>
        <td style="width: 8px; height: 16px; background-color: #F0EDE8; border-radius: 8px 0 0 8px;"></td>
      </tr>
    </table>

    <!-- Body Content -->
    <div style="padding: 32px 26px 36px 26px; text-align: center;">
      <p style="font-size: 9px; font-weight: 600; color: #C17F5F; letter-spacing: 3.5px; text-transform: uppercase; margin: 0 0 10px 0; font-family: 'Inter', sans-serif;">
        ${badgeLabel}
      </p>

      <h1 style="font-family: 'Playfair Display', Georgia, serif; font-size: 24px; font-style: italic; font-weight: 400; color: #FFFFFF; margin: 0 0 18px 0; line-height: 1.3;">
        ${headlineHtml}
      </h1>

      <p style="color: #CECAC2; font-size: 13px; line-height: 1.7; font-weight: 300; margin: 0 0 24px 0; text-align: left; font-family: 'Inter', sans-serif;">
        ${introText}
      </p>

      <!-- Course Summary Box -->
      <div style="border: 1px solid rgba(245, 242, 235, 0.15); border-radius: 8px; padding: 18px 18px 14px 18px; background-color: rgba(255, 255, 255, 0.03); margin-bottom: 26px; text-align: left;">
        <p style="font-size: 8.5px; font-weight: 700; color: #C17F5F; letter-spacing: 2.5px; text-transform: uppercase; margin: 0 0 6px 0;">
          Ficha del Programa
        </p>
        <p style="font-family: 'Playfair Display', Georgia, serif; font-size: 17px; color: #FFFFFF; margin: 0 0 12px 0;">
          ${courseName}
        </p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size: 12px; border-top: 1px solid rgba(245, 242, 235, 0.10); border-collapse: collapse;">
          <tr>
            <td style="padding: 7px 0; color: #9C978F;">Modalidad</td>
            <td align="right" style="padding: 7px 0; color: #FFFFFF; font-weight: 500;">${modalidadLabel}</td>
          </tr>
          <tr>
            <td style="padding: 7px 0; color: #9C978F;">Valor</td>
            <td align="right" style="padding: 7px 0; color: #E8C9A0; font-weight: 700;">${formattedPrice}</td>
          </tr>
          <tr>
            <td style="padding: 7px 0; color: #9C978F;">Inicio</td>
            <td align="right" style="padding: 7px 0; color: #FFFFFF;">Sábado 9 de enero</td>
          </tr>
          <tr>
            <td style="padding: 7px 0; color: #9C978F;">Duración</td>
            <td align="right" style="padding: 7px 0; color: #FFFFFF;">3 clases de 2 horas (6 h totales)</td>
          </tr>
          <tr>
            <td style="padding: 7px 0; color: #9C978F;">Horarios</td>
            <td align="right" style="padding: 7px 0; color: #FFFFFF;">Sábados · bloques de 2 h (10:00–20:00)</td>
          </tr>
          <tr>
            <td style="padding: 7px 0; color: #9C978F;">Grupos</td>
            <td align="right" style="padding: 7px 0; color: #FFFFFF;">Máximo 4 personas por bloque</td>
          </tr>
          <tr>
            <td style="padding: 7px 0; color: #9C978F;">Incluye</td>
            <td align="right" style="padding: 7px 0; color: #FFFFFF;">Materiales, máquinas y 6 meses de vigencia</td>
          </tr>
        </table>
      </div>

      <!-- Primary CTA: Visit Atelier -->
      <div style="margin: 0 0 18px 0; text-align: center;">
        <a href="https://wa.me/56972812907?text=${waVisitText}" target="_blank" style="display: block; background-color: #C17F5F; color: #FFFFFF !important; text-decoration: none; padding: 15px 22px; font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 2.2px; border-radius: 3px; border: 1px solid #C17F5F; font-family: 'Inter', sans-serif;">
          Agendar Visita para Conocer el Atelier
        </a>
        <p style="color: #9C978F; font-size: 11px; margin: 10px 0 0 0; line-height: 1.5;">
          Pasa 15 minutos por nuestro espacio en Vitacura, conoce las máquinas y resuelve tus dudas en persona.
        </p>
      </div>

      <!-- Discreet Secondary Button: Online Enrollment -->
      <div style="padding-top: 16px; border-top: 1px dashed rgba(245, 242, 235, 0.14); margin-bottom: 24px; text-align: center;">
        <p style="color: #9C978F; font-size: 11px; margin: 0 0 12px 0;">
          ¿Ya estás decidida? También puedes reservar de inmediato:
        </p>
        <a href="${checkoutUrl}" target="_blank" style="display: block; background-color: transparent; color: #E8C9A0 !important; text-decoration: none; padding: 13px 22px; font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; border-radius: 3px; border: 1px solid rgba(232, 201, 160, 0.55); font-family: 'Inter', sans-serif;">
          Asegurar tu cupo online ahora
        </a>
      </div>

      <!-- Footer -->
      <p style="color: #8A867E; font-size: 10.5px; line-height: 1.7; margin: 0; font-family: 'Inter', sans-serif;">
        <a href="https://maps.google.com/?q=Av.+Tabancura+1091,+Vitacura" target="_blank" style="color: #8A867E !important; text-decoration: none !important;">Av. Tabancura 1091, Of. 319 · Vitacura</a><br />
        <a href="https://www.elenalacosturera.cl/cursos" style="color: #B8B3AA !important; text-decoration: none !important;">www.elenalacosturera.cl/cursos</a>
      </p>
    </div>
  </div>
</body>
</html>`;

  const plainText = `Hola ${firstName},\n\nTal como conversamos por WhatsApp, aquí tienes el detalle de ${courseName} en Elena La Costurera:\n- Modalidad: ${modalidadLabel}\n- Valor: ${formattedPrice}\n- Inicio: Sábado 9 de enero\n- Duración: 3 clases de 2 horas (6 h totales)\n- Horarios: Sábados en bloques de 2 h entre 10:00 y 20:00 hrs\n- Grupos: Máximo 4 personas por bloque\n- Incluye: Materiales, máquinas y 6 meses de vigencia\n- Dirección: Av. Tabancura 1091, Of. 319, Vitacura\n\nSi quieres pasar a conocer el atelier antes de inscribirte, escríbenos por WhatsApp para coordinar una visita breve: https://wa.me/56972812907?text=${waVisitText}\n\nY si ya estás decidida a asegurar tu cupo online: ${checkoutUrl}\n\nCon cariño,\nEquipo Elena La Costurera`;

  try {
    const info = await transporter.sendMail({
      from: `"Elena La Costurera" <${fromAddress}>`,
      to,
      subject,
      text: plainText,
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



