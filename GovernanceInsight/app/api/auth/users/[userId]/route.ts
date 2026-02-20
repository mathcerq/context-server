import { NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth/server';
import { updateUser } from '@/lib/auth/store';

export async function PATCH(request: Request, { params }: { params: { userId: string } }) {
  const current = getCurrentUserFromRequest(request);
  if (!current) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  if (current.role !== 'admin') return NextResponse.json({ message: 'Admin only' }, { status: 403 });

  try {
    const body = await request.json();
    const updated = updateUser(params.userId, body);
    if (!updated) return NextResponse.json({ message: 'User not found' }, { status: 404 });
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ message: 'Unable to update user', error: error.message }, { status: 500 });
  }
}
