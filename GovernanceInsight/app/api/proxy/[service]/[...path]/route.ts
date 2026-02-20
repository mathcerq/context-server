import { NextRequest, NextResponse } from 'next/server';

const SERVICE_BASE: Record<string, string> = {
  orchestrator: process.env.NEXT_PUBLIC_ORCH || 'http://localhost:4300',
  registry: process.env.NEXT_PUBLIC_REGISTRY || 'http://localhost:4200',
  journey: process.env.NEXT_PUBLIC_JOURNEY || 'http://localhost:4400',
  resource: process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:4500',
  context: process.env.NEXT_PUBLIC_CONTEXT || 'http://localhost:4000',
  bff: process.env.NEXT_PUBLIC_MCP_BFF || 'http://localhost:5000'
};

function buildTargetUrl(service: string, path: string[], search: string) {
  const base = SERVICE_BASE[service];
  if (!base) return null;
  const suffix = path.join('/');
  return `${base}/${suffix}${search}`;
}

async function proxy(request: NextRequest, params: { service: string; path: string[] }) {
  const targetUrl = buildTargetUrl(params.service, params.path || [], request.nextUrl.search);
  if (!targetUrl) {
    return NextResponse.json({ message: `Unknown proxy service: ${params.service}` }, { status: 400 });
  }

  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);

  headers.set('x-role', request.headers.get('x-role') || 'admin');
  headers.set('x-actor-id', request.headers.get('x-actor-id') || 'governance-console');
  headers.set('x-actor-type', request.headers.get('x-actor-type') || 'service');

  const init: RequestInit = {
    method: request.method,
    headers,
    cache: 'no-store'
  };

  if (!['GET', 'HEAD'].includes(request.method)) {
    init.body = await request.text();
  }

  try {
    const upstream = await fetch(targetUrl, init);
    const text = await upstream.text();
    const responseHeaders = new Headers();
    const upstreamType = upstream.headers.get('content-type') || 'application/json';
    responseHeaders.set('content-type', upstreamType);
    return new NextResponse(text, { status: upstream.status, headers: responseHeaders });
  } catch (error: any) {
    return NextResponse.json(
      { message: 'Proxy upstream request failed', service: params.service, error: error?.message || 'unknown error' },
      { status: 502 }
    );
  }
}

export async function GET(request: NextRequest, { params }: { params: { service: string; path: string[] } }) {
  return proxy(request, params);
}

export async function POST(request: NextRequest, { params }: { params: { service: string; path: string[] } }) {
  return proxy(request, params);
}

export async function PUT(request: NextRequest, { params }: { params: { service: string; path: string[] } }) {
  return proxy(request, params);
}

export async function PATCH(request: NextRequest, { params }: { params: { service: string; path: string[] } }) {
  return proxy(request, params);
}

export async function DELETE(request: NextRequest, { params }: { params: { service: string; path: string[] } }) {
  return proxy(request, params);
}
