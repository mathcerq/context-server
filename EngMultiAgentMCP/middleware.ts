import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const SESSION_COOKIE = 'gi_session';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip static assets
  if (pathname.startsWith('/_next') || pathname.startsWith('/favicon')) {
    return NextResponse.next();
  }

  // Public API routes -- no session required
  // /api/auth/login, /api/auth/logout, /api/auth/refresh are truly public (unauthenticated callers).
  // /api/auth/me and /api/auth/users/* also live under /api/auth/ but they self-protect
  // with their own getAccessTokenFromRequest + verifyAccessToken checks, so allowing
  // them through the middleware is safe (defense-in-depth: they reject bad tokens themselves).
  // /api/uploads/ serves static uploaded files (logos, etc.).
  const PUBLIC_API_PREFIXES = [
    '/api/auth/',      // login, logout, refresh (public); me, users (self-protected)
    '/api/uploads/',   // static file serving
  ];
  if (PUBLIC_API_PREFIXES.some(p => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // Login page is always accessible
  if (pathname === '/login') {
    return NextResponse.next();
  }

  // Protected pages and APIs: require session cookie
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  if (!hasSession) {
    // API routes: return 401 JSON (not redirect)
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }
    // Page routes: redirect to login
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!.*\\..*).*)']
};
