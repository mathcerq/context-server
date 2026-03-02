import { NextResponse } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, getRefreshTokenFromRequest } from '@/lib/auth/jwt';

const BACKEND_URL = process.env.CONTEXT_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_CONTEXT || 'http://backend:4000';

export async function POST(request: Request) {
  try {
    const refreshToken = getRefreshTokenFromRequest(request);
    if (!refreshToken) {
      return NextResponse.json({ message: 'No refresh token' }, { status: 401 });
    }

    const upstream = await fetch(`${BACKEND_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken })
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      const response = NextResponse.json(data, { status: upstream.status });
      response.cookies.set(ACCESS_COOKIE, '', { httpOnly: true, secure: true, path: '/', maxAge: 0 });
      response.cookies.set(REFRESH_COOKIE, '', { httpOnly: true, secure: true, path: '/', maxAge: 0 });
      return response;
    }

    const response = NextResponse.json({ user: data.user });
    response.cookies.set(ACCESS_COOKIE, data.access_token, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60
    });

    return response;
  } catch {
    return NextResponse.json({ message: 'Refresh failed' }, { status: 500 });
  }
}
