import express from 'express';
import pool from '../db.js';
import { headerActor, headerRole, maskByPolicy, parsePagination } from '../helpers.js';
import { validateSsrfUrl } from '../lib/ssrf-validator.js';

const router = express.Router();

async function logAudit({ actorType, actorId, action, entityType, entityId, beforeJson = null, afterJson = null, metadata = {} }) {
  await pool.query(
    `
      INSERT INTO audit_events (actor_type, actor_id, action, entity_type, entity_id, before_json, after_json, metadata_json)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb)
    `,
    [actorType, actorId, action, entityType, entityId, JSON.stringify(beforeJson), JSON.stringify(afterJson), JSON.stringify(metadata)]
  );
}

async function requirePermission(req, res, permissionKey) {
  const role = headerRole(req);
  const result = await pool.query(
    `
      SELECT 1
      FROM roles r
      JOIN role_permissions rp ON rp.role_id = r.role_id
      JOIN permissions p ON p.permission_id = rp.permission_id
      WHERE r.role_key = $1 AND p.permission_key = $2
      LIMIT 1
    `,
    [role, permissionKey]
  );

  if (result.rowCount === 0) {
    res.status(403).json({ message: `Permission denied: ${permissionKey}`, role });
    return false;
  }

  return true;
}

router.get('/domains', async (req, res) => {
  try {
    const result = await pool.query('SELECT DISTINCT domain FROM capabilities WHERE domain IS NOT NULL ORDER BY domain');
    return res.json({ items: result.rows.map(r => r.domain) });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list domains', error: error.message });
  }
});

router.get('/capabilities', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:read'))) return;

  const { page, pageSize, offset } = parsePagination(req.query);
  const filters = [];
  const values = [];

  if (req.query.search) {
    values.push(`%${req.query.search}%`);
    filters.push(`(capability_key ILIKE $${values.length} OR display_name ILIKE $${values.length})`);
  }
  if (req.query.domain) {
    values.push(req.query.domain);
    filters.push(`domain = $${values.length}`);
  }
  if (req.query.status) {
    values.push(req.query.status);
    filters.push(`status = $${values.length}`);
  }
  if (req.query.owner) {
    values.push(req.query.owner);
    filters.push(`owner_team = $${values.length}`);
  }
  if (req.query.tag) {
    values.push(req.query.tag);
    filters.push(`$${values.length} = ANY(tags)`);
  }

  const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const countQuery = `SELECT COUNT(*)::int AS total FROM capabilities ${whereClause}`;
  const listQuery = `
    SELECT capability_id, capability_key, display_name, description, domain, owner_team, status, tags, created_at, updated_at
    FROM capabilities
    ${whereClause}
    ORDER BY updated_at DESC
    LIMIT $${values.length + 1} OFFSET $${values.length + 2}
  `;

  const [count, list] = await Promise.all([
    pool.query(countQuery, values),
    pool.query(listQuery, [...values, pageSize, offset])
  ]);

  res.json({ page, pageSize, total: count.rows[0].total, items: list.rows });
});

router.post('/capabilities', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:write'))) return;

  const { capability_key, display_name, description, domain, owner_team, tags = [] } = req.body || {};
  if (!capability_key || !display_name || !description || !domain || !owner_team) {
    return res.status(400).json({ message: 'Missing required fields: capability_key, display_name, description, domain, owner_team' });
  }

  const result = await pool.query(
    `
      INSERT INTO capabilities (capability_key, display_name, description, domain, owner_team, tags)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING capability_id, capability_key, display_name, description, domain, owner_team, status, tags, created_at, updated_at
    `,
    [capability_key, display_name, description, domain, owner_team, tags]
  );

  const actor = headerActor(req);
  await logAudit({
    ...actor,
    action: 'capability.create',
    entityType: 'capability',
    entityId: result.rows[0].capability_id,
    afterJson: result.rows[0]
  });

  return res.status(201).json(result.rows[0]);
});

router.get('/capabilities/:capabilityKey', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:read'))) return;

  const result = await pool.query(
    `
      SELECT capability_id, capability_key, display_name, description, domain, owner_team, status, tags, created_at, updated_at
      FROM capabilities WHERE capability_key = $1
    `,
    [req.params.capabilityKey]
  );

  if (!result.rowCount) return res.status(404).json({ message: 'Capability not found' });
  return res.json(result.rows[0]);
});

router.patch('/capabilities/:capabilityKey', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:write'))) return;

  const before = await pool.query('SELECT * FROM capabilities WHERE capability_key = $1', [req.params.capabilityKey]);
  if (!before.rowCount) return res.status(404).json({ message: 'Capability not found' });

  const { display_name, description, domain, owner_team, status, tags } = req.body || {};
  const current = before.rows[0];

  const updated = await pool.query(
    `
      UPDATE capabilities
      SET
        display_name = $2,
        description = $3,
        domain = $4,
        owner_team = $5,
        status = $6,
        tags = $7
      WHERE capability_key = $1
      RETURNING capability_id, capability_key, display_name, description, domain, owner_team, status, tags, created_at, updated_at
    `,
    [
      req.params.capabilityKey,
      display_name ?? current.display_name,
      description ?? current.description,
      domain ?? current.domain,
      owner_team ?? current.owner_team,
      status ?? current.status,
      tags ?? current.tags
    ]
  );

  const actor = headerActor(req);
  await logAudit({
    ...actor,
    action: 'capability.update',
    entityType: 'capability',
    entityId: updated.rows[0].capability_id,
    beforeJson: before.rows[0],
    afterJson: updated.rows[0]
  });

  return res.json(updated.rows[0]);
});

router.delete('/capabilities/:capabilityKey', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:write'))) return;

  const existing = await pool.query('SELECT * FROM capabilities WHERE capability_key = $1', [req.params.capabilityKey]);
  if (!existing.rowCount) return res.status(404).json({ message: 'Capability not found' });

  const cap = existing.rows[0];
  if (cap.status === 'ACTIVE') {
    return res.status(409).json({ message: 'Cannot delete ACTIVE capabilities. Deprecate first.' });
  }

  await pool.query('DELETE FROM capabilities WHERE capability_key = $1', [req.params.capabilityKey]);

  const actor = headerActor(req);
  await logAudit({
    ...actor,
    action: 'capability.delete',
    entityType: 'capability',
    entityId: cap.capability_id,
    beforeJson: cap,
    afterJson: null
  });

  return res.json({ message: 'Capability deleted', capability_key: req.params.capabilityKey });
});

router.get('/capabilities/:capabilityKey/versions', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:read'))) return;

  const result = await pool.query(
    `
      SELECT cv.*
      FROM capability_versions cv
      JOIN capabilities c ON c.capability_id = cv.capability_id
      WHERE c.capability_key = $1
      ORDER BY cv.created_at DESC
    `,
    [req.params.capabilityKey]
  );

  return res.json({ items: result.rows });
});

router.post('/capabilities/:capabilityKey/versions', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:write'))) return;

  const capability = await pool.query('SELECT capability_id FROM capabilities WHERE capability_key = $1', [req.params.capabilityKey]);
  if (!capability.rowCount) return res.status(404).json({ message: 'Capability not found' });

  const {
    version,
    status = 'DRAFT',
    effective_from = null,
    effective_to = null,
    change_log = '',
    input_schema_json = {},
    output_schema_json = {},
    execution_type,
    execution_config_json = {},
    policy_bundle_json = {},
    ai_metadata_json = {}
  } = req.body || {};

  if (!version || !execution_type) {
    return res.status(400).json({ message: 'Missing required fields: version, execution_type' });
  }

  const created = await pool.query(
    `
      INSERT INTO capability_versions (
        capability_id, version, status, effective_from, effective_to, change_log,
        input_schema_json, output_schema_json, execution_type, execution_config_json,
        policy_bundle_json, ai_metadata_json
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10::jsonb, $11::jsonb, $12::jsonb)
      RETURNING *
    `,
    [
      capability.rows[0].capability_id,
      version,
      status,
      effective_from,
      effective_to,
      change_log,
      JSON.stringify(input_schema_json),
      JSON.stringify(output_schema_json),
      execution_type,
      JSON.stringify(execution_config_json),
      JSON.stringify(policy_bundle_json),
      JSON.stringify(ai_metadata_json)
    ]
  );

  const actor = headerActor(req);
  await logAudit({
    ...actor,
    action: 'version.create',
    entityType: 'capability_version',
    entityId: created.rows[0].capability_version_id,
    afterJson: created.rows[0]
  });

  return res.status(201).json(created.rows[0]);
});

router.get('/capabilities/:capabilityKey/versions/:version', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:read'))) return;

  const result = await pool.query(
    `
      SELECT cv.*
      FROM capability_versions cv
      JOIN capabilities c ON c.capability_id = cv.capability_id
      WHERE c.capability_key = $1 AND cv.version = $2
    `,
    [req.params.capabilityKey, req.params.version]
  );

  if (!result.rowCount) return res.status(404).json({ message: 'Capability version not found' });
  return res.json(result.rows[0]);
});

router.patch('/capabilities/:capabilityKey/versions/:version', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:write'))) return;

  const current = await pool.query(
    `
      SELECT cv.*
      FROM capability_versions cv
      JOIN capabilities c ON c.capability_id = cv.capability_id
      WHERE c.capability_key = $1 AND cv.version = $2
    `,
    [req.params.capabilityKey, req.params.version]
  );

  if (!current.rowCount) return res.status(404).json({ message: 'Capability version not found' });

  const payload = req.body || {};

  // Allow auth-only updates on published versions (credentials change independently).
  // For all other fields, require DRAFT status.
  const isAuthOnlyUpdate = Object.keys(payload).length === 1 && payload.execution_config_json != null;
  if (current.rows[0].status !== 'DRAFT' && !isAuthOnlyUpdate) {
    return res.status(400).json({ message: 'Only DRAFT versions can be edited (except auth config)' });
  }
  const row = current.rows[0];
  const updated = await pool.query(
    `
      UPDATE capability_versions
      SET
        change_log = $2,
        input_schema_json = $3::jsonb,
        output_schema_json = $4::jsonb,
        execution_type = $5,
        execution_config_json = $6::jsonb,
        policy_bundle_json = $7::jsonb,
        ai_metadata_json = $8::jsonb,
        effective_from = $9,
        effective_to = $10,
        status = $11
      WHERE capability_version_id = $1
      RETURNING *
    `,
    [
      row.capability_version_id,
      payload.change_log ?? row.change_log,
      JSON.stringify(payload.input_schema_json ?? row.input_schema_json),
      JSON.stringify(payload.output_schema_json ?? row.output_schema_json),
      payload.execution_type ?? row.execution_type,
      JSON.stringify(payload.execution_config_json ?? row.execution_config_json),
      JSON.stringify(payload.policy_bundle_json ?? row.policy_bundle_json),
      JSON.stringify(payload.ai_metadata_json ?? row.ai_metadata_json),
      payload.effective_from ?? row.effective_from,
      payload.effective_to ?? row.effective_to,
      payload.status ?? row.status
    ]
  );

  const actor = headerActor(req);
  await logAudit({
    ...actor,
    action: 'version.update',
    entityType: 'capability_version',
    entityId: updated.rows[0].capability_version_id,
    beforeJson: row,
    afterJson: updated.rows[0]
  });

  return res.json(updated.rows[0]);
});

async function publishVersionHandler(req, res) {
  if (!(await requirePermission(req, res, 'capability:publish'))) return;

  const target = await pool.query(
    `
      SELECT cv.capability_version_id, cv.capability_id, cv.status, cv.version
      FROM capability_versions cv
      JOIN capabilities c ON c.capability_id = cv.capability_id
      WHERE c.capability_key = $1 AND cv.version = $2
    `,
    [req.params.capabilityKey, req.params.version]
  );

  if (!target.rowCount) return res.status(404).json({ message: 'Capability version not found' });

  const row = target.rows[0];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE capability_versions SET status = $2 WHERE capability_id = $1 AND status = $3', [row.capability_id, 'DEPRECATED', 'ACTIVE']);
    await client.query('UPDATE capability_versions SET status = $2, effective_from = COALESCE(effective_from, now()) WHERE capability_version_id = $1', [row.capability_version_id, 'ACTIVE']);
    await client.query(
      `
        INSERT INTO capability_active_version (capability_id, capability_version_id)
        VALUES ($1, $2)
        ON CONFLICT (capability_id) DO UPDATE SET capability_version_id = EXCLUDED.capability_version_id, activated_at = now()
      `,
      [row.capability_id, row.capability_version_id]
    );
    await client.query('UPDATE capabilities SET status = $2 WHERE capability_id = $1', [row.capability_id, 'ACTIVE']);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const actor = headerActor(req);
  await logAudit({
    ...actor,
    action: 'version.publish',
    entityType: 'capability_version',
    entityId: row.capability_version_id,
    metadata: { capability_key: req.params.capabilityKey, version: req.params.version }
  });

  return res.json({ message: 'Version published', capability_key: req.params.capabilityKey, version: req.params.version, status: 'ACTIVE' });
}

router.post('/capabilities/:capabilityKey/versions/:version/publish', publishVersionHandler);
router.post('/capabilities/:capabilityKey/versions/:version\\:publish', publishVersionHandler);

// Unpublish (revert to DRAFT)
async function unpublishVersionHandler(req, res) {
  if (!(await requirePermission(req, res, 'capability:publish'))) return;

  const target = await pool.query(
    `
      SELECT cv.capability_version_id, cv.capability_id, cv.status, cv.version
      FROM capability_versions cv
      JOIN capabilities c ON c.capability_id = cv.capability_id
      WHERE c.capability_key = $1 AND cv.version = $2
    `,
    [req.params.capabilityKey, req.params.version]
  );

  if (!target.rowCount) return res.status(404).json({ message: 'Capability version not found' });

  const row = target.rows[0];
  if (row.status !== 'ACTIVE') return res.status(400).json({ message: 'Only ACTIVE versions can be unpublished' });

  await pool.query('UPDATE capability_versions SET status = $2 WHERE capability_version_id = $1', [row.capability_version_id, 'DRAFT']);
  await pool.query('DELETE FROM capability_active_version WHERE capability_version_id = $1', [row.capability_version_id]);

  const actor = headerActor(req);
  await logAudit({
    ...actor,
    action: 'version.unpublish',
    entityType: 'capability_version',
    entityId: row.capability_version_id,
    metadata: { capability_key: req.params.capabilityKey, version: req.params.version }
  });

  return res.json({ message: 'Version reverted to DRAFT', capability_key: req.params.capabilityKey, version: req.params.version, status: 'DRAFT' });
}

router.post('/capabilities/:capabilityKey/versions/:version/unpublish', unpublishVersionHandler);
router.post('/capabilities/:capabilityKey/versions/:version\\:unpublish', unpublishVersionHandler);

router.post('/execute', async (req, res) => {
  try {
    if (!(await requirePermission(req, res, 'capability:execute'))) return;

    const {
      capability_key,
      version,
      invocation_source = 'system',
      correlation_id = null,
      idempotency_key = null,
      input_json = {},
      requested_by = null
    } = req.body || {};

    if (!capability_key) {
      return res.status(400).json({ message: 'Missing required field: capability_key' });
    }

    // Support version=null/latest/undefined by resolving to the active version
    let capabilityVersion;
    if (version && version !== 'latest') {
      capabilityVersion = await pool.query(
        `SELECT cv.* FROM capability_versions cv JOIN capabilities c ON c.capability_id = cv.capability_id
         WHERE c.capability_key = $1 AND cv.version = $2`,
        [capability_key, version]
      );
    }
    if (!capabilityVersion || !capabilityVersion.rowCount) {
      capabilityVersion = await pool.query(
        `SELECT cv.* FROM capability_versions cv
         JOIN capabilities c ON c.capability_id = cv.capability_id
         JOIN capability_active_version cav ON cav.capability_version_id = cv.capability_version_id
         WHERE c.capability_key = $1`,
        [capability_key]
      );
    }
    // Fallback: if no active version, try the latest DRAFT (allows testing before publishing)
    if (!capabilityVersion || !capabilityVersion.rowCount) {
      capabilityVersion = await pool.query(
        `SELECT cv.* FROM capability_versions cv
         JOIN capabilities c ON c.capability_id = cv.capability_id
         WHERE c.capability_key = $1
         ORDER BY cv.created_at DESC LIMIT 1`,
        [capability_key]
      );
    }

    if (!capabilityVersion.rowCount) return res.status(404).json({ message: 'Capability version not found' });

    const row = capabilityVersion.rows[0];
    const start = Date.now();
    const role = headerRole(req);

    const requiredRoles = row.policy_bundle_json?.rbac?.required_roles || [];
    if (requiredRoles.length && role !== 'admin' && !requiredRoles.includes(role)) {
      return res.status(403).json({ message: 'Role not allowed by capability policy', role, required_roles: requiredRoles });
    }

    const executionInsert = await pool.query(
      `
        INSERT INTO capability_executions (
          capability_key, version, invocation, correlation_id, idempotency_key,
          requested_by, request_role, input_json, status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
        RETURNING execution_id, started_at
      `,
      [
        capability_key,
        row.version,
        invocation_source,
        correlation_id,
        idempotency_key,
        requested_by || headerActor(req).actorId,
        role,
        JSON.stringify(input_json),
        'STARTED'
      ]
    );

    const executionId = executionInsert.rows[0].execution_id;
    let output = {};
    let status = 'SUCCEEDED';
    let errorCode = null;
    let errorMessage = null;

    try {
      if (row.execution_type.toUpperCase() === 'HTTP') {
        let endpoint = row.execution_config_json?.endpoint;
        const method = (row.execution_config_json?.method || 'POST').toUpperCase();
        if (!endpoint) throw new Error('execution_config_json.endpoint is required for HTTP execution');

        // SSRF validation — only for absolute URLs; relative paths (/) resolve to
        // EXECUTION_BASE_URL which is a server-controlled env var, so they are safe.
        if (!endpoint.startsWith('/')) {
          try {
            await validateSsrfUrl(endpoint);
          } catch (ssrfErr) {
            return res.status(ssrfErr.status || 400).json({
              message: `SSRF validation failed for endpoint: ${ssrfErr.message}`,
              execution_id: executionId,
              status: 'FAILED'
            });
          }
        }

        // Interpolate :param and {param} placeholders with values from input_json
        // Uses fuzzy matching when exact key not found (e.g. LLM sends "cpf" but param is ":idOrCpf")
        const usedKeys = new Set();
        const fuzzyResolve = (key) => {
          if (input_json?.[key] != null) return { val: input_json[key], inputKey: key };
          if (!input_json) return null;
          const lowerKey = key.toLowerCase();
          for (const [k, v] of Object.entries(input_json)) {
            const lowerK = k.toLowerCase();
            if (lowerKey.includes(lowerK) || lowerK.includes(lowerKey)) {
              return { val: v, inputKey: k };
            }
          }
          return null;
        };
        endpoint = endpoint.replace(/:(\w+)/g, (match, key) => {
          const resolved = fuzzyResolve(key);
          if (resolved) { usedKeys.add(resolved.inputKey); return encodeURIComponent(String(resolved.val)); }
          return match;
        });
        endpoint = endpoint.replace(/\{(\w+)\}/g, (match, key) => {
          const resolved = fuzzyResolve(key);
          if (resolved) { usedKeys.add(resolved.inputKey); return encodeURIComponent(String(resolved.val)); }
          return match;
        });

        // Resolve relative endpoints using EXECUTION_BASE_URL (default: backend service)
        if (endpoint.startsWith('/')) {
          const baseUrl = process.env.EXECUTION_BASE_URL || 'http://backend:4000';
          endpoint = `${baseUrl}${endpoint}`;
        }

        // Append remaining input_json keys as query params for GET/DELETE
        let fetchUrl = endpoint;
        if (['GET', 'DELETE'].includes(method) && input_json && typeof input_json === 'object') {
          const queryParams = Object.entries(input_json)
            .filter(([k, v]) => !usedKeys.has(k) && v != null)
            .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
            .join('&');
          if (queryParams) {
            fetchUrl += (fetchUrl.includes('?') ? '&' : '?') + queryParams;
          }
        }

        // Build request headers — start with Content-Type and any static headers
        const reqHeaders = { 'Content-Type': 'application/json', ...(row.execution_config_json?.headers || {}) };

        // Resolve auth from execution_config_json.auth
        const authCfg = row.execution_config_json?.auth;
        if (authCfg) {
          if (authCfg.type === 'bearer' && authCfg.token) {
            reqHeaders['Authorization'] = `Bearer ${authCfg.token}`;
          } else if (authCfg.type === 'basic' && authCfg.username) {
            const encoded = Buffer.from(`${authCfg.username}:${authCfg.password || ''}`).toString('base64');
            reqHeaders['Authorization'] = `Basic ${encoded}`;
          } else if (authCfg.type === 'api-key' && authCfg.headerName && authCfg.headerValue) {
            reqHeaders[authCfg.headerName] = authCfg.headerValue;
          }
        }

        const response = await fetch(fetchUrl, {
          method,
          headers: reqHeaders,
          body: ['GET', 'DELETE'].includes(method) ? undefined : JSON.stringify(input_json),
          signal: AbortSignal.timeout(30000)
        });

        const text = await response.text();
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { raw: text };
        }

        if (!response.ok) {
          status = 'FAILED';
          errorCode = `HTTP_${response.status}`;
          errorMessage = 'Downstream HTTP execution failed';
        }

        output = { httpStatus: response.status, body: parsed };
      } else {
        output = { mode: row.execution_type, echo: input_json, message: 'Execution simulated by Capability Registry' };
      }
    } catch (error) {
      status = 'FAILED';
      errorCode = 'EXECUTION_ERROR';
      errorMessage = error.message;
      output = { message: 'Execution failed', error: error.message };
    }

    const maskedOutput = maskByPolicy(output, row.policy_bundle_json);
    const duration = Date.now() - start;

    await pool.query(
      `
        UPDATE capability_executions
        SET output_json = $2::jsonb, status = $3, error_code = $4, error_message = $5, duration_ms = $6, finished_at = now()
        WHERE execution_id = $1
      `,
      [executionId, JSON.stringify(maskedOutput), status, errorCode, errorMessage, duration]
    );

    const actor = headerActor(req);
    await logAudit({
      ...actor,
      action: 'execute',
      entityType: 'execution',
      entityId: executionId,
      metadata: { capability_key, version, status, duration_ms: duration }
    });

    return res.status(status === 'SUCCEEDED' ? 200 : 500).json({
      execution_id: executionId,
      capability_key,
      version,
      status,
      duration_ms: duration,
      error_code: errorCode,
      error_message: errorMessage,
      output_json: maskedOutput
    });
  } catch (error) {
    console.error('POST /execute unhandled error:', error);
    return res.status(500).json({ message: 'Internal error executing capability', error: error.message });
  }
});

router.get('/executions', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:read'))) return;

  const { page, pageSize, offset } = parsePagination(req.query);
  const filters = [];
  const values = [];

  if (req.query.capability_key) {
    values.push(req.query.capability_key);
    filters.push(`capability_key = $${values.length}`);
  }
  if (req.query.status) {
    values.push(req.query.status);
    filters.push(`status = $${values.length}`);
  }
  if (req.query.invocation_source) {
    values.push(req.query.invocation_source);
    filters.push(`invocation = $${values.length}`);
  }

  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const query = `
    SELECT execution_id, capability_key, version, invocation, correlation_id, request_role, status, duration_ms, started_at, finished_at
    FROM capability_executions
    ${where}
    ORDER BY started_at DESC
    LIMIT $${values.length + 1} OFFSET $${values.length + 2}
  `;

  const result = await pool.query(query, [...values, pageSize, offset]);
  return res.json({ page, pageSize, items: result.rows });
});

router.get('/executions/:executionId', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:read'))) return;

  const result = await pool.query('SELECT * FROM capability_executions WHERE execution_id = $1', [req.params.executionId]);
  if (!result.rowCount) return res.status(404).json({ message: 'Execution not found' });
  return res.json(result.rows[0]);
});

router.get('/audit', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:read'))) return;

  const { page, pageSize, offset } = parsePagination(req.query);
  const conditions = [];
  const params = [];
  let idx = 1;

  if (req.query.from) { conditions.push(`created_at >= $${idx++}`); params.push(req.query.from); }
  if (req.query.to) { conditions.push(`created_at <= $${idx++}`); params.push(req.query.to); }
  if (req.query.action) { conditions.push(`action = $${idx++}`); params.push(req.query.action); }
  if (req.query.entityType) { conditions.push(`entity_type = $${idx++}`); params.push(req.query.entityType); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(pageSize, offset);

  const result = await pool.query(
    `
      SELECT audit_id, actor_type, actor_id, action, entity_type, entity_id,
             metadata_json, before_json, after_json, created_at
      FROM audit_events
      ${where}
      ORDER BY created_at DESC
      LIMIT $${idx++} OFFSET $${idx++}
    `,
    params
  );

  return res.json({ page, pageSize, items: result.rows });
});

router.get('/policy-summary', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:read'))) return;

  try {
    const [capResult, auditResult] = await Promise.all([
      pool.query(`
        SELECT
          c.capability_id, c.capability_key, c.display_name,
          c.domain, c.owner_team, c.status AS capability_status,
          cv.version, cv.status AS version_status,
          cv.policy_bundle_json, cv.ai_metadata_json,
          cv.effective_from, cv.effective_to
        FROM capabilities c
        LEFT JOIN capability_active_version cav ON cav.capability_id = c.capability_id
        LEFT JOIN capability_versions cv ON cv.capability_version_id = cav.capability_version_id
        ORDER BY c.display_name ASC
      `),
      pool.query(`
        SELECT COUNT(*)::int AS audit_count_30d
        FROM audit_events
        WHERE created_at >= NOW() - INTERVAL '30 days'
      `)
    ]);

    return res.json({
      items: capResult.rows,
      audit_count_30d: auditResult.rows[0].audit_count_30d
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to load policy summary', error: error.message });
  }
});

router.post('/ai/jobs', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:write'))) return;

  const { job_type, prompt = '', input_json = {}, model = 'internal-simulated' } = req.body || {};
  if (!job_type) return res.status(400).json({ message: 'job_type is required' });

  const actor = headerActor(req);
  const created = await pool.query(
    `
      INSERT INTO ai_assist_jobs (job_type, status, prompt, input_json, model, created_by)
      VALUES ($1, $2, $3, $4::jsonb, $5, $6)
      RETURNING *
    `,
    [job_type, 'SUCCEEDED', prompt, JSON.stringify(input_json), model, actor.actorId]
  );

  const row = created.rows[0];
  const resultPayload = {
    note: 'Simulated AI job result',
    suggested_policies: input_json?.example_json && JSON.stringify(input_json.example_json).includes('cpf')
      ? { masking: { mask_fields: ['cpf'], strategy: 'redact_last_5' } }
      : {},
    generated_at: new Date().toISOString()
  };

  const updated = await pool.query(
    `
      UPDATE ai_assist_jobs
      SET result_json = $2::jsonb, completed_at = now(), tokens_in = $3, tokens_out = $4, cost_estimate = $5
      WHERE job_id = $1
      RETURNING *
    `,
    [row.job_id, JSON.stringify(resultPayload), prompt.length, JSON.stringify(resultPayload).length, 0.0001]
  );

  await logAudit({
    ...actor,
    action: 'ai.job.create',
    entityType: 'ai_job',
    entityId: row.job_id,
    afterJson: updated.rows[0]
  });

  return res.status(201).json(updated.rows[0]);
});

router.get('/ai/jobs/:jobId', async (req, res) => {
  if (!(await requirePermission(req, res, 'capability:read'))) return;

  const result = await pool.query('SELECT * FROM ai_assist_jobs WHERE job_id = $1', [req.params.jobId]);
  if (!result.rowCount) return res.status(404).json({ message: 'AI job not found' });
  return res.json(result.rows[0]);
});

export default router;
