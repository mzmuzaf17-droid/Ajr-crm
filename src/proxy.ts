import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySession } from '@/lib/auth/token';

// /api/v1 checks its own API key (features/api/auth).
const PUBLIC = ['/kirish', '/api/inbound', '/api/health', '/api/v1'];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  // PBX callbacks authenticate with their own token inside the exact webhook route.
  if (pathname === '/api/telephony' && req.method === 'POST') return NextResponse.next();
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Tizimga kiring' }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = '/kirish';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'],
};
