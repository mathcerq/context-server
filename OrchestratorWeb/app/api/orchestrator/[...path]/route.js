const ORCH_BASE = process.env.ORCH_INTERNAL_BASE_URL || 'http://orchestrator:4300';

function buildUrl(path, search = '') {
  return `${ORCH_BASE}/${path.join('/')}${search}`;
}

async function handleProxy(request, params) {
  const target = buildUrl(params.path || [], request.nextUrl.search);

  const headers = new Headers();
  const type = request.headers.get('content-type');
  if (type) headers.set('content-type', type);

  let body;
  if (!['GET', 'HEAD'].includes(request.method)) {
    body = await request.text();
  }

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      cache: 'no-store'
    });

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { 'content-type': upstream.headers.get('content-type') || 'application/json' }
    });
  } catch (error) {
    return Response.json({ message: 'Proxy request failed', error: error.message }, { status: 502 });
  }
}

export async function GET(request, { params }) {
  return handleProxy(request, params);
}

export async function POST(request, { params }) {
  return handleProxy(request, params);
}
