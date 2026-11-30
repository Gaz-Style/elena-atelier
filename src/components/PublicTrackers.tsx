'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import FacebookPixel from '@/components/FacebookPixel';
import TikTokPixel from '@/components/TikTokPixel';
import GoogleAnalytics from '@/components/GoogleAnalytics';
import GoogleTagManager from '@/components/GoogleTagManager';
import GlobalWhatsAppTracker from '@/components/GlobalWhatsAppTracker';
import MicrosoftClarity from '@/components/MicrosoftClarity';
import { UtmTracker } from '@/components/UtmTracker';

const PRIVATE_PREFIXES = [
  '/admin',
  '/taller',
  '/portal',
  '/maintenance',
  '/auth',
  '/pagar',
];

export default function PublicTrackers() {
  const pathname = usePathname() || '';
  const isPrivateRoute = PRIVATE_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (isPrivateRoute) {
    return null;
  }

  return (
    <>
      <FacebookPixel />
      <TikTokPixel />
      <GoogleAnalytics />
      <GoogleTagManager />
      <GlobalWhatsAppTracker />
      <MicrosoftClarity />
      <UtmTracker />
    </>
  );
}
