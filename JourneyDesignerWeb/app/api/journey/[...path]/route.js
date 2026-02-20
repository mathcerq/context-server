import { NextResponse } from 'next/server';

const INTERNAL_BASE = process.env.JOURNEY_API_INTERNAL || process.env.NEXT_PUBLIC_JOURNEY_API || 'http://journey-designer:4400/api';

function buildTargetUrl(pathParts, requestUrl) {
  const path = Array.isArray(pathParts) ? pathParts.join('/') : '';
  const incoming = new URL(requestUrl);
  const query = incoming.search || '';
  return `${INTERNAL_BASE}/${path}${query}`;
}

async function proxy(request, context) {
  const targetUrl = buildTargetUrl(context?.params?.path, request.url);

  const headers = {
    'Content-Type': request.headers.get('content-type') || 'application/json',
    'x-role': request.headers.get('x-role') || 'admin',
    'x-actor-id': request.headers.get('x-actor-id') || 'journey-designer-web'
  };

  const init = {
    method: request.method,
    headers,
    cache: 'no-store'
  };

  if (!['GET', 'HEAD'].includes(request.method)) {
    init.body = await request.text();
  }

  const upstream = await fetch(targetUrl, init);
  const text = await upstream.text();

  return new NextResponse(text, {
    status: upstream.status,
    headers: {
      'Content-Type': upstream.headers.get('content-type') || 'application/json'
    }
  });
}

export async function GET(request, context) {
  return proxy(request, context);
}

export async function POST(request, context) {
  return proxy(request, context);
}

export async function PUT(request, context) {
  return proxy(request, context);
}

