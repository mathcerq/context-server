const INTERNAL_API_BASE = process.env.JOURNEY_API_INTERNAL || 'http://journey-designer:4400/api';
const BROWSER_API_BASE = '/api/journey';

function getApiBase() {
  return typeof window === 'undefined' ? INTERNAL_API_BASE : BROWSER_API_BASE;
}

async function safeJson(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

export async function apiGet(path) {
  const response = await fetch(`${getApiBase()}${path}`, {
    cache: 'no-store',
    headers: {
      'x-role': 'admin',
      'x-actor-id': 'journey-designer-web'
    }
  });
  const body = await safeJson(response);
  if (!response.ok) throw new Error(body.message || `GET ${path} failed`);
  return body;
}

export async function apiPost(path, payload = {}) {
  const response = await fetch(`${getApiBase()}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-role': 'admin',
      'x-actor-id': 'journey-designer-web'
    },
    body: JSON.stringify(payload)
  });
  const body = await safeJson(response);
  if (!response.ok) throw new Error(body.message || `POST ${path} failed`);
  return body;
}

export async function apiPut(path, payload = {}) {
  const response = await fetch(`${getApiBase()}${path}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'x-role': 'admin',
      'x-actor-id': 'journey-designer-web'
    },
    body: JSON.stringify(payload)
  });
  const body = await safeJson(response);
  if (!response.ok) throw new Error(body.message || `PUT ${path} failed`);
  return body;
}
