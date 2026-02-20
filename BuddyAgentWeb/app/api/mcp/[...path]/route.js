const BFF_BASE = process.env.BFF_INTERNAL_BASE_URL || 'http://bff:5000';

function buildTarget(path, search = '') {
  return `${BFF_BASE}/${path.join('/')}${search}`;
}

export async function POST(request, { params }) {
  const target = buildTarget(params.path || [], request.nextUrl.search);
  const role = request.headers.get('x-role') || 'AGENT';
  const body = await request.text();

  try {
    const upstream = await fetch(target, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-role': role
      },
      body,
      cache: 'no-store'
    });
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { 'content-type': upstream.headers.get('content-type') || 'application/json' }
    });
  } catch (error) {
    return Response.json({ message: 'MCP proxy failed', error: error.message }, { status: 502 });
  }
}
