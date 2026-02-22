const API_PROXY = '/api/proxy';

async function parseJson(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

async function request(url: string) {
  const res = await fetch(url, { cache: 'no-store' });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || `Request failed: ${url}`);
  return body;
}


export async function fetchCapabilities() {
  return request(`${API_PROXY}/registry/capabilities?page=1&pageSize=100`);
}

export async function fetchCapability(capabilityKey: string) {
  const [capability, versions] = await Promise.all([
    request(`${API_PROXY}/registry/capabilities/${encodeURIComponent(capabilityKey)}`),
    request(`${API_PROXY}/registry/capabilities/${encodeURIComponent(capabilityKey)}/versions`)
  ]);
  return { capability, versions: versions.items || [] };
}

export async function fetchCapabilityExecutions() {
  return request(`${API_PROXY}/registry/executions?page=1&pageSize=100`);
}

export async function fetchCapabilityExecution(executionId: string) {
  return request(`${API_PROXY}/registry/executions/${executionId}`);
}

export async function fetchJourneys() {
  return request(`${API_PROXY}/journey/api/journeys`);
}

export async function fetchJourney(journeyId: string) {
  const [journey, versions] = await Promise.all([
    request(`${API_PROXY}/journey/api/journeys/${journeyId}`),
    request(`${API_PROXY}/journey/api/journeys/${journeyId}/versions`)
  ]);
  return { journey, versions: versions.items || [] };
}

export async function fetchJourneyVersion(journeyId: string, versionId: string) {
  return request(`${API_PROXY}/journey/api/journeys/${journeyId}/versions/${versionId}`);
}

export async function simulateJourney(payload: Record<string, unknown>) {
  const res = await fetch(`${API_PROXY}/journey/api/journey/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload)
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Simulation failed');
  return body;
}

export async function fetchRegistryAudit() {
  return request(`${API_PROXY}/registry/audit?page=1&pageSize=100`);
}

/* ─── Journey CRUD ─────────────────────────────────────────────────────────── */

export async function createJourney(payload: { name: string; domain: string; product_key: string; owner_team: string; description?: string; assistant_id?: string }) {
  const mapped = {
    name: payload.name,
    domain: payload.domain,
    productKey: payload.product_key,
    ownerTeam: payload.owner_team,
    description: payload.description || '',
    assistantId: payload.assistant_id || undefined,
  };
  const res = await fetch(`${API_PROXY}/journey/api/journeys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(mapped),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to create journey');
  return body;
}

export async function updateJourney(journeyId: string, payload: Record<string, unknown>) {
  const res = await fetch(`${API_PROXY}/journey/api/journeys/${journeyId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to update journey');
  return body;
}

export async function deleteJourney(journeyId: string) {
  const res = await fetch(`${API_PROXY}/journey/api/journeys/${journeyId}`, {
    method: 'DELETE',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to delete journey');
  return body;
}

export async function createJourneyVersion(journeyId: string, graphJson: object) {
  // Fetch existing versions to auto-calculate next version number
  const existing = await request(`${API_PROXY}/journey/api/journeys/${journeyId}/versions`);
  const versions = existing.items || [];
  const maxVersion = versions.reduce((max: number, v: any) => Math.max(max, Number(v.version) || 0), 0);
  const nextVersion = maxVersion + 1;

  const res = await fetch(`${API_PROXY}/journey/api/journeys/${journeyId}/versions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify({ version: nextVersion, graphJson }),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to create version');
  return body;
}

export async function updateJourneyVersion(journeyId: string, versionId: string, graphJson: object) {
  const res = await fetch(`${API_PROXY}/journey/api/journeys/${journeyId}/versions/${versionId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify({ graphJson }),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to update version');
  return body;
}

export async function validateJourneyVersion(journeyId: string, versionId: string) {
  const res = await fetch(`${API_PROXY}/journey/api/journeys/${journeyId}/versions/${versionId}/validate`, {
    method: 'POST',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Validation failed');
  return body;
}

export async function publishJourneyVersion(journeyId: string, versionId: string) {
  const res = await fetch(`${API_PROXY}/journey/api/journeys/${journeyId}/versions/${versionId}/publish`, {
    method: 'POST',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Publish failed');
  return body;
}

export async function fetchCapabilityCatalog() {
  return request(`${API_PROXY}/registry/capabilities?page=1&pageSize=200&status=ACTIVE`);
}

/* ─── Journey AI Generation ───────────────────────────────────────────────── */

export async function generateJourneyWithAI(payload: {
  domain: string;
  productKey: string;
  capabilities: { capability_key: string; display_name: string; description: string }[];
  useCase: string;
  llmResourceKey: string;
  journeyName?: string;
}) {
  const res = await fetch(`${API_PROXY}/context/api/journeys/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to generate journey');
  return body;
}

/* ─── MCP Apps ─────────────────────────────────────────────────────────────── */

export async function fetchMcpApps() {
  return request(`${API_PROXY}/context/api/mcp/apps`);
}

export async function fetchMcpApp(appId: string) {
  return request(`${API_PROXY}/context/api/mcp/apps/${appId}`);
}

export async function createMcpApp(payload: { name: string; domain: string; product_key: string; llm_resource_key: string; description?: string; system_prompt?: string }) {
  const res = await fetch(`${API_PROXY}/context/api/mcp/apps`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to create MCP app');
  return body;
}

export async function updateMcpApp(appId: string, payload: Record<string, unknown>) {
  const res = await fetch(`${API_PROXY}/context/api/mcp/apps/${appId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to update MCP app');
  return body;
}

export async function deleteMcpApp(appId: string) {
  const res = await fetch(`${API_PROXY}/context/api/mcp/apps/${appId}`, {
    method: 'DELETE',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to delete MCP app');
  return body;
}

export async function fetchMcpSessions(appId: string) {
  return request(`${API_PROXY}/context/api/mcp/apps/${appId}/sessions`);
}

export async function createMcpSession(appId: string, customerCpf?: string) {
  const res = await fetch(`${API_PROXY}/context/api/mcp/apps/${appId}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify({ customer_cpf: customerCpf }),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to create session');
  return body;
}

export async function fetchMcpSession(appId: string, sessionId: string) {
  return request(`${API_PROXY}/context/api/mcp/apps/${appId}/sessions/${sessionId}`);
}

export async function processMcpMessage(appId: string, payload: { message: string; sessionId?: string; customerCpf?: string }) {
  const res = await fetch(`${API_PROXY}/context/api/mcp/apps/${appId}/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'MCP processing failed');
  return body;
}

export async function executeMcpAction(appId: string, sessionId: string, payload: { capabilityKey: string; input?: Record<string, unknown> }) {
  const res = await fetch(`${API_PROXY}/context/api/mcp/apps/${appId}/sessions/${sessionId}/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Action execution failed');
  return body;
}

export async function fetchLlmResources() {
  return request(`${API_PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`);
}

/* ─── Memory Layer ────────────────────────────────────────────────────────── */

export async function fetchSessionMemory(appId: string, sessionId: string) {
  return request(`${API_PROXY}/context/api/mcp/apps/${appId}/sessions/${sessionId}/memory`);
}

export async function fetchCustomerMemory(cpf: string) {
  return request(`${API_PROXY}/context/api/mcp/customers/${encodeURIComponent(cpf)}/memory`);
}
