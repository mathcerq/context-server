/**
 * jsonrpc.js
 *
 * JSON-RPC 2.0 router for the A2A protocol.
 * Dispatches incoming JSON-RPC requests to the appropriate handler.
 */

// Standard JSON-RPC 2.0 error codes
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;

// A2A-specific error codes (application-defined, >= -32000)
const TASK_NOT_FOUND = -32001;
const TASK_NOT_CANCELABLE = -32002;
const PUSH_NOT_SUPPORTED = -32003;
const UNSUPPORTED_OPERATION = -32004;
const CONTENT_TYPE_NOT_SUPPORTED = -32005;

export const A2A_ERRORS = {
  PARSE_ERROR,
  INVALID_REQUEST,
  METHOD_NOT_FOUND,
  INVALID_PARAMS,
  INTERNAL_ERROR,
  TASK_NOT_FOUND,
  TASK_NOT_CANCELABLE,
  PUSH_NOT_SUPPORTED,
  UNSUPPORTED_OPERATION,
  CONTENT_TYPE_NOT_SUPPORTED
};

/**
 * Create a JSON-RPC success response.
 */
export function rpcSuccess(id, result) {
  return { jsonrpc: '2.0', id, result };
}

/**
 * Create a JSON-RPC error response.
 */
export function rpcError(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: '2.0', id, error: err };
}

/**
 * Create the JSON-RPC router middleware for Express.
 *
 * @param {Object} handlers - Map of method name → async handler(params, context)
 * @returns {Function} Express middleware
 */
export function createJsonRpcRouter(handlers) {
  return async (req, res) => {
    // Validate JSON-RPC envelope
    const body = req.body;
    if (!body || body.jsonrpc !== '2.0' || !body.method) {
      return res.status(400).json(
        rpcError(body?.id || null, INVALID_REQUEST, 'Invalid JSON-RPC 2.0 request')
      );
    }

    const { id, method, params } = body;
    const handler = handlers[method];

    if (!handler) {
      return res.json(
        rpcError(id, METHOD_NOT_FOUND, `Method not found: ${method}`)
      );
    }

    try {
      const result = await handler(params || {}, {
        domainCode: req.params.domainCode,
        req,
        res
      });
      return res.json(rpcSuccess(id, result));
    } catch (err) {
      console.error(`[JSON-RPC] ${method} error:`, err.message);

      // If the handler threw with a code, use it
      if (err.rpcCode) {
        return res.json(rpcError(id, err.rpcCode, err.message, err.data));
      }

      return res.json(rpcError(id, INTERNAL_ERROR, err.message));
    }
  };
}

/**
 * Helper to throw A2A-typed errors from handlers.
 */
export class A2AError extends Error {
  constructor(code, message, data) {
    super(message);
    this.rpcCode = code;
    this.data = data;
  }
}
