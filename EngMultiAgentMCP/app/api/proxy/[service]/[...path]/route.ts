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
  uicomponents: process.env.UI_COMPONENTS_INTERNAL_BASE_URL || 'http://ui-component-registry:4800',
  a2a: process.env.A2A_INTERNAL_BASE_URL || 'http://a2a-gateway:4900'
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

  // Require valid JWT for all proxy requests (AUTHZ-01: role derived from JWT only)
  const jwtToken = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!jwtToken) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }
  const payload = await verifyAccessToken(jwtToken);
  if (!payload) {
    return NextResponse.json({ message: 'Invalid or expired session' }, { status: 401 });
  }
  const userRole = payload.studio_role || payload.role || 'operator';
  const actorId = payload.sub || 'governance-console';

  // Forward JWT as Bearer token for backend auth
  headers.set('authorization', `Bearer ${jwtToken}`);

  // Role and actor set from JWT only -- client-supplied x-role/x-actor-id headers are ignored
  headers.set('x-role', userRole);
  headers.set('x-actor-id', actorId);
  headers.set('x-actor-type', 'service');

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
