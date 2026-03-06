/**
 * auth.js
 *
 * Authentication middleware for A2A Gateway.
 * Supports two schemes matching the Agent Card declaration:
 *   1. API Key (x-api-key header) — validated against mcp_api_keys table
 *   2. Bearer JWT — validated against the backend's JWT secret
 *
 * Agent Card discovery (GET /.well-known/agent.json) is public.
 * All JSON-RPC endpoints require authentication.
 */

import pool from './db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'buddy-secret';

/**
 * Express middleware that authenticates A2A requests.
 * Sets req.a2aAuth with caller identity on success.
 */
export async function a2aAuthMiddleware(req, res, next) {
  // Try API key first
  const apiKey = req.headers['x-api-key'];
  if (apiKey) {
    try {
      const result = await pool.query(
        "SELECT ak.*, ma.id as app_id, ma.domain, ma.default_domain_code FROM mcp_api_keys ak JOIN mcp_apps ma ON ma.id = ak.app_id WHERE ak.api_key = $1 AND ak.is_active = true",
        [apiKey]
      );

      if (result.rowCount) {
        const key = result.rows[0];
        req.a2aAuth = {
          method: 'api_key',
          appId: key.app_id,
          keyId: key.id,
          domain: key.default_domain_code || key.domain,
          label: key.label
        };
        return next();
      }
    } catch (err) {
      console.error('[A2A Auth] API key lookup error:', err.message);
    }
  }

  // Try Bearer JWT
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    try {
      // Dynamic import to avoid requiring jsonwebtoken if not needed
      const jwt = await import('jsonwebtoken');
      const decoded = jwt.default.verify(token, JWT_SECRET);
      req.a2aAuth = {
        method: 'jwt',
        userId: decoded.sub || decoded.userId,
        role: decoded.role || 'agent',
        domain: decoded.domain || null
      };
      return next();
    } catch {
      return res.status(401).json({
        jsonrpc: '2.0',
        id: req.body?.id || null,
        error: { code: -32000, message: 'Invalid or expired JWT token' }
      });
    }
  }

  // No credentials
  return res.status(401).json({
    jsonrpc: '2.0',
    id: req.body?.id || null,
    error: { code: -32000, message: 'Authentication required. Provide x-api-key header or Bearer JWT.' }
  });
}
