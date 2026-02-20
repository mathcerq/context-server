async function safeJson(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

async function request(path, options = {}) {
  const response = await fetch(`/api/orchestrator${path}`, {
    cache: 'no-store',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    }
  });
  const body = await safeJson(response);
  if (!response.ok) throw new Error(body.message || `Request failed: ${path}`);
  return body;
}

export function fetchPlans(params = {}) {
  const query = new URLSearchParams({
    page: String(params.page || 1),
    pageSize: String(params.pageSize || 50),
    ...(params.status ? { status: params.status } : {}),
    ...(params.intent ? { intent: params.intent } : {})
  });
  return request(`/plans?${query.toString()}`);
}

export function fetchPlan(planId) {
  return request(`/plans/${planId}`);
}

export function fetchPlanSteps(planId) {
  return request(`/plans/${planId}/steps`);
}

export function retryPlan(planId) {
  return request(`/plans/${planId}/retry`, { method: 'POST' });
}

export function orchestrate(payload) {
  return request('/orchestrate', { method: 'POST', body: JSON.stringify(payload) });
}
