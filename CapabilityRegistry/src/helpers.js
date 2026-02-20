export function parsePagination(query) {
  const page = Math.max(1, Number(query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize || 20)));
  const offset = (page - 1) * pageSize;
  return { page, pageSize, offset };
}

export function headerActor(req) {
  return {
    actorType: req.header('x-actor-type') === 'service' ? 'service' : 'user',
    actorId: req.header('x-actor-id') || 'anonymous'
  };
}

export function headerRole(req) {
  return (req.header('x-role') || 'agent').toLowerCase();
}

export function maskByPolicy(payload, policyBundle) {
  if (!payload || typeof payload !== 'object') return payload;
  const masking = policyBundle?.masking;
  if (!masking || !Array.isArray(masking.mask_fields)) return payload;

  const clone = structuredClone(payload);
  for (const field of masking.mask_fields) {
    if (clone[field] && typeof clone[field] === 'string') {
      clone[field] = clone[field].length > 5 ? `${'*'.repeat(clone[field].length - 5)}${clone[field].slice(-5)}` : '*****';
    }
  }
  return clone;
}
