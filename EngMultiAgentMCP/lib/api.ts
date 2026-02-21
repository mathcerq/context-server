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

export async function fetchPlans() {
  return request(`${API_PROXY}/orchestrator/plans?page=1&pageSize=50`);
}

export async function fetchPlan(planId: string) {
  const [plan, steps] = await Promise.all([
    request(`${API_PROXY}/orchestrator/plans/${planId}`),
    request(`${API_PROXY}/orchestrator/plans/${planId}/steps`)
  ]);
  return { plan, steps: steps.items || [] };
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

export async function createJourney(payload: { name: string; domain: string; product_key: string; owner_team: string; description?: string }) {
  const res = await fetch(`${API_PROXY}/journey/api/journeys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to create journey');
  return body;
}

export async function createJourneyVersion(journeyId: string, graphJson: object) {
  const res = await fetch(`${API_PROXY}/journey/api/journeys/${journeyId}/versions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify({ graph_json: graphJson }),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to create version');
  return body;
}

export async function updateJourneyVersion(journeyId: string, versionId: string, graphJson: object) {
  const res = await fetch(`${API_PROXY}/journey/api/journeys/${journeyId}/versions/${versionId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify({ graph_json: graphJson }),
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
