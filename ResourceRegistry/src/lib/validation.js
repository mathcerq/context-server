const endpointRequiredTypes = new Set(['HTTP_API', 'WEBHOOK', 'SERVICE', 'LLM_PROVIDER']);

export function validateVersionPayload(payload, resourceType) {
  const errors = [];

  const authType = payload.authType || 'NONE';
  const timeout = Number(payload.timeoutMs ?? 3000);

  if (endpointRequiredTypes.has(resourceType) && !payload.endpointUrl) {
    errors.push(`endpointUrl is required for resource type ${resourceType}`);
  }

  if (authType !== 'NONE' && !payload.authRef) {
    errors.push('authRef is required when authType is not NONE');
  }

  if (!Number.isFinite(timeout) || timeout < 0) {
    errors.push('timeoutMs must be a positive number');
  }

  for (const [field, key] of [
    ['retry', 'retry must be an object'],
    ['circuitBreaker', 'circuitBreaker must be an object'],
    ['rateLimit', 'rateLimit must be an object'],
    ['healthcheck', 'healthcheck must be an object'],
    ['costModel', 'costModel must be an object'],
    ['compliance', 'compliance must be an object'],
    ['observability', 'observability must be an object'],
    ['connection', 'connection must be an object']
  ]) {
    const value = payload[field];
    if (value !== undefined && (typeof value !== 'object' || value === null || Array.isArray(value))) {
      errors.push(key);
    }
  }

  if (payload.healthcheck?.enabled === true) {
    const hc = payload.healthcheck;
    if (!hc.type || !hc.intervalSec) {
      errors.push('healthcheck enabled requires type and intervalSec');
    }
  }

  return errors;
}

export function parseSelector(selector) {
  const normalized = String(selector || 'active');
  if (normalized === 'active') return { mode: 'active', version: null };
  if (normalized.startsWith('pinned:')) return { mode: 'pinned', version: normalized.slice('pinned:'.length) };
  return { mode: 'invalid', version: null };
}
