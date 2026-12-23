'use client';

import { useEffect, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

interface UtmPayload {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_term: string;
}

const REFERRER_RULES: Array<{ test: RegExp; source: string; medium: string }> = [
  { test: /(^|\.)(chatgpt\.com|chat\.openai\.com)$/i, source: 'chatgpt', medium: 'ai_assistant' },
  { test: /(^|\.)perplexity\.ai$/i, source: 'perplexity', medium: 'ai_assistant' },
  { test: /(^|\.)(gemini\.google\.com|bard\.google\.com)$/i, source: 'gemini', medium: 'ai_assistant' },
  { test: /(^|\.)claude\.ai$/i, source: 'claude', medium: 'ai_assistant' },
  { test: /(^|\.)copilot\.microsoft\.com$/i, source: 'copilot', medium: 'ai_assistant' },
  { test: /(^|\.)instagram\.com$/i, source: 'instagram', medium: 'social' },
  { test: /(^|\.)(facebook\.com|fb\.com)$/i, source: 'facebook', medium: 'social' },
  { test: /(^|\.)tiktok\.com$/i, source: 'tiktok', medium: 'social' },
  { test: /(^|\.)youtube\.com$|youtu\.be$/i, source: 'youtube', medium: 'social' },
  { test: /(^|\.)pinterest\./i, source: 'pinterest', medium: 'social' },
  { test: /(^|\.)google\./i, source: 'google', medium: 'organic' },
  { test: /(^|\.)bing\.com$/i, source: 'bing', medium: 'organic' },
];

function hasCookie(name: string): boolean {
  return document.cookie.split(';').some((c) => c.trim().startsWith(`${name}=`));
}

function saveUtmData(utmData: UtmPayload) {
  const expirationDate = new Date();
  expirationDate.setTime(expirationDate.getTime() + 30 * 24 * 60 * 60 * 1000);
  const serialized = encodeURIComponent(JSON.stringify(utmData));
  document.cookie = `utm_data=${serialized}; expires=${expirationDate.toUTCString()}; path=/; SameSite=Lax`;
  try {
    sessionStorage.setItem('ea_utm', JSON.stringify(utmData));
  } catch {}
}

const IGNORED_PAYMENT_REFERRERS = /(^|\.)(transbank\.cl|mercadopago\.cl|mercadopago\.com|mercadolibre\.cl|webpay\.cl)$/i;

function inferFromReferrer(pathname: string): UtmPayload {
  const rawRef = document.referrer;
  if (rawRef) {
    try {
      const host = new URL(rawRef).hostname.toLowerCase();
      if (
        !host.includes('elenalacosturera.cl') &&
        !host.includes('localhost') &&
        !IGNORED_PAYMENT_REFERRERS.test(host)
      ) {
        const matched = REFERRER_RULES.find((r) => r.test.test(host));
        if (matched) {
          return { utm_source: matched.source, utm_medium: matched.medium, utm_campaign: pathname, utm_term: '' };
        }
        return { utm_source: host.replace(/^www\./, ''), utm_medium: 'referral', utm_campaign: pathname, utm_term: '' };
      }
    } catch {}
  }
  return { utm_source: 'directo', utm_medium: 'web', utm_campaign: pathname, utm_term: '' };
}

function UtmTrackerContent() {
  const searchParams = useSearchParams();
  const pathname = usePathname() || '/';

  useEffect(() => {
    const utmSource = searchParams.get('utm_source');
    const utmMedium = searchParams.get('utm_medium');
    const utmCampaign = searchParams.get('utm_campaign');
    const utmTerm = searchParams.get('utm_term');

    if (utmSource) {
      saveUtmData({
        utm_source: utmSource,
        utm_medium: utmMedium || '',
        utm_campaign: utmCampaign || pathname,
        utm_term: utmTerm || '',
      });
      return;
    }

    if (searchParams.get('gclid')) {
      saveUtmData({ utm_source: 'google', utm_medium: 'cpc', utm_campaign: utmCampaign || pathname, utm_term: '' });
      return;
    }
    if (searchParams.get('fbclid')) {
      saveUtmData({ utm_source: 'meta', utm_medium: 'cpc', utm_campaign: utmCampaign || pathname, utm_term: '' });
      return;
    }
    if (searchParams.get('ttclid')) {
      saveUtmData({ utm_source: 'tiktok', utm_medium: 'cpc', utm_campaign: utmCampaign || pathname, utm_term: '' });
      return;
    }

    if (!hasCookie('utm_data')) {
      saveUtmData(inferFromReferrer(pathname));
    }
  }, [searchParams, pathname]);

  return null;
}

export function UtmTracker() {
  return (
    <Suspense fallback={null}>
      <UtmTrackerContent />
    </Suspense>
  );
}
