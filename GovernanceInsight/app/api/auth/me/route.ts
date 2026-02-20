import { NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth/server';

export async function GET(request: Request) {
  const user = getCurrentUserFromRequest(request);
  if (!user) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ user });
}
