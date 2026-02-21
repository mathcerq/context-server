import { NextResponse } from 'next/server';
import { updateDomain, deleteDomain } from '@/lib/domains-store';

export async function PATCH(request: Request, { params }: { params: { domainId: string } }) {
  try {
    const body = await request.json();
    const updated = updateDomain(params.domainId, body);
    if (!updated) return NextResponse.json({ message: 'Domain not found' }, { status: 404 });
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: { domainId: string } }) {
  const deleted = deleteDomain(params.domainId);
  if (!deleted) return NextResponse.json({ message: 'Domain not found' }, { status: 404 });
  return NextResponse.json({ message: 'Domain deleted' });
}
