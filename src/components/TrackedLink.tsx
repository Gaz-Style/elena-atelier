'use client';

import React from 'react';
import Link, { LinkProps } from 'next/link';
import { trackGAEvent } from './GoogleAnalytics';
import { trackEvent } from './FacebookPixel';
import { trackTikTokEvent } from './TikTokPixel';

interface TrackedLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps>, LinkProps {
  children: React.ReactNode;
  eventAction: string;
  eventCategory: string;
  eventLabel?: string;
  eventValue?: number;
}

export default function TrackedLink({
  href,
  children,
  eventAction,
  eventCategory,
  eventLabel,
  eventValue,
  onClick,
  ...props
}: TrackedLinkProps) {
  
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // 1. Google Analytics (GA4) — always log granular CTA action (click_agenda, click_catalog, click_whatsapp, etc.)
    trackGAEvent(eventAction, eventCategory, eventLabel, eventValue);

    const hrefStr = typeof href === 'string' ? href : href?.pathname || '';
    const isWhatsApp = hrefStr.includes('wa.me/') || hrefStr.includes('api.whatsapp.com/send');
    const isDirectContact = hrefStr.startsWith('tel:') || hrefStr.startsWith('mailto:');

    // 2. Meta/TikTok/CAPI Contact:
    // - Skip internal navigation links (e.g. /agenda, /costuras) to avoid polluting Contact conversions.
    // - Skip WhatsApp links here because GlobalWhatsAppTracker already handles ALL wa.me clicks
    //   with a single deduplicated event_id and keepalive: true.
    // - Only fire deduplicated Contact directly for tel:/mailto: links.
    if (isDirectContact && !isWhatsApp) {
      const sharedEventId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `cnt_${Date.now()}`;

      const contactData = {
        content_name: eventLabel || eventAction,
        content_category: eventCategory,
        value: eventValue,
      };

      trackEvent('Contact', contactData, sharedEventId);
      trackTikTokEvent('Contact', contactData, sharedEventId);

      fetch('/api/tracking', {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventName: 'Contact',
          customData: {
            ...contactData,
            event_id: sharedEventId,
          },
        }),
      }).catch((err) => console.error('CAPI Server tracking error:', err));
    }

    if (onClick) {
      onClick(e);
    }
  };

  return (
    <Link href={href} onClick={handleClick} {...props}>
      {children}
    </Link>
  );
}
