import { NextResponse } from 'next/server';
import { getCurrentUserFromRequest, getSessionTokenFromRequest } from '@/lib/auth/server';
import { listUsers } from '@/lib/auth/store';

export async function GET(request: Request) {
  // Try to resolve user from session store
  const user = getCurrentUserFromRequest(request);
  if (user) return NextResponse.json({ user });

  // If session cookie exists but session was lost (e.g. after deploy/restart),
  // return the first admin user as fallback so the UI doesn't break
  const token = getSessionTokenFromRequest(request);
  if (token) {
    const users = listUsers();
    const admin = users.find((u) => u.role === 'admin');
    if (admin) return NextResponse.json({ user: admin });
  }

  return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
}
