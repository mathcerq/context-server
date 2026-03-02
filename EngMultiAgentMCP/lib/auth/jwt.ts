import { jwtVerify } from 'jose';

export const ACCESS_COOKIE = 'gi_session';
export const REFRESH_COOKIE = 'gi_refresh';

const JWT_SECRET_RAW = process.env.JWT_SECRET;
if (!JWT_SECRET_RAW) {
  throw new Error('[FATAL] JWT_SECRET environment variable is required for Next.js auth');
}
const JWT_SECRET: string = JWT_SECRET_RAW;

export interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: string;        // EOIW role (CALL_CENTER_AGENT, SUPERVISOR, ADMIN)
  studio_role: string | null;
  app_profiles: Record<string, string[]>;
  tenant: string;
  iat: number;
  exp: number;
}

export async function verifyAccessToken(token: string): Promise<JwtPayload | null> {
  try {
    const secret = new TextEncoder().encode(JWT_SECRET);
    const { payload } = await jwtVerify(token, secret);
    return payload as unknown as JwtPayload;
  } catch {
    return null;
  }
}

export function getAccessTokenFromRequest(request: Request): string | null {
  const cookie = request.headers.get('cookie') || '';
  const match = cookie
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${ACCESS_COOKIE}=`));
  return match?.split('=')[1] || null;
}

export function getRefreshTokenFromRequest(request: Request): string | null {
  const cookie = request.headers.get('cookie') || '';
  const match = cookie
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${REFRESH_COOKIE}=`));
  return match?.split('=')[1] || null;
}
