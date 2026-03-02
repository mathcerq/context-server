import { NextResponse } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, getRefreshTokenFromRequest } from '@/lib/auth/jwt';

const BACKEND_URL = process.env.CONTEXT_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_CONTEXT || 'http://backend:4000';

export async function POST(request: Request) {
  const refreshToken = getRefreshTokenFromRequest(request);

  if (refreshToken) {
    try {
      await fetch(`${BACKEND_URL}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken })
      });
    } catch {}
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ACCESS_COOKIE, '', { httpOnly: true, secure: true, path: '/', maxAge: 0 });
  response.cookies.set(REFRESH_COOKIE, '', { httpOnly: true, secure: true, path: '/', maxAge: 0 });
  return response;
}
