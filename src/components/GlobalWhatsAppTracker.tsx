'use client';

import { useEffect } from 'react';
import { trackEvent } from '@/components/FacebookPixel';
import { trackTikTokEvent } from '@/components/TikTokPixel';
import { trackGAEvent } from '@/components/GoogleAnalytics';

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

export default function GlobalWhatsAppTracker() {
  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      // Traverse up to find if an anchor tag was clicked
      let target = e.target as HTMLElement | null;
      while (target && target.tagName !== 'A') {
        target = target.parentElement;
      }

      if (target && target.tagName === 'A') {
        const href = (target as HTMLAnchorElement).href;
        
        // Detect if it's a WhatsApp link
        if (href && (href.includes('wa.me/') || href.includes('api.whatsapp.com/send'))) {
          // Extraer número de teléfono
          const phoneMatch = href.match(/wa\.me\/(\d+)/) || href.match(/phone=(\d+)/);
          const phone = phoneMatch ? phoneMatch[1] : 'unknown';

          // Extraer contexto de dónde viene el lead
          const urlObj = new URL(href);
          const textParam = urlObj.searchParams.get('text') || 'Sin mensaje precargado';
          const originPath = window.location.pathname;
          
          let leadSource = 'General Web';
          if (originPath.includes('/graduacion')) leadSource = 'Graduación';
          else if (originPath.includes('/novias')) leadSource = 'Novias';
          else if (originPath.includes('/cursos')) leadSource = 'Cursos';
          else if (originPath.includes('/sastreria')) leadSource = 'Sastrería';
          else if (originPath.includes('/precios')) leadSource = 'Precios';
          else if (originPath.includes('/agenda')) leadSource = 'Agenda';
          else if (originPath.includes('/restauracion')) leadSource = 'Restauración';
          else if (originPath.includes('/b2b')) leadSource = 'B2B';
          else if (originPath.includes('/portafolio')) leadSource = 'Portafolio Alta Costura';
          else if (originPath.includes('/vip')) leadSource = 'Programa VIP';
          else if (originPath.includes('/costuras')) leadSource = 'Arreglos de Ropa';
          else if (originPath === '/') leadSource = 'Página Principal';

          const eventName = 'Contact';
          const eventLabel = `WhatsApp Click: ${leadSource}`;
          const sharedEventId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `wsp_${Date.now()}`;

          const pixelData = { 
            method: 'WhatsApp Web Link',
            content_name: eventLabel,
            content_category: leadSource,
            lead_source: leadSource,
            preloaded_message: textParam.substring(0, 50) // Truncado por límites de APIs
          };

          trackEvent(eventName, pixelData, sharedEventId);
          trackTikTokEvent(eventName, pixelData, sharedEventId);
          trackGAEvent(eventName, 'WhatsApp', eventLabel);

          // Server-side Event Relay (Meta CAPI & TikTok Events API) with keepalive for outbound navigation
          fetch('/api/tracking', {
              method: 'POST',
              keepalive: true,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  eventName: eventName,
                  userData: {
                      fbp: readCookie('_fbp'),
                      fbc: readCookie('_fbc'),
                      url: window.location.href,
                  },
                  customData: {
                      ...pixelData,
                      event_id: sharedEventId,
                      phone_number: phone,
                      source_url: window.location.href
                  }
              })
          }).catch((err) => console.error('Server tracking error:', err));
        }
      }
    };

    document.addEventListener('click', handleGlobalClick);

    return () => {
      document.removeEventListener('click', handleGlobalClick);
    };
  }, []);

  return null;
}
