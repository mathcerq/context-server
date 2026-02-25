import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/auth/jwt';

const ACCESS_COOKIE = 'gi_session';

const SERVICE_BASE: Record<string, string> = {
  orchestrator: process.env.ORCH_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_ORCH || 'http://orchestrator:4300',
  registry: process.env.REGISTRY_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_REGISTRY || 'http://capability-registry:4200',
  journey: process.env.JOURNEY_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_JOURNEY || 'http://journey-designer:4400',
  resource: process.env.RESOURCE_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_API_BASE || 'http://resource-registry:4500',
  context: process.env.CONTEXT_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_CONTEXT || 'http://backend:4000',
  bff: process.env.BFF_INTERNAL_BASE_URL || process.env.NEXT_PUBLIC_MCP_BFF || 'http://bff:5000',
  whisper: process.env.WHISPER_INTERNAL_BASE_URL || 'http://whisper:4700',
  uicomponents: process.env.UI_COMPONENTS_INTERNAL_BASE_URL || 'http://ui-component-registry:4800'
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

  // Resolve real user role from JWT cookie instead of hardcoded 'admin'
  let userRole = 'operator';
  let actorId = 'governance-console';
  const jwtToken = request.cookies.get(ACCESS_COOKIE)?.value;
  if (jwtToken) {
    const payload = await verifyAccessToken(jwtToken);
    if (payload) {
      userRole = payload.studio_role || payload.role || 'operator';
      actorId = payload.sub || 'governance-console';
    }
  }

  // Forward JWT as Bearer token for backend auth
  if (jwtToken) {
    headers.set('authorization', `Bearer ${jwtToken}`);
  }

  headers.set('x-role', request.headers.get('x-role') || userRole);
  headers.set('x-actor-id', request.headers.get('x-actor-id') || actorId);
  headers.set('x-actor-type', request.headers.get('x-actor-type') || 'service');

  const init: RequestInit = {
    method: request.method,
    headers,
    cache: 'no-store'
  };

  if (!['GET', 'HEAD'].includes(request.method)) {
    const ct = request.headers.get('content-type') || '';
    if (ct.includes('multipart/form-data') || ct.includes('application/octet-stream')) {
      init.body = Buffer.from(await request.arrayBuffer());
    } else {
      init.body = await request.text();
    }
  }

  try {
    const upstream = await fetch(targetUrl, { ...init, signal: AbortSignal.timeout(60000) });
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
