import { NextResponse } from 'next/server';
import { updateUser, deleteUser } from '@/lib/auth/store';

export async function PATCH(request: Request, { params }: { params: { userId: string } }) {
  try {
    const body = await request.json();
    const updated = updateUser(params.userId, body);
    if (!updated) return NextResponse.json({ message: 'User not found' }, { status: 404 });
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ message: 'Unable to update user', error: error.message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: { userId: string } }) {
  const deleted = deleteUser(params.userId);
  if (!deleted) return NextResponse.json({ message: 'User not found' }, { status: 404 });
  return NextResponse.json({ message: 'User deleted' });
}
