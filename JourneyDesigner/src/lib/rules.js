import { getByPath } from './jsonpath.js';

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return [];
  return [value];
}

export function evalCondition(condition, context = {}) {
  if (!condition) return true;

  const left = typeof condition.left === 'string' && condition.left.startsWith('$.')
    ? getByPath(context, condition.left)
    : condition.left;
  const right = typeof condition.right === 'string' && condition.right.startsWith('$.')
    ? getByPath(context, condition.right)
    : condition.right;

  switch ((condition.op || 'EQ').toUpperCase()) {
    case 'EQ': return left === right;
    case 'NEQ': return left !== right;
    case 'GT': return Number(left) > Number(right);
    case 'GTE': return Number(left) >= Number(right);
    case 'LT': return Number(left) < Number(right);
    case 'LTE': return Number(left) <= Number(right);
    case 'IN': return toArray(right).includes(left);
    case 'NOT_IN': return !toArray(right).includes(left);
    case 'CONTAINS': return toArray(left).includes(right);
    default: return false;
  }
}
