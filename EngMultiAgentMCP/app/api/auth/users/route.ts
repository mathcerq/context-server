import { NextResponse } from 'next/server';
import { createUser, listUsers } from '@/lib/auth/store';
import { getSessionTokenFromRequest } from '@/lib/auth/server';

function ensureAuthenticated(request: Request) {
  const token = getSessionTokenFromRequest(request);
  if (!token) return { ok: false as const, status: 401, message: 'Unauthorized' };
  return { ok: true as const };
}

export async function GET(request: Request) {
  const guard = ensureAuthenticated(request);
  if (!guard.ok) return NextResponse.json({ message: guard.message }, { status: guard.status });
  return NextResponse.json({ items: listUsers() });
}

export async function POST(request: Request) {
  const guard = ensureAuthenticated(request);
  if (!guard.ok) return NextResponse.json({ message: guard.message }, { status: guard.status });

  try {
    const body = await request.json();
    const user = createUser({
      name: String(body.name || '').trim(),
      email: String(body.email || '').trim(),
      password: String(body.password || ''),
      role: body.role,
      tenant: String(body.tenant || 'default'),
      appProfiles: body.appProfiles || {}
    });
    return NextResponse.json(user, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ message: error.message || 'Unable to create user' }, { status: 400 });
  }
}
