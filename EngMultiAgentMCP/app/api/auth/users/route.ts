import { NextResponse } from 'next/server';
import { getAccessTokenFromRequest } from '@/lib/auth/jwt';

const BACKEND_URL = process.env.CONTEXT_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_CONTEXT || 'http://backend:4000';

// Normalize backend snake_case to frontend camelCase
function normalizeUser(u: any) {
  return {
    ...u,
    appProfiles: u.app_profiles || u.appProfiles || {},
    isActive: u.is_active !== undefined ? u.is_active : u.isActive,
    studioRole: u.studio_role || u.studioRole || null,
    // Keep snake_case fields too for backward compat
    app_profiles: u.app_profiles || u.appProfiles || {},
    is_active: u.is_active !== undefined ? u.is_active : u.isActive,
    studio_role: u.studio_role || u.studioRole || null,
  };
}

export async function GET(request: Request) {
  const token = getAccessTokenFromRequest(request);
  if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

  try {
    const res = await fetch(`${BACKEND_URL}/api/users`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) return NextResponse.json(data, { status: res.status });
    const items = (data.items || data || []).map(normalizeUser);
    return NextResponse.json({ items });
  } catch (error: any) {
    return NextResponse.json({ message: 'Failed to fetch users', error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const token = getAccessTokenFromRequest(request);
  if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

  try {
    const body = await request.json();
    const payload = {
      name: body.name,
      email: body.email,
      password: body.password,
      role: body.eoiw_role || 'CALL_CENTER_AGENT',
      studio_role: body.studio_role || body.role || 'operator',
      app_profiles: body.appProfiles || body.app_profiles || {},
      tenant: body.tenant || 'default'
    };

    const res = await fetch(`${BACKEND_URL}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return NextResponse.json(data, { status: res.status });
    return NextResponse.json(normalizeUser(data), { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Failed to create user', error: error.message }, { status: 500 });
  }
}
