import { NextResponse } from 'next/server';
import { sendServerEvent } from '@/lib/serverTracking';

function getCookieFromHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { eventName, userData = {}, customData = {} } = body;

    if (!eventName) {
      return NextResponse.json({ error: 'Missing eventName' }, { status: 400 });
    }

    // Extract Client IP, User Agent, and Meta attribution cookies (_fbp, _fbc)
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'unknown';
    const cookieHeader = request.headers.get('cookie');
    const fbp = userData.fbp || getCookieFromHeader(cookieHeader, '_fbp');
    const fbc = userData.fbc || getCookieFromHeader(cookieHeader, '_fbc');

    // Enrich user data with request metadata
    const enrichedUserData = {
      ...userData,
      ip,
      userAgent,
      fbp,
      fbc,
      url: request.headers.get('referer') || userData.url,
    };

    // Dispatch the server tracking calls asynchronously
    await sendServerEvent(eventName, enrichedUserData, customData);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Tracking API Error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
