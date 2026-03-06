const A2A_BASE = '/api/proxy/a2a';

async function request(path: string) {
  const response = await fetch(`${A2A_BASE}${path}`, { cache: 'no-store' });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || `Request failed: ${path}`);
  }
  return payload;
}

export function listAgents() {
  return request('/api/agents');
}

export function getAgentCard(domainCode: string) {
  return request(`/api/agents/${encodeURIComponent(domainCode)}/card`);
}

export function listTasks(filters: { domain?: string; status?: string; limit?: number; offset?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.domain) query.set('domain', filters.domain);
  if (filters.status) query.set('status', filters.status);
  if (filters.limit) query.set('limit', String(filters.limit));
  if (filters.offset) query.set('offset', String(filters.offset));
  const suffix = query.size ? `?${query.toString()}` : '';
  return request(`/api/tasks${suffix}`);
}

export function getTask(taskId: string) {
  return request(`/api/tasks/${encodeURIComponent(taskId)}`);
}

export function getStats() {
  return request('/api/stats');
}

export async function testAgent(domainCode: string, message: string) {
  const response = await fetch(`${A2A_BASE}/api/test-agent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domainCode, message }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || `Test failed: ${response.status}`);
  }
  return payload;
}
