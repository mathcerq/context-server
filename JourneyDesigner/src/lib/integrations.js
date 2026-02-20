import dotenv from 'dotenv';

dotenv.config();

const capabilityRegistryBaseUrl = process.env.CAPABILITY_REGISTRY_BASE_URL || 'http://localhost:4200';
const contextServerBaseUrl = process.env.CONTEXT_SERVER_BASE_URL || 'http://localhost:4000';

function headers(role = 'admin') {
  return {
    'Content-Type': 'application/json',
    'x-role': role,
    'x-actor-id': 'journey-designer',
    'x-actor-type': 'service'
  };
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  const raw = await response.text();
  let body;
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    body = { raw };
  }
  return { status: response.status, body };
}

export async function listCapabilities(role = 'admin', search = '') {
  const query = search ? `?search=${encodeURIComponent(search)}&page=1&pageSize=100` : '?page=1&pageSize=100';
  return fetchJson(`${capabilityRegistryBaseUrl}/capabilities${query}`, { headers: headers(role) });
}

export async function capabilityExists(capabilityKey, role = 'admin') {
  const result = await fetchJson(`${capabilityRegistryBaseUrl}/capabilities/${encodeURIComponent(capabilityKey)}`, { headers: headers(role) });
  return result.status === 200;
}

export async function resolveCapabilityVersion(capabilityKey, selector = 'active', role = 'admin') {
  const versions = await fetchJson(
    `${capabilityRegistryBaseUrl}/capabilities/${encodeURIComponent(capabilityKey)}/versions`,
    { headers: headers(role) }
  );

  if (versions.status !== 200 || !Array.isArray(versions.body.items) || versions.body.items.length === 0) {
    return null;
  }

  if (selector === 'active') {
    const active = versions.body.items.find((v) => v.status === 'ACTIVE');
    return active ? active.version : versions.body.items[0].version;
  }

  if (selector.startsWith('pinned:')) {
    return selector.slice('pinned:'.length);
  }

  return versions.body.items[0].version;
}

export async function loadContext(context, role = 'admin') {
  if (context && context.cpf) {
    const response = await fetchJson(`${contextServerBaseUrl}/context/${encodeURIComponent(context.cpf)}`, {
      headers: headers(role)
    });
    if (response.status === 200) {
      return response.body;
    }
  }
  return context || {};
}
