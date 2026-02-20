import { NextResponse } from 'next/server';
import { deleteSession } from '@/lib/auth/store';
import { SESSION_COOKIE, getSessionTokenFromRequest } from '@/lib/auth/server';

export async function POST(request: Request) {
  const token = getSessionTokenFromRequest(request);
  if (token) deleteSession(token);

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return response;
}
