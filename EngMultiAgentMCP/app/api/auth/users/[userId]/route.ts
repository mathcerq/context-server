import { NextResponse } from 'next/server';
import { getAccessTokenFromRequest } from '@/lib/auth/jwt';

const BACKEND_URL = process.env.CONTEXT_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_CONTEXT || 'http://backend:4000';

export async function PATCH(request: Request, { params }: { params: { userId: string } }) {
  const token = getAccessTokenFromRequest(request);
  if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

  try {
    const body = await request.json();
    // Map frontend field names to backend
    const payload: Record<string, unknown> = {};
    if (body.name !== undefined) payload.name = body.name;
    if (body.role !== undefined) payload.studio_role = body.role;
    if (body.studio_role !== undefined) payload.studio_role = body.studio_role;
    if (body.eoiw_role !== undefined) payload.role = body.eoiw_role;
    if (body.tenant !== undefined) payload.tenant = body.tenant;
    if (body.isActive !== undefined) payload.is_active = body.isActive;
    if (body.is_active !== undefined) payload.is_active = body.is_active;
    if (body.password !== undefined) payload.password = body.password;
    if (body.appProfiles !== undefined) payload.app_profiles = body.appProfiles;
    if (body.app_profiles !== undefined) payload.app_profiles = body.app_profiles;

    const res = await fetch(`${BACKEND_URL}/api/users/${params.userId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return NextResponse.json(data, { status: res.status });
    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json({ message: 'Unable to update user', error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: { userId: string } }) {
  const token = getAccessTokenFromRequest(request);
  if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

  try {
    const res = await fetch(`${BACKEND_URL}/api/users/${params.userId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) return NextResponse.json(data, { status: res.status });
    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json({ message: 'Unable to delete user', error: error.message }, { status: 500 });
  }
}
