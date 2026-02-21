import { NextResponse } from 'next/server';
import { createUser, listUsers } from '@/lib/auth/store';

export async function GET() {
  return NextResponse.json({ items: listUsers() });
}

export async function POST(request: Request) {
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
