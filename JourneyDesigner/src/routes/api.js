import express from 'express';
import pool from '../db.js';
import { capabilityExists, listCapabilities, loadContext, resolveCapabilityVersion } from '../lib/integrations.js';
import { getByPath, setByPath } from '../lib/jsonpath.js';
import { evalCondition } from '../lib/rules.js';

const router = express.Router();

function actor(req) {
  return {
    actor: req.header('x-actor-id') || 'anonymous',
    actorRole: (req.header('x-role') || 'agent').toLowerCase()
  };
}

function requirePublisherRole(req, res) {
  const role = (req.header('x-role') || '').toLowerCase();
  if (!['admin', 'tech_lead'].includes(role)) {
    res.status(403).json({ message: 'Only admin or tech_lead can publish', role });
    return false;
  }
  return true;
}

async function addAudit(eventType, req, journeyId, journeyVersionId, payload = {}) {
  const a = actor(req);
  await pool.query(
    `
      INSERT INTO journey_audit_events (event_type, actor, actor_role, journey_id, journey_version_id, payload_json)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb)
    `,
    [eventType, a.actor, a.actorRole, journeyId, journeyVersionId, JSON.stringify(payload)]
  );
}

function validateGraphShape(graph) {
  const errors = [];

  if (!graph || typeof graph !== 'object') errors.push('graph_json must be an object');
  if (!graph?.startStageKey) errors.push('startStageKey is required');
  if (!Array.isArray(graph?.stages) || graph.stages.length === 0) errors.push('stages must be a non-empty array');

  if (Array.isArray(graph?.stages)) {
    const keys = new Set();
    for (const stage of graph.stages) {
      if (!stage.stageKey) errors.push('stage.stageKey is required');
      if (keys.has(stage.stageKey)) errors.push(`duplicate stageKey: ${stage.stageKey}`);
      keys.add(stage.stageKey);
      if (!stage.stageType) errors.push(`stageType missing for ${stage.stageKey}`);
    }

    if (!keys.has(graph.startStageKey)) {
      errors.push('startStageKey does not match any stage');
    }

    const startNode = graph.stages.find((s) => s.stageKey === graph.startStageKey);
    if (startNode && startNode.stageType !== 'START') {
      errors.push('startStageKey must point to stageType START');
    }

    const transitions = Array.isArray(graph.transitions) ? graph.transitions : [];
    for (const transition of transitions) {
      if (!keys.has(transition.from)) errors.push(`transition.from not found: ${transition.from}`);
      if (!keys.has(transition.to)) errors.push(`transition.to not found: ${transition.to}`);
    }
  }

  return errors;
}

async function validateCapabilities(graph, role) {
  const warnings = [];
  const missing = [];

  const stages = Array.isArray(graph?.stages) ? graph.stages : [];
  for (const stage of stages) {
    const capabilities = Array.isArray(stage.capabilities) ? stage.capabilities : [];
    for (const cap of capabilities) {
      if (!cap.capabilityKey) {
        missing.push({ stageKey: stage.stageKey, reason: 'capabilityKey missing' });
        continue;
      }

      // eslint-disable-next-line no-await-in-loop
      const exists = await capabilityExists(cap.capabilityKey, role);
      if (!exists) {
        missing.push({ stageKey: stage.stageKey, capabilityKey: cap.capabilityKey });
      }
    }
  }

  if (missing.length > 0) {
    warnings.push('Some capabilities do not exist in registry');
  }

  return { warnings, missing };
}

async function syncGraphToTables(client, journeyVersionId, graph) {
  await client.query('DELETE FROM stage_capabilities WHERE journey_version_id = $1', [journeyVersionId]);
  await client.query('DELETE FROM journey_transitions WHERE journey_version_id = $1', [journeyVersionId]);
  await client.query('DELETE FROM journey_stages WHERE journey_version_id = $1', [journeyVersionId]);

  const stages = Array.isArray(graph?.stages) ? graph.stages : [];
  const transitions = Array.isArray(graph?.transitions) ? graph.transitions : [];

  for (const stage of stages) {
    await client.query(
      `
        INSERT INTO journey_stages (journey_version_id, stage_key, stage_name, stage_type, description, entry_rules_json, exit_rules_json, ui_position_json)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb)
      `,
      [
        journeyVersionId,
        stage.stageKey,
        stage.stageName || stage.stageKey,
        stage.stageType || 'NORMAL',
        stage.description || null,
        JSON.stringify(stage.entryRules || null),
        JSON.stringify(stage.exitRules || null),
        JSON.stringify(stage.uiPosition || null)
      ]
    );

    const caps = Array.isArray(stage.capabilities) ? stage.capabilities : [];
    for (const cap of caps) {
      await client.query(
        `
          INSERT INTO stage_capabilities (
            journey_version_id, stage_key, capability_key, capability_version_selector, required,
            order_index, gate_json, input_mapping_json, policy_bundle_ref, fallback_json
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10::jsonb)
        `,
        [
          journeyVersionId,
          stage.stageKey,
          cap.capabilityKey,
          cap.selector || 'active',
          cap.required !== false,
          Number(cap.orderIndex || 10),
          JSON.stringify(cap.gate || { type: 'ALWAYS' }),
          JSON.stringify(cap.inputMapping || []),
          cap.policyBundleRef || null,
          JSON.stringify(cap.fallback || null)
        ]
      );
    }
  }

  for (const t of transitions) {
    await client.query(
      `
        INSERT INTO journey_transitions (journey_version_id, from_stage_key, to_stage_key, condition_json, priority, description)
        VALUES ($1, $2, $3, $4::jsonb, $5, $6)
      `,
      [journeyVersionId, t.from, t.to, JSON.stringify(t.condition || null), Number(t.priority || 1), t.description || null]
    );
  }
}

router.post('/journeys', async (req, res) => {
  try {
    const { name, domain, productKey, description = '', ownerTeam, assistantId } = req.body || {};
    if (!name || !domain || !productKey || !ownerTeam) {
      return res.status(400).json({ message: 'Missing required fields: name, domain, productKey, ownerTeam' });
    }

    const product = await pool.query(
      'SELECT product_key FROM products WHERE product_key = $1 AND is_active = true',
      [productKey]
    );
    if (!product.rowCount) {
      return res.status(400).json({ message: 'Invalid productKey: product does not exist or is inactive' });
    }

    const created = await pool.query(
      `
        INSERT INTO journeys (name, domain, product_key, description, owner_team, assistant_id)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `,
      [name, domain, productKey, description, ownerTeam, assistantId || null]
    );

    await addAudit('journey.create', req, created.rows[0].id, null, created.rows[0]);
    return res.status(201).json(created.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create journey', error: error.message });
  }
});

router.put('/journeys/:journeyId', async (req, res) => {
  try {
    const { name, domain, productKey, description, ownerTeam, assistantId } = req.body || {};
    const result = await pool.query(
      `UPDATE journeys SET
        name = COALESCE($2, name),
        domain = COALESCE($3, domain),
        product_key = COALESCE($4, product_key),
        description = COALESCE($5, description),
        owner_team = COALESCE($6, owner_team),
        assistant_id = $7
       WHERE id = $1 AND deleted_at IS NULL RETURNING *`,
      [req.params.journeyId, name, domain, productKey, description, ownerTeam, assistantId !== undefined ? assistantId : null]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Journey not found' });
    await addAudit('journey.update', req, result.rows[0].id, null, result.rows[0]);
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update journey', error: error.message });
  }
});

router.get('/journeys', async (req, res) => {
  try {
    const values = [];
    const filters = ['j.deleted_at IS NULL'];

    if (req.query.domain) {
      values.push(req.query.domain);
      filters.push(`j.domain = $${values.length}`);
    }
    if (req.query.productKey) {
      values.push(req.query.productKey);
      filters.push(`j.product_key = $${values.length}`);
    }

    const result = await pool.query(
      `
        SELECT
          j.id,
          j.name,
          j.domain,
          j.product_key,
          p.name AS product_name,
          j.description,
          j.owner_team,
          j.assistant_id,
          j.created_at,
          j.updated_at,
          av.version AS active_version,
          av.status AS version_status,
          av.is_active,
          av.published_at,
          (SELECT count(*) FROM journey_versions v2 WHERE v2.journey_id = j.id) AS version_count
        FROM journeys j
        LEFT JOIN products p ON p.product_key = j.product_key
        LEFT JOIN journey_versions av ON av.journey_id = j.id AND av.is_active = true
        WHERE ${filters.join(' AND ')}
        ORDER BY j.updated_at DESC
      `,
      values
    );

    return res.json({ items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list journeys', error: error.message });
  }
});

router.get('/journeys/:journeyId', async (req, res) => {
  try {
    const result = await pool.query(
      `
        SELECT j.*, p.name AS product_name
        FROM journeys j
        LEFT JOIN products p ON p.product_key = j.product_key
        WHERE j.id = $1 AND j.deleted_at IS NULL
      `,
      [req.params.journeyId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Journey not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get journey detail', error: error.message });
  }
});

router.delete('/journeys/:journeyId', async (req, res) => {
  try {
    const { actorRole } = actor(req);
    if (!['admin', 'tech_lead'].includes(actorRole)) {
      return res.status(403).json({ message: 'Only admin or tech_lead can delete journeys' });
    }

    // Check if journey exists and has no ACTIVE/published versions
    const journey = await pool.query('SELECT id FROM journeys WHERE id = $1 AND deleted_at IS NULL', [req.params.journeyId]);
    if (!journey.rowCount) return res.status(404).json({ message: 'Journey not found' });

    const activeVersions = await pool.query(
      `SELECT id FROM journey_versions WHERE journey_id = $1 AND status = 'ACTIVE'`,
      [req.params.journeyId]
    );
    if (activeVersions.rowCount > 0) {
      return res.status(409).json({ message: 'Cannot delete a journey with published (ACTIVE) versions. Deprecate them first.' });
    }

    // Soft-delete the journey
    await pool.query('UPDATE journeys SET deleted_at = NOW() WHERE id = $1', [req.params.journeyId]);
    await addAudit('journey.deleted', req, req.params.journeyId, null, {});

    return res.json({ deleted: true });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete journey', error: error.message });
  }
});

router.post('/products', async (req, res) => {
  try {
    const { productKey, name, domain, description = '', ownerTeam, isActive = true } = req.body || {};
    if (!productKey || !name || !domain || !ownerTeam) {
      return res.status(400).json({ message: 'Missing required fields: productKey, name, domain, ownerTeam' });
    }

    const created = await pool.query(
      `
        INSERT INTO products (product_key, name, domain, description, owner_team, is_active)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `,
      [productKey, name, domain, description, ownerTeam, isActive]
    );

    await addAudit('product.create', req, null, null, created.rows[0]);
    return res.status(201).json(created.rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ message: 'productKey already exists' });
    }
    return res.status(500).json({ message: 'Unable to create product', error: error.message });
  }
});

router.get('/products', async (req, res) => {
  try {
    const values = [];
    const filters = ['1=1'];

    if (req.query.domain) {
      values.push(req.query.domain);
      filters.push(`domain = $${values.length}`);
    }
    if (req.query.q) {
      values.push(`%${req.query.q}%`);
      filters.push(`(product_key ILIKE $${values.length} OR name ILIKE $${values.length})`);
    }
    if (req.query.activeOnly === 'true') {
      filters.push('is_active = true');
    }

    const result = await pool.query(
      `
        SELECT id, product_key, name, domain, description, owner_team, is_active, created_at, updated_at
        FROM products
        WHERE ${filters.join(' AND ')}
        ORDER BY updated_at DESC
      `,
      values
    );

    return res.json({ items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list products', error: error.message });
  }
});

router.get('/products/:productKey', async (req, res) => {
  try {
    const result = await pool.query(
      `
        SELECT id, product_key, name, domain, description, owner_team, is_active, created_at, updated_at
        FROM products
        WHERE product_key = $1
      `,
      [req.params.productKey]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Product not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get product detail', error: error.message });
  }
});

router.put('/products/:productKey', async (req, res) => {
  try {
    const current = await pool.query('SELECT * FROM products WHERE product_key = $1', [req.params.productKey]);
    if (!current.rowCount) return res.status(404).json({ message: 'Product not found' });

    const next = {
      name: req.body?.name ?? current.rows[0].name,
      domain: req.body?.domain ?? current.rows[0].domain,
      description: req.body?.description ?? current.rows[0].description,
      ownerTeam: req.body?.ownerTeam ?? current.rows[0].owner_team,
      isActive: req.body?.isActive ?? current.rows[0].is_active
    };

    const updated = await pool.query(
      `
        UPDATE products
        SET name = $2,
            domain = $3,
            description = $4,
            owner_team = $5,
            is_active = $6
        WHERE product_key = $1
        RETURNING *
      `,
      [req.params.productKey, next.name, next.domain, next.description, next.ownerTeam, next.isActive]
    );

    await addAudit('product.update', req, null, null, {
      productKey: req.params.productKey,
      updatedFields: Object.keys(req.body || {})
    });
    return res.json(updated.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update product', error: error.message });
  }
});

router.delete('/products/:productKey', async (req, res) => {
  try {
    const current = await pool.query('SELECT * FROM products WHERE product_key = $1', [req.params.productKey]);
    if (!current.rowCount) return res.status(404).json({ message: 'Product not found' });
    if (current.rows[0].is_active) return res.status(400).json({ message: 'Cannot delete active product. Deactivate it first.' });

    await pool.query('DELETE FROM products WHERE product_key = $1', [req.params.productKey]);
    await addAudit('product.delete', req, null, null, { productKey: req.params.productKey });
    return res.json({ message: 'Product deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete product', error: error.message });
  }
});

router.post('/journeys/:journeyId/versions', async (req, res) => {
  try {
    const { version, notes = null, graphJson = {} } = req.body || {};
    if (!version) return res.status(400).json({ message: 'version is required' });

    const journey = await pool.query('SELECT id FROM journeys WHERE id = $1 AND deleted_at IS NULL', [req.params.journeyId]);
    if (!journey.rowCount) return res.status(404).json({ message: 'Journey not found' });

    const createdBy = actor(req).actor;
    const created = await pool.query(
      `
        INSERT INTO journey_versions (journey_id, version, status, is_active, created_by, notes, graph_json)
        VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
        RETURNING *
      `,
      [req.params.journeyId, version, 'DRAFT', false, createdBy, notes, JSON.stringify(graphJson)]
    );

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await syncGraphToTables(client, created.rows[0].id, graphJson);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    await addAudit('journey.version.create', req, req.params.journeyId, created.rows[0].id, { version, notes });
    return res.status(201).json(created.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create draft version', error: error.message });
  }
});

router.get('/journeys/:journeyId/versions', async (req, res) => {
  try {
    const versions = await pool.query(
      `
        SELECT id, version, status, is_active, created_by, created_at, published_at, deprecated_at, notes
        FROM journey_versions
        WHERE journey_id = $1
        ORDER BY created_at DESC
      `,
      [req.params.journeyId]
    );

    return res.json({ items: versions.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list versions', error: error.message });
  }
});

router.get('/journeys/:journeyId/versions/:versionId', async (req, res) => {
  try {
    const version = await pool.query(
      'SELECT * FROM journey_versions WHERE id = $1 AND journey_id = $2',
      [req.params.versionId, req.params.journeyId]
    );
    if (!version.rowCount) return res.status(404).json({ message: 'Version not found' });
    return res.json(version.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get version detail', error: error.message });
  }
});

router.put('/journeys/:journeyId/versions/:versionId', async (req, res) => {
  try {
    const { graphJson = {}, notes = null } = req.body || {};

    const current = await pool.query(
      'SELECT * FROM journey_versions WHERE id = $1 AND journey_id = $2',
      [req.params.versionId, req.params.journeyId]
    );
    if (!current.rowCount) return res.status(404).json({ message: 'Version not found' });
    if (!['DRAFT', 'DEPRECATED'].includes(current.rows[0].status)) return res.status(400).json({ message: 'Only DRAFT or DEPRECATED versions can be updated' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        `
          UPDATE journey_versions
          SET graph_json = $2::jsonb,
              notes = $3
          WHERE id = $1
          RETURNING *
        `,
        [req.params.versionId, JSON.stringify(graphJson), notes ?? current.rows[0].notes]
      );

      await syncGraphToTables(client, req.params.versionId, graphJson);
      await client.query('COMMIT');

      await addAudit('journey.version.update', req, req.params.journeyId, req.params.versionId, {
        previousStatus: current.rows[0].status,
        notes
      });

      return res.json(updated.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update version graph', error: error.message });
  }
});

router.post('/journeys/:journeyId/versions/:versionId/validate', async (req, res) => {
  try {
    const role = actor(req).actorRole || 'admin';
    const version = await pool.query(
      'SELECT graph_json FROM journey_versions WHERE id = $1 AND journey_id = $2',
      [req.params.versionId, req.params.journeyId]
    );
    if (!version.rowCount) return res.status(404).json({ message: 'Version not found' });

    const graph = version.rows[0].graph_json || {};
    const errors = validateGraphShape(graph);
    const capabilityValidation = await validateCapabilities(graph, role);

    const validationResult = {
      ok: errors.length === 0 && capabilityValidation.missing.length === 0,
      errors,
      warnings: capabilityValidation.warnings,
      missingCapabilities: capabilityValidation.missing
    };

    await addAudit('journey.version.validate', req, req.params.journeyId, req.params.versionId, validationResult);
    return res.json(validationResult);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to validate graph', error: error.message });
  }
});

router.post('/journeys/:journeyId/versions/:versionId/publish', async (req, res) => {
  if (!requirePublisherRole(req, res)) return;

  try {
    const current = await pool.query(
      'SELECT * FROM journey_versions WHERE id = $1 AND journey_id = $2',
      [req.params.versionId, req.params.journeyId]
    );
    if (!current.rowCount) return res.status(404).json({ message: 'Version not found' });

    const validationErrors = validateGraphShape(current.rows[0].graph_json || {});
    if (validationErrors.length > 0) {
      return res.status(400).json({ message: 'Publish blocked: validate errors', errors: validationErrors });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `
          UPDATE journey_versions
          SET status = 'DEPRECATED', is_active = false, deprecated_at = now()
          WHERE journey_id = $1 AND is_active = true AND id <> $2
        `,
        [req.params.journeyId, req.params.versionId]
      );
      const published = await client.query(
        `
          UPDATE journey_versions
          SET status = 'ACTIVE', is_active = true, published_at = now()
          WHERE id = $1
          RETURNING *
        `,
        [req.params.versionId]
      );
      await client.query('COMMIT');

      await addAudit('journey.version.publish', req, req.params.journeyId, req.params.versionId, {
        version: published.rows[0].version,
        status: 'ACTIVE'
      });
      return res.json(published.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    return res.status(500).json({ message: 'Unable to publish version', error: error.message });
  }
});

// ─── Deprecate (deactivate) a version ────────────────────────────────────────
router.post('/journeys/:journeyId/versions/:versionId/deprecate', async (req, res) => {
  try {
    const role = req.headers['x-role'] || '';
    if (!['admin', 'tech_lead'].includes(role)) {
      return res.status(403).json({ message: 'Only admin or tech_lead can deprecate versions' });
    }

    const current = await pool.query(
      'SELECT * FROM journey_versions WHERE id = $1 AND journey_id = $2',
      [req.params.versionId, req.params.journeyId]
    );
    if (!current.rowCount) return res.status(404).json({ message: 'Version not found' });
    if (current.rows[0].status !== 'ACTIVE') {
      return res.status(400).json({ message: `Cannot deprecate a version with status ${current.rows[0].status}. Only ACTIVE versions can be deprecated.` });
    }

    const result = await pool.query(
      `UPDATE journey_versions SET status = 'DEPRECATED', is_active = false, deprecated_at = now() WHERE id = $1 RETURNING *`,
      [req.params.versionId]
    );

    await addAudit('journey.version.deprecate', req, req.params.journeyId, req.params.versionId, {
      version: result.rows[0].version,
      status: 'DEPRECATED'
    });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to deprecate version', error: error.message });
  }
});

async function resolveJourneyInternal(payload, req, simulation = false) {
  const {
    domain,
    productKey,
    actorRole,
    channel,
    intent = null,
    stageHint = null,
    context = {}
  } = payload || {};

  if (!domain || !productKey || !actorRole || !channel) {
    return { status: 400, body: { message: 'Missing required fields: domain, productKey, actorRole, channel' } };
  }

  const journey = await pool.query(
    `
      SELECT j.*, v.id AS version_id, v.version, v.graph_json
      FROM journeys j
      JOIN journey_versions v ON v.journey_id = j.id
      WHERE j.domain = $1
        AND j.product_key = $2
        AND j.deleted_at IS NULL
        AND v.is_active = true
        AND v.status = 'ACTIVE'
      ORDER BY v.published_at DESC NULLS LAST
      LIMIT 1
    `,
    [domain, productKey]
  );

  if (!journey.rowCount) {
    return { status: 404, body: { message: 'No ACTIVE journey version found for domain/productKey' } };
  }

  const data = journey.rows[0];
  const graph = data.graph_json || {};
  const stageKey = stageHint || graph.startStageKey;
  const stage = (graph.stages || []).find((s) => s.stageKey === stageKey);

  if (!stage) {
    return { status: 400, body: { message: 'Stage could not be resolved', stageHint, startStageKey: graph.startStageKey } };
  }

  const resolvedContext = simulation ? context : await loadContext(context, actorRole);
  const steps = [];

  const capabilities = [...(stage.capabilities || [])].sort((a, b) => Number(a.orderIndex || 10) - Number(b.orderIndex || 10));
  for (const capability of capabilities) {
    const gateType = (capability.gate?.type || 'ALWAYS').toUpperCase();
    const condition = capability.gate?.condition;

    let gatePass = true;
    if (gateType === 'CONDITION') {
      gatePass = evalCondition(condition, { context: resolvedContext, intent, channel, actorRole });
    }
    if (gateType === 'MANUAL_APPROVAL') {
      gatePass = false;
    }

    if (!gatePass) {
      continue;
    }

    const selector = capability.selector || 'active';
    // eslint-disable-next-line no-await-in-loop
    const resolvedVersion = await resolveCapabilityVersion(capability.capabilityKey, selector, actorRole);

    const mappedInput = {};
    const mappings = Array.isArray(capability.inputMapping) ? capability.inputMapping : [];
    for (const m of mappings) {
      let mappedValue;
      if (m.source === 'CONTEXT') {
        mappedValue = getByPath(resolvedContext, m.path);
      } else if (m.source === 'CONSTANT') {
        mappedValue = m.value;
      } else if (m.source === 'STEP_OUTPUT') {
        mappedValue = null;
      }
      setByPath(mappedInput, m.target || 'input.value', mappedValue);
    }

    steps.push({
      capabilityKey: capability.capabilityKey,
      selector,
      resolvedVersion: resolvedVersion || null,
      required: capability.required !== false,
      orderIndex: Number(capability.orderIndex || 10),
      gate: capability.gate || { type: 'ALWAYS' },
      inputMapping: capability.inputMapping || [],
      policyBundleRef: capability.policyBundleRef || null,
      fallback: capability.fallback || null,
      inputPreview: mappedInput
    });
  }

  const transitionCandidates = (graph.transitions || [])
    .filter((t) => t.from === stage.stageKey)
    .sort((a, b) => Number(a.priority || 1) - Number(b.priority || 1))
    .map((t) => ({
      from: t.from,
      to: t.to,
      priority: Number(t.priority || 1),
      condition: t.condition || null,
      conditionPass: t.condition ? evalCondition(t.condition, { context: resolvedContext, intent, channel, actorRole }) : true
    }));

  const response = {
    journey: {
      id: data.id,
      name: data.name,
      domain: data.domain,
      productKey: data.product_key,
      ownerTeam: data.owner_team
    },
    version: {
      id: data.version_id,
      version: data.version,
      status: 'ACTIVE'
    },
    stage: {
      stageKey: stage.stageKey,
      stageName: stage.stageName,
      stageType: stage.stageType,
      llmAssist: stage.llmAssist || false,
      promptTemplate: stage.promptTemplate || null
    },
    executionBlueprint: {
      steps,
      transitionCandidates,
      constraints: {
        actorRole,
        channel,
        intent
      },
      decisionExplain: {
        selectedBy: stageHint ? 'stageHint' : 'startStageKey',
        simulation,
        capabilitiesEvaluated: capabilities.length,
        capabilitiesSelected: steps.length
      }
    }
  };

  await addAudit(simulation ? 'journey.simulate' : 'journey.resolve', req, data.id, data.version_id, {
    stageKey,
    simulation,
    steps: steps.length
  });

  return { status: 200, body: response };
}

router.post('/journey/resolve', async (req, res) => {
  try {
    const result = await resolveJourneyInternal(req.body || {}, req, false);
    return res.status(result.status).json(result.body);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to resolve journey', error: error.message });
  }
});

router.post('/journey/simulate', async (req, res) => {
  try {
    const result = await resolveJourneyInternal(req.body || {}, req, true);
    return res.status(result.status).json(result.body);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to simulate journey', error: error.message });
  }
});

router.get('/capabilities/catalog', async (req, res) => {
  try {
    const role = actor(req).actorRole || 'admin';
    const search = req.query.search || '';
    const response = await listCapabilities(role, search);
    return res.status(response.status).json(response.body);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to proxy capabilities catalog', error: error.message });
  }
});

// GET /api/audit — list journey audit events with filters
router.get('/audit', async (req, res) => {
  try {
    const conditions = [];
    const params = [];
    let idx = 1;

    if (req.query.from) { conditions.push(`created_at >= $${idx++}`); params.push(req.query.from); }
    if (req.query.to) { conditions.push(`created_at <= $${idx++}`); params.push(req.query.to); }
    if (req.query.journeyId) { conditions.push(`journey_id = $${idx++}`); params.push(req.query.journeyId); }
    if (req.query.eventType) { conditions.push(`event_type = $${idx++}`); params.push(req.query.eventType); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    params.push(limit);

    const { rows } = await pool.query(
      `SELECT id, event_type, actor, actor_role, journey_id, journey_version_id, payload_json, created_at
       FROM journey_audit_events ${where}
       ORDER BY created_at DESC
       LIMIT $${idx++}`,
      params
    );

    return res.json({ items: rows, total: rows.length });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list audit events', error: error.message });
  }
});

export default router;
