const ORCH = process.env.NEXT_PUBLIC_ORCH || 'http://localhost:4300';
const REGISTRY = process.env.NEXT_PUBLIC_REGISTRY || 'http://localhost:4200';
const JOURNEY = process.env.NEXT_PUBLIC_JOURNEY || 'http://localhost:4400';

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
  return request(`${ORCH}/plans?page=1&pageSize=50`);
}

export async function fetchPlan(planId: string) {
  const [plan, steps] = await Promise.all([
    request(`${ORCH}/plans/${planId}`),
    request(`${ORCH}/plans/${planId}/steps`)
  ]);
  return { plan, steps: steps.items || [] };
}

export async function fetchCapabilities() {
  return request(`${REGISTRY}/capabilities?page=1&pageSize=100`);
}

export async function fetchCapability(capabilityKey: string) {
  const [capability, versions] = await Promise.all([
    request(`${REGISTRY}/capabilities/${encodeURIComponent(capabilityKey)}`),
    request(`${REGISTRY}/capabilities/${encodeURIComponent(capabilityKey)}/versions`)
  ]);
  return { capability, versions: versions.items || [] };
}

export async function fetchCapabilityExecutions() {
  return request(`${REGISTRY}/executions?page=1&pageSize=100`);
}

export async function fetchCapabilityExecution(executionId: string) {
  return request(`${REGISTRY}/executions/${executionId}`);
}

export async function fetchJourneys() {
  return request(`${JOURNEY}/api/journeys`);
}

export async function fetchJourney(journeyId: string) {
  const [journey, versions] = await Promise.all([
    request(`${JOURNEY}/api/journeys/${journeyId}`),
    request(`${JOURNEY}/api/journeys/${journeyId}/versions`)
  ]);
  return { journey, versions: versions.items || [] };
}

export async function fetchJourneyVersion(journeyId: string, versionId: string) {
  return request(`${JOURNEY}/api/journeys/${journeyId}/versions/${versionId}`);
}

export async function simulateJourney(payload: Record<string, unknown>) {
  const res = await fetch(`${JOURNEY}/api/journey/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload)
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Simulation failed');
  return body;
}

export async function fetchRegistryAudit() {
  return request(`${REGISTRY}/audit?page=1&pageSize=100`);
}
