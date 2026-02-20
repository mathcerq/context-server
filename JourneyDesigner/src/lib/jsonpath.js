export function getByPath(source, path) {
  if (!path || typeof path !== 'string') return undefined;
  const normalized = path.replace(/^\$\./, '');
  if (!normalized) return source;

  return normalized.split('.').reduce((acc, key) => {
    if (acc === null || acc === undefined) return undefined;
    return acc[key];
  }, source);
}

export function setByPath(target, path, value) {
  const normalized = path.replace(/^\$\./, '').replace(/^input\./, '');
  const parts = normalized.split('.');

  let cursor = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    if (!cursor[key] || typeof cursor[key] !== 'object') {
      cursor[key] = {};
    }
    cursor = cursor[key];
  }

  cursor[parts[parts.length - 1]] = value;
  return target;
}
