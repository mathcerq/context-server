import express from 'express';
import pool from '../db.js';
import { actorId, ensureRead, ensureWrite } from '../lib/authz.js';
import { parseSelector, validateVersionPayload } from '../lib/validation.js';

const router = express.Router();

const ENVIRONMENTS = ['LOCAL', 'DEV', 'QA', 'STG', 'PRD'];

function mapResource(row) {
  return {
    id: row.id,
    resourceKey: row.resource_key,
    name: row.name,
    type: row.type,
    ownerTeam: row.owner_team,
    description: row.description,
    tags: row.tags || [],
    isSensitive: row.is_sensitive,
    dataClass: row.data_class,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapVersion(row, resourceKey = null) {
  return {
    id: row.id,
    resourceKey: resourceKey || row.resource_key,
    env: row.env,
    version: row.version,
    status: row.status,
    endpointUrl: row.endpoint_url,
    connection: row.connection_json,
    authType: row.auth_type,
    authRef: row.auth_ref,
    timeoutMs: row.timeout_ms,
    retry: row.retry_json,
    circuitBreaker: row.circuit_breaker_json,
    rateLimit: row.rate_limit_json,
    slaTier: row.sla_tier,
    costModel: row.cost_model_json,
    compliance: row.compliance_json,
    observability: row.observability_json,
    healthcheck: row.healthcheck_json,
    notes: row.notes,
    createdBy: row.created_by,
    createdAt: row.created_at
  };
}

async function logAudit(req, eventType, payload = {}, resourceKey = null, env = null) {
  await pool.query(
    `
      INSERT INTO resource_registry.resource_audit_events (event_type, actor, actor_role, resource_key, env, payload_json)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb)
    `,
    [eventType, actorId(req), req.actorRole || 'unknown', resourceKey, env, JSON.stringify(payload || {})]
  );
}

async function getResourceByKey(resourceKey) {
  const result = await pool.query(
    `SELECT * FROM resource_registry.resources WHERE resource_key = $1 AND deleted_at IS NULL`,
    [resourceKey]
  );
  return result.rows[0] || null;
}

router.get('/resources', ensureRead, async (req, res) => {
  try {
    const values = [];
    const filters = ['deleted_at IS NULL'];

    if (req.query.q) {
      values.push(`%${req.query.q}%`);
      filters.push(`(resource_key ILIKE $${values.length} OR name ILIKE $${values.length})`);
    }
    if (req.query.type) {
      values.push(req.query.type);
      filters.push(`type = $${values.length}`);
    }
    if (req.query.owner) {
      values.push(req.query.owner);
      filters.push(`owner_team = $${values.length}`);
    }
    if (req.query.tag) {
      values.push(req.query.tag);
      filters.push(`$${values.length} = ANY(tags)`);
    }

    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
    const offset = (page - 1) * pageSize;

    const whereClause = `WHERE ${filters.join(' AND ')}`;
    const countQuery = `SELECT COUNT(*)::int AS total FROM resource_registry.resources ${whereClause}`;
    const listQuery = `
      SELECT * FROM resource_registry.resources
      ${whereClause}
      ORDER BY updated_at DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}
    `;

    const [count, list] = await Promise.all([
      pool.query(countQuery, values),
      pool.query(listQuery, [...values, pageSize, offset])
    ]);

    return res.json({
      items: list.rows.map(mapResource),
      total: count.rows[0].total,
      page,
      pageSize
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list resources', error: error.message });
  }
});

router.post('/resources', ensureWrite, async (req, res) => {
  try {
    const {
      resourceKey,
      name,
      type,
      ownerTeam,
      description = null,
      tags = [],
      isSensitive = false,
      dataClass = 'INTERNAL'
    } = req.body || {};

    if (!resourceKey || !name || !type || !ownerTeam) {
      return res.status(400).json({ message: 'Missing required fields: resourceKey, name, type, ownerTeam' });
    }

    const created = await pool.query(
      `
        INSERT INTO resource_registry.resources
          (resource_key, name, type, owner_team, description, tags, is_sensitive, data_class, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'DRAFT')
        RETURNING *
      `,
      [resourceKey, name, type, ownerTeam, description, tags, isSensitive, dataClass]
    );

    const resource = mapResource(created.rows[0]);
    await logAudit(req, 'CREATED', resource, resource.resourceKey, null);
    return res.status(201).json(resource);
  } catch (error) {
    if (String(error.message || '').includes('duplicate key')) {
      return res.status(409).json({ message: 'resourceKey already exists' });
    }
    return res.status(500).json({ message: 'Unable to create resource', error: error.message });
  }
});

router.get('/resources/:resourceKey', ensureRead, async (req, res) => {
  try {
    const resource = await getResourceByKey(req.params.resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const activeRows = await pool.query(
      `
        SELECT rav.env, rv.id AS version_id, rv.version, rv.status
        FROM resource_registry.resource_active_version rav
        JOIN resource_registry.resource_versions rv ON rv.id = rav.active_version_id
        WHERE rav.resource_id = $1
      `,
      [resource.id]
    );

    const activeVersions = Object.fromEntries(ENVIRONMENTS.map((e) => [e, null]));
    for (const row of activeRows.rows) {
      activeVersions[row.env] = {
        versionId: row.version_id,
        version: row.version,
        status: row.status
      };
    }

    return res.json({ resource: mapResource(resource), activeVersions });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get resource detail', error: error.message });
  }
});

router.put('/resources/:resourceKey', ensureWrite, async (req, res) => {
  try {
    const resource = await getResourceByKey(req.params.resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const payload = req.body || {};
    const updated = await pool.query(
      `
        UPDATE resource_registry.resources
        SET name = $2,
            type = $3,
            owner_team = $4,
            description = $5,
            tags = $6,
            is_sensitive = $7,
            data_class = $8,
            status = $9
        WHERE resource_key = $1
        RETURNING *
      `,
      [
        req.params.resourceKey,
        payload.name ?? resource.name,
        payload.type ?? resource.type,
        payload.ownerTeam ?? resource.owner_team,
        payload.description ?? resource.description,
        payload.tags ?? resource.tags,
        payload.isSensitive ?? resource.is_sensitive,
        payload.dataClass ?? resource.data_class,
        payload.status ?? resource.status
      ]
    );

    await logAudit(req, 'UPDATED', { before: mapResource(resource), after: mapResource(updated.rows[0]) }, req.params.resourceKey, null);
    return res.json(mapResource(updated.rows[0]));
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update resource', error: error.message });
  }
});

router.post('/resources/:resourceKey/versions', ensureWrite, async (req, res) => {
  try {
    const resource = await getResourceByKey(req.params.resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const body = req.body || {};
    if (!body.env || !body.version) return res.status(400).json({ message: 'env and version are required' });

    const created = await pool.query(
      `
        INSERT INTO resource_registry.resource_versions (
          resource_id, version, status, env, endpoint_url, connection_json, auth_type, auth_ref,
          timeout_ms, retry_json, circuit_breaker_json, rate_limit_json, sla_tier, cost_model_json,
          compliance_json, observability_json, healthcheck_json, notes, created_by
        )
        VALUES (
          $1, $2, 'DRAFT', $3, $4, $5::jsonb, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb,
          $12, $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb, $17, $18
        )
        RETURNING *
      `,
      [
        resource.id,
        body.version,
        body.env,
        body.endpointUrl || null,
        JSON.stringify(body.connection || {}),
        body.authType || 'NONE',
        body.authRef || null,
        Number(body.timeoutMs ?? 3000),
        JSON.stringify(body.retry || { maxRetries: 2, backoffMs: 200, jitter: true }),
        JSON.stringify(body.circuitBreaker || { enabled: true, failureThreshold: 5, resetMs: 10000 }),
        JSON.stringify(body.rateLimit || { enabled: false, rps: 0 }),
        body.slaTier || 'BRONZE',
        JSON.stringify(body.costModel || { unit: 'PER_CALL', price: 0, currency: 'BRL' }),
        JSON.stringify(body.compliance || { lgpd: true, pii: false, dataResidency: 'BR' }),
        JSON.stringify(body.observability || { otel: true, logLevel: 'INFO', traceSampleRate: 0.1 }),
        JSON.stringify(body.healthcheck || { enabled: true, type: 'HTTP', path: '/health', intervalSec: 30 }),
        body.notes || null,
        actorId(req)
      ]
    );

    await logAudit(req, 'VERSION_CREATED', { versionId: created.rows[0].id, version: body.version }, req.params.resourceKey, body.env);
    return res.status(201).json(mapVersion(created.rows[0], req.params.resourceKey));
  } catch (error) {
    if (String(error.message || '').includes('duplicate key')) {
      return res.status(409).json({ message: 'Version already exists for this env' });
    }
    return res.status(500).json({ message: 'Unable to create resource version', error: error.message });
  }
});

router.get('/resources/:resourceKey/versions', ensureRead, async (req, res) => {
  try {
    const resource = await getResourceByKey(req.params.resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const values = [resource.id];
    const filters = ['resource_id = $1'];

    if (req.query.env) {
      values.push(req.query.env);
      filters.push(`env = $${values.length}`);
    }
    if (req.query.status) {
      values.push(req.query.status);
      filters.push(`status = $${values.length}`);
    }

    const result = await pool.query(
      `
        SELECT *
        FROM resource_registry.resource_versions
        WHERE ${filters.join(' AND ')}
        ORDER BY created_at DESC
      `,
      values
    );

    return res.json({ items: result.rows.map((r) => mapVersion(r, req.params.resourceKey)), total: result.rows.length });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list versions', error: error.message });
  }
});

router.get('/resources/:resourceKey/versions/:versionId', ensureRead, async (req, res) => {
  try {
    const resource = await getResourceByKey(req.params.resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const result = await pool.query(
      `SELECT * FROM resource_registry.resource_versions WHERE id = $1 AND resource_id = $2`,
      [req.params.versionId, resource.id]
    );

    if (!result.rowCount) return res.status(404).json({ message: 'Version not found' });
    return res.json(mapVersion(result.rows[0], req.params.resourceKey));
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get version', error: error.message });
  }
});

router.put('/resources/:resourceKey/versions/:versionId', ensureWrite, async (req, res) => {
  try {
    const resource = await getResourceByKey(req.params.resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const current = await pool.query(
      `SELECT * FROM resource_registry.resource_versions WHERE id = $1 AND resource_id = $2`,
      [req.params.versionId, resource.id]
    );

    if (!current.rowCount) return res.status(404).json({ message: 'Version not found' });
    if (current.rows[0].status !== 'DRAFT') return res.status(400).json({ message: 'Only DRAFT version can be updated' });

    const body = req.body || {};
    const row = current.rows[0];

    const updated = await pool.query(
      `
        UPDATE resource_registry.resource_versions
        SET endpoint_url = $2,
            connection_json = $3::jsonb,
            auth_type = $4,
            auth_ref = $5,
            timeout_ms = $6,
            retry_json = $7::jsonb,
            circuit_breaker_json = $8::jsonb,
            rate_limit_json = $9::jsonb,
            sla_tier = $10,
            cost_model_json = $11::jsonb,
            compliance_json = $12::jsonb,
            observability_json = $13::jsonb,
            healthcheck_json = $14::jsonb,
            notes = $15
        WHERE id = $1
        RETURNING *
      `,
      [
        row.id,
        body.endpointUrl ?? row.endpoint_url,
        JSON.stringify(body.connection ?? row.connection_json),
        body.authType ?? row.auth_type,
        body.authRef ?? row.auth_ref,
        Number(body.timeoutMs ?? row.timeout_ms),
        JSON.stringify(body.retry ?? row.retry_json),
        JSON.stringify(body.circuitBreaker ?? row.circuit_breaker_json),
        JSON.stringify(body.rateLimit ?? row.rate_limit_json),
        body.slaTier ?? row.sla_tier,
        JSON.stringify(body.costModel ?? row.cost_model_json),
        JSON.stringify(body.compliance ?? row.compliance_json),
        JSON.stringify(body.observability ?? row.observability_json),
        JSON.stringify(body.healthcheck ?? row.healthcheck_json),
        body.notes ?? row.notes
      ]
    );

    await logAudit(req, 'VERSION_UPDATED', { versionId: row.id }, req.params.resourceKey, row.env);
    return res.json(mapVersion(updated.rows[0], req.params.resourceKey));
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update version', error: error.message });
  }
});

router.post('/resources/:resourceKey/versions/:versionId/validate', ensureWrite, async (req, res) => {
  try {
    const resource = await getResourceByKey(req.params.resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const current = await pool.query(
      `SELECT * FROM resource_registry.resource_versions WHERE id = $1 AND resource_id = $2`,
      [req.params.versionId, resource.id]
    );
    if (!current.rowCount) return res.status(404).json({ message: 'Version not found' });

    const version = mapVersion(current.rows[0], req.params.resourceKey);
    const errors = validateVersionPayload(version, resource.type);

    await logAudit(req, 'VALIDATED', { versionId: req.params.versionId, ok: errors.length === 0, errors }, req.params.resourceKey, current.rows[0].env);
    return res.json({ ok: errors.length === 0, errors });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to validate version', error: error.message });
  }
});

router.post('/resources/:resourceKey/versions/:versionId/publish', ensureWrite, async (req, res) => {
  const client = await pool.connect();
  try {
    const resource = await getResourceByKey(req.params.resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const target = await client.query(
      `SELECT * FROM resource_registry.resource_versions WHERE id = $1 AND resource_id = $2`,
      [req.params.versionId, resource.id]
    );
    if (!target.rowCount) return res.status(404).json({ message: 'Version not found' });
    if (target.rows[0].status !== 'DRAFT') return res.status(400).json({ message: 'Only DRAFT versions can be published' });

    const version = mapVersion(target.rows[0], req.params.resourceKey);
    const errors = validateVersionPayload(version, resource.type);
    if (errors.length) {
      await logAudit(req, 'PUBLISH_FAILED', { versionId: req.params.versionId, errors }, req.params.resourceKey, target.rows[0].env);
      return res.status(400).json({ message: 'Publish blocked due validation errors', ok: false, errors });
    }

    await client.query('BEGIN');
    await client.query(
      `
        UPDATE resource_registry.resource_versions
        SET status = 'DEPRECATED'
        WHERE resource_id = $1 AND env = $2 AND status = 'ACTIVE'
      `,
      [resource.id, target.rows[0].env]
    );

    const published = await client.query(
      `
        UPDATE resource_registry.resource_versions
        SET status = 'ACTIVE'
        WHERE id = $1
        RETURNING *
      `,
      [target.rows[0].id]
    );

    await client.query(
      `
        INSERT INTO resource_registry.resource_active_version (resource_id, env, active_version_id)
        VALUES ($1, $2, $3)
        ON CONFLICT (resource_id, env)
        DO UPDATE SET active_version_id = EXCLUDED.active_version_id, updated_at = now()
      `,
      [resource.id, target.rows[0].env, target.rows[0].id]
    );

    await client.query(
      `
        UPDATE resource_registry.resources
        SET status = 'ACTIVE'
        WHERE id = $1
      `,
      [resource.id]
    );

    await client.query('COMMIT');

    await logAudit(req, 'PUBLISHED', { versionId: target.rows[0].id, env: target.rows[0].env }, req.params.resourceKey, target.rows[0].env);
    return res.json({ ok: true, activeVersionId: published.rows[0].id });
  } catch (error) {
    await client.query('ROLLBACK');
    return res.status(500).json({ message: 'Unable to publish version', error: error.message });
  } finally {
    client.release();
  }
});

router.post('/resources/:resourceKey/disable', ensureWrite, async (req, res) => {
  const client = await pool.connect();
  try {
    const resource = await getResourceByKey(req.params.resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    await client.query('BEGIN');
    await client.query(`UPDATE resource_registry.resources SET status = 'DISABLED' WHERE id = $1`, [resource.id]);
    await client.query(
      `
        UPDATE resource_registry.resource_versions
        SET status = CASE WHEN status = 'ACTIVE' THEN 'DISABLED' ELSE status END
        WHERE resource_id = $1
      `,
      [resource.id]
    );
    await client.query(`DELETE FROM resource_registry.resource_active_version WHERE resource_id = $1`, [resource.id]);
    await client.query('COMMIT');

    await logAudit(req, 'DISABLED', { resourceKey: req.params.resourceKey }, req.params.resourceKey, null);
    return res.json({ ok: true, resourceKey: req.params.resourceKey, status: 'DISABLED' });
  } catch (error) {
    await client.query('ROLLBACK');
    return res.status(500).json({ message: 'Unable to disable resource', error: error.message });
  } finally {
    client.release();
  }
});

router.post('/bindings', ensureWrite, async (req, res) => {
  try {
    const {
      capabilityKey,
      capabilityVersion,
      env,
      resourceKey,
      resourceSelector = 'active',
      accessScope = { mode: 'read' },
      required = true,
      notes = null
    } = req.body || {};

    if (!capabilityKey || !capabilityVersion || !env || !resourceKey) {
      return res.status(400).json({ message: 'Missing required fields: capabilityKey, capabilityVersion, env, resourceKey' });
    }

    const resource = await getResourceByKey(resourceKey);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const created = await pool.query(
      `
        INSERT INTO resource_registry.capability_resource_bindings
          (capability_key, capability_version, env, resource_key, resource_selector, access_scope_json, required, notes)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
        RETURNING *
      `,
      [capabilityKey, capabilityVersion, env, resourceKey, resourceSelector, JSON.stringify(accessScope), required, notes]
    );

    await logAudit(req, 'BINDING_CREATED', { bindingId: created.rows[0].id, capabilityKey, env }, resourceKey, env);

    return res.status(201).json({
      id: created.rows[0].id,
      capabilityKey: created.rows[0].capability_key,
      capabilityVersion: created.rows[0].capability_version,
      env: created.rows[0].env,
      resourceKey: created.rows[0].resource_key,
      resourceSelector: created.rows[0].resource_selector,
      accessScope: created.rows[0].access_scope_json,
      required: created.rows[0].required,
      notes: created.rows[0].notes,
      createdAt: created.rows[0].created_at
    });
  } catch (error) {
    if (String(error.message || '').includes('duplicate key')) {
      return res.status(409).json({ message: 'Binding already exists for capability/version/env/resourceKey' });
    }
    return res.status(500).json({ message: 'Unable to create binding', error: error.message });
  }
});

router.get('/bindings', ensureRead, async (req, res) => {
  try {
    const values = [];
    const filters = ['1=1'];

    if (req.query.capabilityKey) {
      values.push(req.query.capabilityKey);
      filters.push(`capability_key = $${values.length}`);
    }
    if (req.query.env) {
      values.push(req.query.env);
      filters.push(`env = $${values.length}`);
    }
    if (req.query.resourceKey) {
      values.push(req.query.resourceKey);
      filters.push(`resource_key = $${values.length}`);
    }

    const result = await pool.query(
      `
        SELECT *
        FROM resource_registry.capability_resource_bindings
        WHERE ${filters.join(' AND ')}
        ORDER BY created_at DESC
      `,
      values
    );

    return res.json({
      items: result.rows.map((r) => ({
        id: r.id,
        capabilityKey: r.capability_key,
        capabilityVersion: r.capability_version,
        env: r.env,
        resourceKey: r.resource_key,
        resourceSelector: r.resource_selector,
        accessScope: r.access_scope_json,
        required: r.required,
        notes: r.notes,
        createdAt: r.created_at
      })),
      total: result.rows.length
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list bindings', error: error.message });
  }
});

router.delete('/bindings/:bindingId', ensureWrite, async (req, res) => {
  try {
    const binding = await pool.query(
      `DELETE FROM resource_registry.capability_resource_bindings WHERE id = $1 RETURNING *`,
      [req.params.bindingId]
    );

    if (!binding.rowCount) return res.status(404).json({ message: 'Binding not found' });

    await logAudit(req, 'BINDING_DELETED', { bindingId: req.params.bindingId }, binding.rows[0].resource_key, binding.rows[0].env);
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete binding', error: error.message });
  }
});

router.post('/resolve', ensureRead, async (req, res) => {
  try {
    const { capabilityKey, capabilityVersion, env } = req.body || {};
    if (!capabilityKey || !capabilityVersion || !env) {
      return res.status(400).json({ message: 'Missing required fields: capabilityKey, capabilityVersion, env' });
    }

    const bindings = await pool.query(
      `
        SELECT *
        FROM resource_registry.capability_resource_bindings
        WHERE capability_key = $1
          AND env = $2
          AND capability_version IN ($3, 'active')
        ORDER BY created_at ASC
      `,
      [capabilityKey, env, capabilityVersion]
    );

    const resolved = [];
    const errors = [];

    for (const binding of bindings.rows) {
      // eslint-disable-next-line no-await-in-loop
      const resource = await getResourceByKey(binding.resource_key);
      if (!resource || resource.status === 'DISABLED') {
        if (binding.required) errors.push(`Resource ${binding.resource_key} is disabled or missing`);
        continue;
      }

      const selector = parseSelector(binding.resource_selector);
      if (selector.mode === 'invalid') {
        errors.push(`Invalid resourceSelector for ${binding.resource_key}`);
        continue;
      }

      let versionRow = null;
      if (selector.mode === 'active') {
        // eslint-disable-next-line no-await-in-loop
        const active = await pool.query(
          `
            SELECT rv.*
            FROM resource_registry.resource_active_version rav
            JOIN resource_registry.resource_versions rv ON rv.id = rav.active_version_id
            WHERE rav.resource_id = $1 AND rav.env = $2
          `,
          [resource.id, env]
        );
        versionRow = active.rows[0] || null;
      } else {
        // eslint-disable-next-line no-await-in-loop
        const pinned = await pool.query(
          `
            SELECT *
            FROM resource_registry.resource_versions
            WHERE resource_id = $1 AND env = $2 AND version = $3
            LIMIT 1
          `,
          [resource.id, env, selector.version]
        );
        versionRow = pinned.rows[0] || null;
      }

      if (!versionRow) {
        if (binding.required) {
          errors.push(`No resolved version for ${binding.resource_key} (${binding.resource_selector}) in ${env}`);
        }
        continue;
      }

      resolved.push({
        resourceKey: binding.resource_key,
        env,
        resolvedVersionId: versionRow.id,
        endpointUrl: versionRow.endpoint_url,
        connection: versionRow.connection_json,
        authType: versionRow.auth_type,
        authRef: versionRow.auth_ref,
        timeoutMs: versionRow.timeout_ms,
        retry: versionRow.retry_json,
        circuitBreaker: versionRow.circuit_breaker_json,
        rateLimit: versionRow.rate_limit_json,
        slaTier: versionRow.sla_tier,
        costModel: versionRow.cost_model_json,
        compliance: versionRow.compliance_json,
        healthcheck: versionRow.healthcheck_json
      });
    }

    if (errors.length) {
      await logAudit(req, 'RESOLVE_FAILED', { capabilityKey, capabilityVersion, env, errors }, null, env);
      return res.status(422).json({ message: 'Resolve failed', errors, resolved });
    }

    await logAudit(req, 'RESOLVED', { capabilityKey, capabilityVersion, env, count: resolved.length }, null, env);
    return res.json({ resolved });
  } catch (error) {
    await logAudit(req, 'RESOLVE_FAILED', { error: error.message }, null, req.body?.env || null);
    return res.status(500).json({ message: 'Unable to resolve resources', error: error.message });
  }
});

router.get('/audit', ensureRead, async (req, res) => {
  try {
    const values = [];
    const filters = ['1=1'];

    if (req.query.from) {
      values.push(req.query.from);
      filters.push(`created_at >= $${values.length}`);
    }
    if (req.query.to) {
      values.push(req.query.to);
      filters.push(`created_at <= $${values.length}`);
    }
    if (req.query.resourceKey) {
      values.push(req.query.resourceKey);
      filters.push(`resource_key = $${values.length}`);
    }
    if (req.query.eventType) {
      values.push(req.query.eventType);
      filters.push(`event_type = $${values.length}`);
    }

    const result = await pool.query(
      `
        SELECT *
        FROM resource_registry.resource_audit_events
        WHERE ${filters.join(' AND ')}
        ORDER BY created_at DESC
        LIMIT 200
      `,
      values
    );

    return res.json({ items: result.rows, total: result.rows.length });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list audit events', error: error.message });
  }
});

export default router;
