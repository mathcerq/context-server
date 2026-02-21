import { cookies } from 'next/headers';
import { findSession, findUserById, sanitizeUser } from '@/lib/auth/store';

export const SESSION_COOKIE = 'gi_session';

export function getSessionTokenFromRequest(request: Request) {
  const cookie = request.headers.get('cookie') || '';
  const token = cookie
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${SESSION_COOKIE}=`))
    ?.split('=')[1];
  return token || null;
}

export function getCurrentUserFromRequest(request: Request) {
  const token = getSessionTokenFromRequest(request);
  if (!token) return null;
  const session = findSession(token);
  if (!session) return null;
  return sanitizeUser(findUserById(session.userId));
}

export function getCurrentUserFromCookies() {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = findSession(token);
  if (!session) return null;
  return sanitizeUser(findUserById(session.userId));
}
