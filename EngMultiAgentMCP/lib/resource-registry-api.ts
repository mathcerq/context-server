const RESOURCE_BASE = '/api/proxy/resource';

type RoleHeader = 'operator' | 'ops_lead' | 'tech_lead' | 'admin' | 'auditor';

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  role?: RoleHeader;
  tenant?: string;
  body?: Record<string, unknown>;
};

async function parseJson(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

async function request(path: string, options: RequestOptions = {}) {
  const headers: Record<string, string> = {
    'x-role': options.role || 'admin'
  };

  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.tenant) {
    headers['x-tenant'] = options.tenant;
  }

  const response = await fetch(`${RESOURCE_BASE}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: 'no-store'
  });

  const payload = await parseJson(response);
  if (!response.ok) {
    const detail = payload.error ? `${payload.message}: ${payload.error}` : (payload.message || `Request failed: ${path}`);
    throw new Error(detail);
  }

  return payload;
}

export function listResources(filters: { q?: string; type?: string; owner?: string; tag?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.q) query.set('q', filters.q);
  if (filters.type) query.set('type', filters.type);
  if (filters.owner) query.set('owner', filters.owner);
  if (filters.tag) query.set('tag', filters.tag);
  const suffix = query.size ? `?${query.toString()}` : '';
  return request(`/api/resources${suffix}`);
}

export function createResource(payload: Record<string, unknown>) {
  return request('/api/resources', { method: 'POST', body: payload, role: 'admin' });
}

export function getResource(resourceKey: string) {
  return request(`/api/resources/${encodeURIComponent(resourceKey)}`);
}

export function updateResource(resourceKey: string, payload: Record<string, unknown>) {
  return request(`/api/resources/${encodeURIComponent(resourceKey)}`, { method: 'PUT', body: payload, role: 'admin' });
}

export function listResourceVersions(resourceKey: string, filters: { env?: string; status?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.env) query.set('env', filters.env);
  if (filters.status) query.set('status', filters.status);
  const suffix = query.size ? `?${query.toString()}` : '';
  return request(`/api/resources/${encodeURIComponent(resourceKey)}/versions${suffix}`);
}

export function createResourceVersion(resourceKey: string, payload: Record<string, unknown>) {
  return request(`/api/resources/${encodeURIComponent(resourceKey)}/versions`, { method: 'POST', body: payload, role: 'admin' });
}

export function getResourceVersion(resourceKey: string, versionId: string) {
  return request(`/api/resources/${encodeURIComponent(resourceKey)}/versions/${encodeURIComponent(versionId)}`);
}

export function updateResourceVersion(resourceKey: string, versionId: string, payload: Record<string, unknown>) {
  return request(`/api/resources/${encodeURIComponent(resourceKey)}/versions/${encodeURIComponent(versionId)}`, {
    method: 'PUT',
    body: payload,
    role: 'admin'
  });
}

export function validateResourceVersion(resourceKey: string, versionId: string) {
  return request(`/api/resources/${encodeURIComponent(resourceKey)}/versions/${encodeURIComponent(versionId)}/validate`, {
    method: 'POST',
    role: 'admin'
  });
}

export function publishResourceVersion(resourceKey: string, versionId: string) {
  return request(`/api/resources/${encodeURIComponent(resourceKey)}/versions/${encodeURIComponent(versionId)}/publish`, {
    method: 'POST',
    role: 'admin'
  });
}

export function disableResource(resourceKey: string) {
  return request(`/api/resources/${encodeURIComponent(resourceKey)}/disable`, { method: 'POST', role: 'admin' });
}

export function listBindings(filters: { capabilityKey?: string; env?: string; resourceKey?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.capabilityKey) query.set('capabilityKey', filters.capabilityKey);
  if (filters.env) query.set('env', filters.env);
  if (filters.resourceKey) query.set('resourceKey', filters.resourceKey);
  const suffix = query.size ? `?${query.toString()}` : '';
  return request(`/api/bindings${suffix}`);
}

export function createBinding(payload: Record<string, unknown>) {
  return request('/api/bindings', { method: 'POST', body: payload, role: 'admin' });
}

export function deleteBinding(bindingId: string) {
  return request(`/api/bindings/${encodeURIComponent(bindingId)}`, { method: 'DELETE', role: 'admin' });
}

export function resolveBindings(payload: Record<string, unknown>) {
  return request('/api/resolve', { method: 'POST', body: payload });
}

export function listResourceAudit(filters: { from?: string; to?: string; resourceKey?: string; eventType?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.from) query.set('from', filters.from);
  if (filters.to) query.set('to', filters.to);
  if (filters.resourceKey) query.set('resourceKey', filters.resourceKey);
  if (filters.eventType) query.set('eventType', filters.eventType);
  const suffix = query.size ? `?${query.toString()}` : '';
  return request(`/api/audit${suffix}`);
}
