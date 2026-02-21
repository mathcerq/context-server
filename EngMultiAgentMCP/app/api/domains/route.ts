import { NextResponse } from 'next/server';
import { listDomains, createDomain } from '@/lib/domains-store';

export async function GET() {
  return NextResponse.json({ items: listDomains() });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (!body.name || !body.label) {
      return NextResponse.json({ message: 'Missing required fields: name, label' }, { status: 400 });
    }
    const domain = createDomain(body);
    return NextResponse.json(domain, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 400 });
  }
}
