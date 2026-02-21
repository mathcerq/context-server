import { NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth/server';
import { updateUser, deleteUser } from '@/lib/auth/store';

function ensureAdmin(request: Request) {
  const user = getCurrentUserFromRequest(request);
  if (!user) return { ok: false as const, status: 401, message: 'Unauthorized' };
  if (user.role !== 'admin') return { ok: false as const, status: 403, message: 'Admin only' };
  return { ok: true as const, user };
}

export async function PATCH(request: Request, { params }: { params: { userId: string } }) {
  const guard = ensureAdmin(request);
  if (!guard.ok) return NextResponse.json({ message: guard.message }, { status: guard.status });

  try {
    const body = await request.json();
    const updated = updateUser(params.userId, body);
    if (!updated) return NextResponse.json({ message: 'User not found' }, { status: 404 });
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ message: 'Unable to update user', error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: { userId: string } }) {
  const guard = ensureAdmin(request);
  if (!guard.ok) return NextResponse.json({ message: guard.message }, { status: guard.status });

  const deleted = deleteUser(params.userId);
  if (!deleted) return NextResponse.json({ message: 'User not found' }, { status: 404 });
  return NextResponse.json({ message: 'User deleted' });
}
