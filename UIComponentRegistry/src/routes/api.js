import express from 'express';
import pool from '../db.js';

const router = express.Router();

/* ── Helpers ───────────────────────────────────────────────────────────── */

function actor(req) {
  return {
    actor: req.header('x-actor-id') || 'anonymous',
    actorRole: (req.header('x-role') || 'agent').toLowerCase(),
  };
}

function requireRole(req, res, roles = ['admin', 'tech_lead']) {
  const role = (req.header('x-role') || '').toLowerCase();
  if (!roles.includes(role)) {
    res.status(403).json({ message: `Requires role: ${roles.join(' or ')}`, role });
    return false;
  }
  return true;
}

async function addAudit(eventType, req, componentId, componentVersionId, payload = {}) {
  const a = actor(req);
  await pool.query(
    `INSERT INTO ui_component_audit (event_type, actor, actor_role, component_id, component_version_id, payload_json)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [eventType, a.actor, a.actorRole, componentId, componentVersionId, JSON.stringify(payload)]
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   COMPONENT CRUD
   ══════════════════════════════════════════════════════════════════════════ */

// List components
router.get('/components', async (req, res) => {
  try {
    const { domain, category, q } = req.query;
    const conditions = ['c.deleted_at IS NULL'];
    const values = [];
    let idx = 1;

    if (domain) { conditions.push(`c.domain = $${idx++}`); values.push(domain); }
    if (category) { conditions.push(`c.category = $${idx++}::ui_component_category`); values.push(category); }
    if (q) {
      conditions.push(`(c.component_code ILIKE $${idx} OR c.name ILIKE $${idx})`);
      values.push(`%${q}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT c.*,
              (SELECT COUNT(*) FROM ui_component_versions v WHERE v.component_id = c.id) AS version_count,
              (SELECT COUNT(*) FROM ui_component_versions v WHERE v.component_id = c.id AND v.is_active = true) AS has_active
       FROM ui_components c ${where}
       ORDER BY c.created_at DESC`,
      values
    );
    return res.json({ items: result.rows });
  } catch (err) {
    console.error('GET /components error:', err);
    return res.status(500).json({ message: err.message });
  }
});

// Get single component
router.get('/components/:componentId', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM ui_components WHERE id = $1 AND deleted_at IS NULL',
      [req.params.componentId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Component not found' });
    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Create component
router.post('/components', async (req, res) => {
  try {
    const { componentCode, name, category, domain, ownerTeam, description, tags, capabilityKey } = req.body;
    if (!componentCode || !name || !domain || !ownerTeam) {
      return res.status(400).json({ message: 'componentCode, name, domain, ownerTeam are required' });
    }

    const result = await pool.query(
      `INSERT INTO ui_components (component_code, name, category, domain, owner_team, description, tags, capability_key)
       VALUES ($1, $2, $3::ui_component_category, $4, $5, $6, $7, $8)
       RETURNING *`,
      [componentCode, name, category || 'CUSTOM', domain, ownerTeam, description || null, tags || [], capabilityKey || null]
    );

    await addAudit('component.created', req, result.rows[0].id, null, { componentCode, name, domain });
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'component_code already exists' });
    return res.status(500).json({ message: err.message });
  }
});

// Update component
router.put('/components/:componentId', async (req, res) => {
  try {
    const { name, category, domain, ownerTeam, description, tags, capabilityKey } = req.body;
    const result = await pool.query(
      `UPDATE ui_components SET
         name = COALESCE($2, name),
         category = COALESCE($3::ui_component_category, category),
         domain = COALESCE($4, domain),
         owner_team = COALESCE($5, owner_team),
         description = COALESCE($6, description),
         tags = COALESCE($7, tags),
         capability_key = COALESCE($8, capability_key)
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING *`,
      [req.params.componentId, name, category, domain, ownerTeam, description, tags, capabilityKey]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Component not found' });
    await addAudit('component.updated', req, req.params.componentId, null, req.body);
    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Delete component (soft)
router.delete('/components/:componentId', async (req, res) => {
  try {
    if (!requireRole(req, res)) return;
    const { componentId } = req.params;

    const active = await pool.query(
      `SELECT id FROM ui_component_versions WHERE component_id = $1 AND status = 'ACTIVE'`,
      [componentId]
    );
    if (active.rowCount > 0) {
      return res.status(409).json({ message: 'Cannot delete component with ACTIVE versions. Deprecate them first.' });
    }

    const result = await pool.query(
      'UPDATE ui_components SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL RETURNING id',
      [componentId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Component not found' });
    await addAudit('component.deleted', req, componentId, null);
    return res.json({ deleted: true });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   VERSION LIFECYCLE
   ══════════════════════════════════════════════════════════════════════════ */

// List versions
router.get('/components/:componentId/versions', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM ui_component_versions WHERE component_id = $1 ORDER BY created_at DESC`,
      [req.params.componentId]
    );
    return res.json({ items: result.rows });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Get version detail (includes actions)
router.get('/components/:componentId/versions/:versionId', async (req, res) => {
  try {
    const version = await pool.query(
      'SELECT * FROM ui_component_versions WHERE id = $1 AND component_id = $2',
      [req.params.versionId, req.params.componentId]
    );
    if (!version.rowCount) return res.status(404).json({ message: 'Version not found' });

    const actions = await pool.query(
      'SELECT * FROM ui_component_actions WHERE component_version_id = $1 ORDER BY display_order ASC',
      [req.params.versionId]
    );

    return res.json({ ...version.rows[0], actions: actions.rows });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Create DRAFT version
router.post('/components/:componentId/versions', async (req, res) => {
  try {
    const { componentId } = req.params;
    const { version, notes, schemaJson, uiContractJson } = req.body;

    const comp = await pool.query('SELECT id FROM ui_components WHERE id = $1 AND deleted_at IS NULL', [componentId]);
    if (!comp.rowCount) return res.status(404).json({ message: 'Component not found' });

    // Auto-calculate version if not provided
    let versionStr = version;
    if (!versionStr) {
      const maxV = await pool.query(
        `SELECT COALESCE(MAX(CAST(version AS INTEGER)), 0) AS max_v FROM ui_component_versions WHERE component_id = $1`,
        [componentId]
      );
      versionStr = String((maxV.rows[0].max_v || 0) + 1);
    }

    const a = actor(req);
    const result = await pool.query(
      `INSERT INTO ui_component_versions (component_id, version, status, is_active, schema_json, ui_contract_json, notes, created_by)
       VALUES ($1, $2, 'DRAFT', false, $3::jsonb, $4::jsonb, $5, $6)
       RETURNING *`,
      [componentId, versionStr, JSON.stringify(schemaJson || {}), JSON.stringify(uiContractJson || { sections: [] }), notes || null, a.actor]
    );

    await addAudit('version.created', req, componentId, result.rows[0].id, { version: versionStr });
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'Version already exists' });
    return res.status(500).json({ message: err.message });
  }
});

// Update DRAFT version
router.put('/components/:componentId/versions/:versionId', async (req, res) => {
  try {
    const { versionId } = req.params;
    const current = await pool.query('SELECT * FROM ui_component_versions WHERE id = $1', [versionId]);
    if (!current.rowCount) return res.status(404).json({ message: 'Version not found' });
    if (current.rows[0].status !== 'DRAFT') {
      return res.status(400).json({ message: 'Only DRAFT versions can be updated' });
    }

    const { schemaJson, uiContractJson, notes } = req.body;
    const result = await pool.query(
      `UPDATE ui_component_versions SET
         schema_json = COALESCE($2::jsonb, schema_json),
         ui_contract_json = COALESCE($3::jsonb, ui_contract_json),
         notes = COALESCE($4, notes)
       WHERE id = $1
       RETURNING *`,
      [versionId, schemaJson ? JSON.stringify(schemaJson) : null, uiContractJson ? JSON.stringify(uiContractJson) : null, notes]
    );

    await addAudit('version.updated', req, req.params.componentId, versionId);
    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Publish version (DRAFT → ACTIVE)
router.post('/components/:componentId/versions/:versionId/publish', async (req, res) => {
  try {
    if (!requireRole(req, res)) return;
    const { componentId, versionId } = req.params;

    const current = await pool.query('SELECT * FROM ui_component_versions WHERE id = $1', [versionId]);
    if (!current.rowCount) return res.status(404).json({ message: 'Version not found' });
    if (current.rows[0].status !== 'DRAFT') {
      return res.status(400).json({ message: 'Only DRAFT versions can be published' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Deprecate previous ACTIVE versions
      await client.query(
        `UPDATE ui_component_versions
         SET status = 'DEPRECATED', is_active = false, deprecated_at = now()
         WHERE component_id = $1 AND is_active = true AND id <> $2`,
        [componentId, versionId]
      );

      // Activate this version
      const published = await client.query(
        `UPDATE ui_component_versions
         SET status = 'ACTIVE', is_active = true, published_at = now()
         WHERE id = $1
         RETURNING *`,
        [versionId]
      );

      await client.query('COMMIT');
      await addAudit('version.published', req, componentId, versionId);
      return res.json(published.rows[0]);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Deprecate version (ACTIVE → DEPRECATED)
router.post('/components/:componentId/versions/:versionId/deprecate', async (req, res) => {
  try {
    if (!requireRole(req, res)) return;
    const { versionId } = req.params;

    const result = await pool.query(
      `UPDATE ui_component_versions
       SET status = 'DEPRECATED', is_active = false, deprecated_at = now()
       WHERE id = $1 AND status = 'ACTIVE'
       RETURNING *`,
      [versionId]
    );
    if (!result.rowCount) return res.status(400).json({ message: 'Version is not ACTIVE' });
    await addAudit('version.deprecated', req, req.params.componentId, versionId);
    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   ACTIONS
   ══════════════════════════════════════════════════════════════════════════ */

// List actions
router.get('/components/:componentId/versions/:versionId/actions', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM ui_component_actions WHERE component_version_id = $1 ORDER BY display_order ASC',
      [req.params.versionId]
    );
    return res.json({ items: result.rows });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Add action
router.post('/components/:componentId/versions/:versionId/actions', async (req, res) => {
  try {
    const { versionId, componentId } = req.params;
    const ver = await pool.query('SELECT status FROM ui_component_versions WHERE id = $1', [versionId]);
    if (!ver.rowCount) return res.status(404).json({ message: 'Version not found' });
    if (ver.rows[0].status !== 'DRAFT') return res.status(400).json({ message: 'Only DRAFT versions can be modified' });

    const { actionKey, label, capabilityKey, inputSchemaJson, confirmationRequired, displayOrder, style } = req.body;
    if (!actionKey || !label || !capabilityKey) {
      return res.status(400).json({ message: 'actionKey, label, capabilityKey are required' });
    }

    const result = await pool.query(
      `INSERT INTO ui_component_actions (component_version_id, action_key, label, capability_key, input_schema_json, confirmation_required, display_order, style)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
       RETURNING *`,
      [versionId, actionKey, label, capabilityKey, JSON.stringify(inputSchemaJson || {}), confirmationRequired || false, displayOrder || 10, style || 'primary']
    );

    await addAudit('action.created', req, componentId, versionId, { actionKey, capabilityKey });
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'action_key already exists for this version' });
    return res.status(500).json({ message: err.message });
  }
});

// Update action
router.put('/components/:componentId/versions/:versionId/actions/:actionId', async (req, res) => {
  try {
    const { versionId, actionId } = req.params;
    const ver = await pool.query('SELECT status FROM ui_component_versions WHERE id = $1', [versionId]);
    if (!ver.rowCount) return res.status(404).json({ message: 'Version not found' });
    if (ver.rows[0].status !== 'DRAFT') return res.status(400).json({ message: 'Only DRAFT versions can be modified' });

    const { label, capabilityKey, inputSchemaJson, confirmationRequired, displayOrder, style } = req.body;
    const result = await pool.query(
      `UPDATE ui_component_actions SET
         label = COALESCE($2, label),
         capability_key = COALESCE($3, capability_key),
         input_schema_json = COALESCE($4::jsonb, input_schema_json),
         confirmation_required = COALESCE($5, confirmation_required),
         display_order = COALESCE($6, display_order),
         style = COALESCE($7, style)
       WHERE id = $1
       RETURNING *`,
      [actionId, label, capabilityKey, inputSchemaJson ? JSON.stringify(inputSchemaJson) : null, confirmationRequired, displayOrder, style]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Action not found' });
    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Delete action
router.delete('/components/:componentId/versions/:versionId/actions/:actionId', async (req, res) => {
  try {
    const { versionId, actionId, componentId } = req.params;
    const ver = await pool.query('SELECT status FROM ui_component_versions WHERE id = $1', [versionId]);
    if (!ver.rowCount) return res.status(404).json({ message: 'Version not found' });
    if (ver.rows[0].status !== 'DRAFT') return res.status(400).json({ message: 'Only DRAFT versions can be modified' });

    const result = await pool.query('DELETE FROM ui_component_actions WHERE id = $1 RETURNING id', [actionId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Action not found' });
    await addAudit('action.deleted', req, componentId, versionId, { actionId });
    return res.json({ deleted: true });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   BINDINGS
   ══════════════════════════════════════════════════════════════════════════ */

// List bindings for a version
router.get('/components/:componentId/versions/:versionId/bindings', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM ui_component_bindings WHERE component_version_id = $1 ORDER BY priority DESC, created_at DESC',
      [req.params.versionId]
    );
    return res.json({ items: result.rows });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Add binding
router.post('/components/:componentId/versions/:versionId/bindings', async (req, res) => {
  try {
    const { versionId, componentId } = req.params;
    const { tenantId, domainCode, productKey, journeyCode, stageCode, capabilityCode, priority } = req.body;

    const result = await pool.query(
      `INSERT INTO ui_component_bindings (component_version_id, tenant_id, domain_code, product_key, journey_code, stage_code, capability_code, priority)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [versionId, tenantId || null, domainCode || null, productKey || null, journeyCode || null, stageCode || null, capabilityCode || null, priority || 0]
    );

    await addAudit('binding.created', req, componentId, versionId, { domainCode, capabilityCode });
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Update binding
router.put('/bindings/:bindingId', async (req, res) => {
  try {
    const { tenantId, domainCode, productKey, journeyCode, stageCode, capabilityCode, priority, isActive } = req.body;
    const result = await pool.query(
      `UPDATE ui_component_bindings SET
         tenant_id = COALESCE($2, tenant_id),
         domain_code = COALESCE($3, domain_code),
         product_key = COALESCE($4, product_key),
         journey_code = COALESCE($5, journey_code),
         stage_code = COALESCE($6, stage_code),
         capability_code = COALESCE($7, capability_code),
         priority = COALESCE($8, priority),
         is_active = COALESCE($9, is_active)
       WHERE id = $1
       RETURNING *`,
      [req.params.bindingId, tenantId, domainCode, productKey, journeyCode, stageCode, capabilityCode, priority, isActive]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Binding not found' });
    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Delete binding
router.delete('/bindings/:bindingId', async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM ui_component_bindings WHERE id = $1 RETURNING id', [req.params.bindingId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Binding not found' });
    return res.json({ deleted: true });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   RESOLVER — GET /api/ui/resolve
   ══════════════════════════════════════════════════════════════════════════ */

router.get('/ui/resolve', async (req, res) => {
  try {
    const { tenant_id, domain_code, product_key, journey_code, stage_code, capability_code } = req.query;

    const result = await pool.query(
      `SELECT
        b.id AS binding_id,
        c.id AS component_id,
        c.component_code,
        c.name AS component_name,
        c.category,
        cv.id AS version_id,
        cv.version AS component_version,
        cv.schema_json,
        cv.ui_contract_json,
        b.tenant_id,
        b.domain_code,
        b.product_key,
        b.journey_code,
        b.stage_code,
        b.capability_code,
        b.priority,
        (
          CASE WHEN b.tenant_id IS NOT NULL AND b.tenant_id = $1 THEN 100 ELSE 0 END
          + CASE WHEN b.capability_code IS NOT NULL AND b.capability_code = $6 THEN 16 ELSE 0 END
          + CASE WHEN b.stage_code IS NOT NULL AND b.stage_code = $5 THEN 8 ELSE 0 END
          + CASE WHEN b.journey_code IS NOT NULL AND b.journey_code = $4 THEN 4 ELSE 0 END
          + CASE WHEN b.product_key IS NOT NULL AND b.product_key = $3 THEN 2 ELSE 0 END
          + CASE WHEN b.domain_code IS NOT NULL AND b.domain_code = $2 THEN 1 ELSE 0 END
          + COALESCE(b.priority, 0)
        ) AS match_score
      FROM ui_component_bindings b
      JOIN ui_component_versions cv ON cv.id = b.component_version_id
      JOIN ui_components c ON c.id = cv.component_id
      WHERE b.is_active = TRUE
        AND cv.status = 'ACTIVE'
        AND cv.is_active = TRUE
        AND c.deleted_at IS NULL
        AND (b.tenant_id IS NULL OR b.tenant_id = $1)
        AND (b.domain_code IS NULL OR b.domain_code = $2)
        AND (b.product_key IS NULL OR b.product_key = $3)
        AND (b.journey_code IS NULL OR b.journey_code = $4)
        AND (b.stage_code IS NULL OR b.stage_code = $5)
        AND (b.capability_code IS NULL OR b.capability_code = $6)
      ORDER BY match_score DESC
      LIMIT 1`,
      [tenant_id || null, domain_code || null, product_key || null, journey_code || null, stage_code || null, capability_code || null]
    );

    if (!result.rowCount) {
      return res.status(404).json({ message: 'No matching UI component found for the given context' });
    }

    const match = result.rows[0];

    // Load actions for the matched version
    const actions = await pool.query(
      'SELECT * FROM ui_component_actions WHERE component_version_id = $1 ORDER BY display_order ASC',
      [match.version_id]
    );

    return res.json({
      component_code: match.component_code,
      component_name: match.component_name,
      component_version: match.component_version,
      category: match.category,
      schema_json: match.schema_json,
      ui_contract: match.ui_contract_json,
      actions: actions.rows,
      binding: {
        id: match.binding_id,
        score: match.match_score,
        tenant_id: match.tenant_id,
        domain_code: match.domain_code,
        product_key: match.product_key,
        journey_code: match.journey_code,
        stage_code: match.stage_code,
        capability_code: match.capability_code,
      },
    });
  } catch (err) {
    console.error('Resolve error:', err);
    return res.status(500).json({ message: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   DRAFT AUTO-SAVE
   ══════════════════════════════════════════════════════════════════════════ */

router.put('/components/:componentId/versions/:versionId/draft', async (req, res) => {
  try {
    const { versionId } = req.params;
    const { draftDataJson } = req.body;
    const a = actor(req);

    await pool.query(
      `INSERT INTO ui_component_drafts (component_version_id, draft_data_json, saved_by, saved_at)
       VALUES ($1, $2::jsonb, $3, now())
       ON CONFLICT (component_version_id) DO UPDATE
       SET draft_data_json = $2::jsonb, saved_by = $3, saved_at = now()`,
      [versionId, JSON.stringify(draftDataJson || {}), a.actor]
    );
    return res.json({ saved: true, saved_at: new Date().toISOString() });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.get('/components/:componentId/versions/:versionId/draft', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM ui_component_drafts WHERE component_version_id = $1',
      [req.params.versionId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'No draft found' });
    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   PREVIEW
   ══════════════════════════════════════════════════════════════════════════ */

router.post('/components/:componentId/versions/:versionId/preview', async (req, res) => {
  try {
    const { versionId } = req.params;
    const { mockPayload } = req.body;

    const ver = await pool.query('SELECT schema_json, ui_contract_json FROM ui_component_versions WHERE id = $1', [versionId]);
    if (!ver.rowCount) return res.status(404).json({ message: 'Version not found' });

    const { schema_json, ui_contract_json } = ver.rows[0];
    const errors = [];

    // Basic schema validation: check required fields exist
    if (schema_json?.required && Array.isArray(schema_json.required) && mockPayload) {
      for (const field of schema_json.required) {
        if (!(field in mockPayload)) {
          errors.push(`Missing required field: ${field}`);
        }
      }
    }

    // Check ui_contract fields reference schema properties
    if (schema_json?.properties && ui_contract_json?.sections) {
      const schemaFields = new Set(Object.keys(schema_json.properties));
      for (const section of ui_contract_json.sections) {
        for (const field of (section.fields || [])) {
          const key = typeof field === 'string' ? field : field.key;
          if (key && !schemaFields.has(key)) {
            errors.push(`Layout field "${key}" not found in schema properties`);
          }
        }
      }
    }

    return res.json({
      valid: errors.length === 0,
      validationErrors: errors,
      schema: schema_json,
      contract: ui_contract_json,
      payload: mockPayload,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   AUDIT
   ══════════════════════════════════════════════════════════════════════════ */

router.get('/audit', async (req, res) => {
  try {
    const { componentId, eventType, page = 1, pageSize = 50 } = req.query;
    const conditions = [];
    const values = [];
    let idx = 1;

    if (componentId) { conditions.push(`component_id = $${idx++}`); values.push(componentId); }
    if (eventType) { conditions.push(`event_type = $${idx++}`); values.push(eventType); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (Number(page) - 1) * Number(pageSize);

    const [countResult, dataResult] = await Promise.all([
      pool.query(`SELECT COUNT(*) FROM ui_component_audit ${where}`, values),
      pool.query(`SELECT * FROM ui_component_audit ${where} ORDER BY created_at DESC LIMIT $${idx++} OFFSET $${idx++}`, [...values, Number(pageSize), offset]),
    ]);

    return res.json({
      items: dataResult.rows,
      total: Number(countResult.rows[0].count),
      page: Number(page),
      pageSize: Number(pageSize),
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

export default router;
