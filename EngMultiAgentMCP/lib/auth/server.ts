import { ACCESS_COOKIE, getAccessTokenFromRequest, verifyAccessToken } from '@/lib/auth/jwt';

export { ACCESS_COOKIE };
export const SESSION_COOKIE = ACCESS_COOKIE; // backward compat alias

export function getSessionTokenFromRequest(request: Request) {
  return getAccessTokenFromRequest(request);
}

export async function getCurrentUserFromRequest(request: Request) {
  const token = getAccessTokenFromRequest(request);
  if (!token) return null;
  const payload = await verifyAccessToken(token);
  if (!payload) return null;
  return {
    id: payload.sub,
    name: payload.name,
    email: payload.email,
    role: payload.studio_role || 'operator',
    studio_role: payload.studio_role || null,
    eoiw_role: payload.role || null,
    tenant: payload.tenant || 'default',
    appProfiles: payload.app_profiles || {}
  };
}
