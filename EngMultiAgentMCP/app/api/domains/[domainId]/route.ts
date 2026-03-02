import { NextRequest, NextResponse } from 'next/server';
import { getAccessTokenFromRequest, verifyAccessToken } from '@/lib/auth/jwt';

const BACKEND_URL = process.env.CONTEXT_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_CONTEXT || 'http://backend:4000';

async function requireSession(request: Request): Promise<NextResponse | null> {
  const token = getAccessTokenFromRequest(request);
  if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  const payload = await verifyAccessToken(token);
  if (!payload) return NextResponse.json({ message: 'Invalid or expired session' }, { status: 401 });
  return null;
}

export async function PATCH(request: NextRequest, { params }: { params: { domainId: string } }) {
  const authError = await requireSession(request);
  if (authError) return authError;

  try {
    const body = await request.json();
    const res = await fetch(`${BACKEND_URL}/api/domains/${params.domainId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ message: 'Backend unreachable' }, { status: 502 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { domainId: string } }) {
  const authError = await requireSession(request);
  if (authError) return authError;

  try {
    const res = await fetch(`${BACKEND_URL}/api/domains/${params.domainId}`, { method: 'DELETE' });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ message: 'Backend unreachable' }, { status: 502 });
  }
}
