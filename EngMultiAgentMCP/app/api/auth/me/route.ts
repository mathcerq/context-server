import { NextResponse } from 'next/server';
import { getAccessTokenFromRequest, verifyAccessToken } from '@/lib/auth/jwt';

export async function GET(request: Request) {
  const token = getAccessTokenFromRequest(request);
  if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

  const payload = await verifyAccessToken(token);
  if (!payload) return NextResponse.json({ message: 'Invalid or expired token' }, { status: 401 });

  return NextResponse.json({
    user: {
      id: payload.sub,
      name: payload.name,
      email: payload.email,
      role: payload.studio_role || 'operator',
      studio_role: payload.studio_role || null,
      eoiw_role: payload.role || null,
      tenant: payload.tenant || 'default',
      appProfiles: payload.app_profiles || {}
    }
  });
}
