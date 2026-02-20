const readRoles = new Set(['operator', 'ops_lead', 'tech_lead', 'admin', 'auditor']);
const writeRoles = new Set(['admin', 'tech_lead']);

export function getRole(req) {
  return String(req.header('x-role') || 'operator').toLowerCase();
}

export function ensureRead(req, res, next) {
  const role = getRole(req);
  if (!readRoles.has(role)) {
    return res.status(403).json({ message: 'Role not allowed for read operations', role });
  }
  req.actorRole = role;
  return next();
}

export function ensureWrite(req, res, next) {
  const role = getRole(req);
  if (!writeRoles.has(role)) {
    return res.status(403).json({ message: 'Role not allowed for write operations', role });
  }
  req.actorRole = role;
  return next();
}

export function actorId(req) {
  return String(req.header('x-actor-id') || 'resource-registry-client');
}
