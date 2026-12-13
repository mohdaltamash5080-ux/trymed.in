import { NextRequest, NextResponse } from 'next/server';

/** partner.… and delivery.… addresses open their own app's home page at "/". Everything else is the same site. */
export function middleware(req: NextRequest) {
  const host = (req.headers.get('host') ?? '').toLowerCase();
  const url = req.nextUrl.clone();
  if (host.startsWith('partner.')) { url.pathname = '/partner'; return NextResponse.rewrite(url); }
  if (host.startsWith('delivery.')) { url.pathname = '/delivery'; return NextResponse.rewrite(url); }
  return NextResponse.next();
}
export const config = { matcher: ['/'] };
