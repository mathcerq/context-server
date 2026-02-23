import { NextResponse } from 'next/server';
import { getBranding, updateBranding } from '@/lib/branding-store';

export async function GET() {
  return NextResponse.json(getBranding());
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const updated = updateBranding(body);
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 400 });
  }
}
