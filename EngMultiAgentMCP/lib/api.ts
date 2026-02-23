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


export async function fetchAssistants() {
  return request(`${API_PROXY}/context/api/assistants`);
}

export async function fetchTools() {
  return request(`${API_PROXY}/context/api/tools`);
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

export async function deprecateJourneyVersion(journeyId: string, versionId: string) {
  const res = await fetch(`${API_PROXY}/journey/api/journeys/${journeyId}/versions/${versionId}/deprecate`, {
    method: 'POST',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Deprecate failed');
  return body;
}

export async function fetchCapabilityCatalog() {
  return request(`${API_PROXY}/registry/capabilities?page=1&pageSize=200`);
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

/* ─── MCP V2: Journey-Driven with Dynamic UI ─────────────────────────────── */

export async function createMcpSessionV2(appId: string, payload: { customer_cpf?: string; channel?: string; product_key?: string }) {
  const res = await fetch(`${API_PROXY}/context/api/v2/mcp-apps/${appId}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to create V2 session');
  return body;
}

export async function sendMcpMessageV2(appId: string, sessionId: string, payload: { message: string; customerCpf?: string }) {
  const res = await fetch(`${API_PROXY}/context/api/v2/mcp-apps/${appId}/sessions/${sessionId}/message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'V2 message failed');
  return body;
}

export async function executeMcpActionV2(appId: string, sessionId: string, actionKey: string, payload?: { input?: Record<string, unknown> }) {
  const res = await fetch(`${API_PROXY}/context/api/v2/mcp-apps/${appId}/sessions/${sessionId}/actions/${encodeURIComponent(actionKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload || {}),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'V2 action failed');
  return body;
}

export async function fetchMcpSessionStateV2(appId: string, sessionId: string) {
  return request(`${API_PROXY}/context/api/v2/mcp-apps/${appId}/sessions/${sessionId}/state`);
}

/* ─── Memory Layer ────────────────────────────────────────────────────────── */

export async function fetchSessionMemory(appId: string, sessionId: string) {
  return request(`${API_PROXY}/context/api/mcp/apps/${appId}/sessions/${sessionId}/memory`);
}

export async function fetchCustomerMemory(cpf: string) {
  return request(`${API_PROXY}/context/api/mcp/customers/${encodeURIComponent(cpf)}/memory`);
}

/* ─── UI Component Registry ──────────────────────────────────────────────── */

export async function fetchUIComponents(params?: { domain?: string; category?: string; q?: string }) {
  const qs = new URLSearchParams();
  if (params?.domain) qs.set('domain', params.domain);
  if (params?.category) qs.set('category', params.category);
  if (params?.q) qs.set('q', params.q);
  const search = qs.toString() ? `?${qs.toString()}` : '';
  return request(`${API_PROXY}/uicomponents/api/components${search}`);
}

export async function fetchUIComponent(componentId: string) {
  const [component, versions] = await Promise.all([
    request(`${API_PROXY}/uicomponents/api/components/${componentId}`),
    request(`${API_PROXY}/uicomponents/api/components/${componentId}/versions`),
  ]);
  return { component, versions: versions.items || [] };
}

export async function createUIComponent(payload: {
  componentCode: string; name: string; category?: string;
  domain: string; ownerTeam: string; description?: string; tags?: string[];
  capabilityKey?: string;
}) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to create UI component');
  return body;
}

export async function updateUIComponent(componentId: string, payload: Record<string, unknown>) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to update UI component');
  return body;
}

export async function deleteUIComponent(componentId: string) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}`, {
    method: 'DELETE',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to delete UI component');
  return body;
}

export async function createUIComponentVersion(componentId: string, payload?: {
  schemaJson?: object; uiContractJson?: object; notes?: string;
}) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}/versions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload || {}),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to create version');
  return body;
}

export async function fetchUIComponentVersion(componentId: string, versionId: string) {
  return request(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}`);
}

export async function updateUIComponentVersion(componentId: string, versionId: string, payload: Record<string, unknown>) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to update version');
  return body;
}

export async function publishUIComponentVersion(componentId: string, versionId: string) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}/publish`, {
    method: 'POST',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Publish failed');
  return body;
}

export async function deprecateUIComponentVersion(componentId: string, versionId: string) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}/deprecate`, {
    method: 'POST',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Deprecate failed');
  return body;
}

export async function fetchUIComponentActions(componentId: string, versionId: string) {
  return request(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}/actions`);
}

export async function addUIComponentAction(componentId: string, versionId: string, payload: {
  actionKey: string; label: string; capabilityKey: string;
  inputSchemaJson?: object; confirmationRequired?: boolean; displayOrder?: number; style?: string;
}) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}/actions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to add action');
  return body;
}

export async function deleteUIComponentAction(componentId: string, versionId: string, actionId: string) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}/actions/${actionId}`, {
    method: 'DELETE',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to delete action');
  return body;
}

export async function fetchUIComponentBindings(componentId: string, versionId: string) {
  return request(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}/bindings`);
}

export async function addUIComponentBinding(componentId: string, versionId: string, payload: {
  tenantId?: string; domainCode?: string; productKey?: string;
  journeyCode?: string; stageCode?: string; capabilityCode?: string; priority?: number;
}) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}/bindings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify(payload),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to add binding');
  return body;
}

export async function deleteUIComponentBinding(bindingId: string) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/bindings/${bindingId}`, {
    method: 'DELETE',
    headers: { 'x-role': 'admin', 'x-actor-id': 'governance-console' },
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Failed to delete binding');
  return body;
}

export async function resolveUIComponent(params: {
  tenant_id?: string; domain_code?: string; product_key?: string;
  journey_code?: string; stage_code?: string; capability_code?: string;
}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
  return request(`${API_PROXY}/uicomponents/api/ui/resolve?${qs.toString()}`);
}

export async function autoSaveUIComponentDraft(componentId: string, versionId: string, draftDataJson: object) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}/draft`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify({ draftDataJson }),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Auto-save failed');
  return body;
}

export async function simulateUIComponent(params: {
  schema_json: object; contract_json?: object; llm_resource_key: string; context?: string;
}) {
  const res = await fetch(`${API_PROXY}/context/api/ui-components/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Simulation failed');
  return body;
}

export async function previewUIComponent(componentId: string, versionId: string, mockPayload: object) {
  const res = await fetch(`${API_PROXY}/uicomponents/api/components/${componentId}/versions/${versionId}/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'governance-console' },
    body: JSON.stringify({ mockPayload }),
  });
  const body = await parseJson(res);
  if (!res.ok) throw new Error(body.message || 'Preview failed');
  return body;
}

/* ─── Governance Plans (stub — no backend yet) ─────────────────────────────── */

export async function fetchPlans() {
  return { items: [] };
}

export async function fetchPlan(planId: string) {
  return { plan: { id: planId, plan_id: planId, name: 'N/A', status: 'DRAFT', intent: '', requested_role: '', correlation_id: '' } as any, steps: [] };
}
