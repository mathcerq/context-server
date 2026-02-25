import { getByPath } from './jsonpath.js';

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return [];
  return [value];
}

export function evalCondition(condition, context = {}) {
  if (!condition) return true;
  if (typeof condition !== 'object') return true;
  if (Object.keys(condition).length === 0) return true;

  const op = (condition.op || 'EQ').toUpperCase();

  // Compound conditions: AND / OR / NOT
  if (op === 'AND' && Array.isArray(condition.conditions)) {
    return condition.conditions.every(c => evalCondition(c, context));
  }
  if (op === 'OR' && Array.isArray(condition.conditions)) {
    return condition.conditions.some(c => evalCondition(c, context));
  }
  if (op === 'NOT' && condition.condition) {
    return !evalCondition(condition.condition, context);
  }

  const left = typeof condition.left === 'string' && condition.left.startsWith('$.')
    ? getByPath(context, condition.left)
    : condition.left;
  const right = typeof condition.right === 'string' && condition.right.startsWith('$.')
    ? getByPath(context, condition.right)
    : condition.right;

  switch (op) {
    case 'EQ': return left === right;
    case 'NEQ': return left !== right;
    case 'GT': return Number(left) > Number(right);
    case 'GTE': return Number(left) >= Number(right);
    case 'LT': return Number(left) < Number(right);
    case 'LTE': return Number(left) <= Number(right);
    case 'IN': return toArray(right).includes(left);
    case 'NOT_IN': return !toArray(right).includes(left);
    case 'CONTAINS': return toArray(left).includes(right);
    case 'EXISTS': return left !== undefined && left !== null;
    case 'NOT_EXISTS': return left === undefined || left === null;
    default: return false;
  }
}
