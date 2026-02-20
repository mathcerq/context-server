async function safeJson(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

async function mcpCall(path, payload, role) {
  const response = await fetch(`/api/mcp/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-role': role
    },
    body: JSON.stringify(payload)
  });
  const body = await safeJson(response);
  if (!response.ok) throw new Error(body.message || `${path} failed`);
  return body;
}

export function getCustomerContext(cpf, role) {
  return mcpCall('mcp/getCustomerContext', { cpf }, role);
}

export function getLifecycleStage(cpf, role) {
  return mcpCall('mcp/getLifecycleStage', { cpf }, role);
}

export function getRiskScore(cpf, role) {
  return mcpCall('mcp/getRiskScore', { cpf }, role);
}

export function recommendNextBestAction(cpf, role) {
  return mcpCall('mcp/recommendNextBestAction', { cpf }, role);
}
