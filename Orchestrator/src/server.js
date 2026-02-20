import express from 'express';
import dotenv from 'dotenv';
import pool from './db.js';
import { runMigrations } from './migrate.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 4300);
const capabilityRegistryBaseUrl = process.env.CAPABILITY_REGISTRY_BASE_URL || 'http://localhost:4200';
const contextServerBaseUrl = process.env.CONTEXT_SERVER_BASE_URL || 'http://localhost:4000';

app.use(express.json({ limit: '2mb' }));

function getHeaders(role, actorId = 'orchestrator-service') {
  return {
    'Content-Type': 'application/json',
    'x-role': role || 'admin',
    'x-actor-id': actorId,
    'x-actor-type': 'service'
  };
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  const raw = await response.text();
  let body;
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    body = { raw };
  }
  return { status: response.status, body };
}

function parsePagination(query) {
  const page = Math.max(1, Number(query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize || 20)));
  const offset = (page - 1) * pageSize;
  return { page, pageSize, offset };
}

async function insertEvent(planId, stepId, eventType, eventData = {}) {
  await pool.query(
    `
      INSERT INTO execution_plan_events (plan_id, step_id, event_type, event_data)
      VALUES ($1, $2, $3, $4::jsonb)
    `,
    [planId, stepId, eventType, JSON.stringify(eventData)]
  );
}

async function resolveCapability(intent, role, actorId) {
  const list = await fetchJson(
    `${capabilityRegistryBaseUrl}/capabilities?search=${encodeURIComponent(intent)}&status=ACTIVE&page=1&pageSize=50`,
    { headers: getHeaders(role, actorId) }
  );

  if (list.status !== 200 || !Array.isArray(list.body.items) || list.body.items.length === 0) {
    return null;
  }

  const exact = list.body.items.find((item) => item.capability_key === intent);
  const selected = exact || list.body.items[0];

  const versions = await fetchJson(
    `${capabilityRegistryBaseUrl}/capabilities/${encodeURIComponent(selected.capability_key)}/versions`,
    { headers: getHeaders(role, actorId) }
  );

  if (versions.status !== 200 || !Array.isArray(versions.body.items) || versions.body.items.length === 0) {
    return null;
  }

  const activeVersion = versions.body.items.find((v) => v.status === 'ACTIVE');
  const selectedVersion = activeVersion || versions.body.items[0];

  return {
    capability_key: selected.capability_key,
    version: selectedVersion.version
  };
}

async function loadContext(contextInput) {
  if (!contextInput || typeof contextInput !== 'object') return {};

  if (contextInput.cpf) {
    const contextResponse = await fetchJson(`${contextServerBaseUrl}/context/${encodeURIComponent(contextInput.cpf)}`);
    if (contextResponse.status === 200) {
      return contextResponse.body;
    }
  }

  return contextInput;
}

async function createPlan({ intent, contextSnapshot, requestedBy, requestedRole, correlationId, steps }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const planInsert = await client.query(
      `
        INSERT INTO execution_plans (intent, status, context_snapshot, requested_by, requested_role, correlation_id)
        VALUES ($1, $2, $3::jsonb, $4, $5, $6)
        RETURNING plan_id, status, intent, correlation_id, started_at, created_at
      `,
      [intent, 'pending', JSON.stringify(contextSnapshot || {}), requestedBy, requestedRole, correlationId]
    );

    const plan = planInsert.rows[0];
    const createdSteps = [];

    for (const [index, step] of steps.entries()) {
      const stepInsert = await client.query(
        `
          INSERT INTO execution_plan_steps (plan_id, step_order, capability_key, capability_version, input, status)
          VALUES ($1, $2, $3, $4, $5::jsonb, $6)
          RETURNING step_id, step_order, capability_key, capability_version, input, status
        `,
        [plan.plan_id, index + 1, step.capability_key, step.version, JSON.stringify(step.input || {}), 'pending']
      );
      createdSteps.push(stepInsert.rows[0]);
    }

    await client.query('COMMIT');
    await insertEvent(plan.plan_id, null, 'plan.created', { intent, step_count: createdSteps.length });

    return { plan, steps: createdSteps };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function executePlan({ planId, steps, requestedRole, requestedBy, correlationId }) {
  await pool.query('UPDATE execution_plans SET status = $2, started_at = now() WHERE plan_id = $1', [planId, 'running']);
  await insertEvent(planId, null, 'plan.running', {});

  const outputs = [];

  for (const step of steps) {
    const stepStart = Date.now();

    await pool.query(
      'UPDATE execution_plan_steps SET status = $2, started_at = now() WHERE step_id = $1',
      [step.step_id, 'running']
    );
    await insertEvent(planId, step.step_id, 'step.running', {
      capability_key: step.capability_key,
      version: step.capability_version
    });

    const executionPayload = {
      capability_key: step.capability_key,
      version: step.capability_version,
      invocation_source: 'orchestrator',
      correlation_id: correlationId,
      idempotency_key: `${planId}:${step.step_order}`,
      requested_by: requestedBy,
      input_json: step.input
    };

    const execution = await fetchJson(`${capabilityRegistryBaseUrl}/execute`, {
      method: 'POST',
      headers: getHeaders(requestedRole, requestedBy || 'orchestrator-service'),
      body: JSON.stringify(executionPayload)
    });

    const duration = Date.now() - stepStart;
    const isSuccess = execution.status === 200 && execution.body?.status === 'SUCCEEDED';

    await pool.query(
      `
        UPDATE execution_plan_steps
        SET output = $2::jsonb,
            status = $3,
            error_message = $4,
            duration_ms = $5,
            completed_at = now()
        WHERE step_id = $1
      `,
      [
        step.step_id,
        JSON.stringify(execution.body || {}),
        isSuccess ? 'completed' : 'failed',
        isSuccess ? null : (execution.body?.error_message || execution.body?.message || 'Step execution failed'),
        duration
      ]
    );

    await insertEvent(planId, step.step_id, isSuccess ? 'step.completed' : 'step.failed', {
      duration_ms: duration,
      response_status: execution.status,
      response: execution.body
    });

    outputs.push({
      step_id: step.step_id,
      capability_key: step.capability_key,
      version: step.capability_version,
      status: isSuccess ? 'completed' : 'failed',
      duration_ms: duration,
      output: execution.body
    });

    if (!isSuccess) {
      await pool.query(
        `
          UPDATE execution_plans
          SET status = $2, error_message = $3, result = $4::jsonb, completed_at = now()
          WHERE plan_id = $1
        `,
        [planId, 'failed', execution.body?.error_message || execution.body?.message || 'Execution failed', JSON.stringify({ steps: outputs })]
      );
      await insertEvent(planId, step.step_id, 'plan.failed', { reason: 'step_failed' });

      return {
        plan_id: planId,
        status: 'failed',
        result: { steps: outputs }
      };
    }
  }

  const finalResult = { steps: outputs, final_output: outputs[outputs.length - 1]?.output || {} };
  await pool.query(
    `
      UPDATE execution_plans
      SET status = $2, result = $3::jsonb, completed_at = now()
      WHERE plan_id = $1
    `,
    [planId, 'completed', JSON.stringify(finalResult)]
  );
  await insertEvent(planId, null, 'plan.completed', { step_count: outputs.length });

  return {
    plan_id: planId,
    status: 'completed',
    result: finalResult
  };
}

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok', service: 'orchestrator' });
  } catch (error) {
    return res.status(500).json({ status: 'error', service: 'orchestrator', error: error.message });
  }
});

app.post('/orchestrate', async (req, res) => {
  try {
    const {
      intent,
      context = {},
      requested_by = 'anonymous',
      role = 'admin',
      correlation_id = null
    } = req.body || {};

    if (!intent) {
      return res.status(400).json({ message: 'intent is required' });
    }

    const resolved = await resolveCapability(intent, role, requested_by);
    if (!resolved) {
      return res.status(404).json({ message: 'No eligible capability found for intent', intent });
    }

    const contextSnapshot = await loadContext(context);
    const steps = [
      {
        capability_key: resolved.capability_key,
        version: resolved.version,
        input: {
          intent,
          context: contextSnapshot,
          correlation_id
        }
      }
    ];

    const planData = await createPlan({
      intent,
      contextSnapshot,
      requestedBy: requested_by,
      requestedRole: role,
      correlationId: correlation_id,
      steps
    });

    const executed = await executePlan({
      planId: planData.plan.plan_id,
      steps: planData.steps,
      requestedRole: role,
      requestedBy: requested_by,
      correlationId: correlation_id
    });

    return res.status(executed.status === 'completed' ? 200 : 500).json(executed);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to orchestrate intent', error: error.message });
  }
});

app.get('/plans', async (req, res) => {
  try {
    const { page, pageSize, offset } = parsePagination(req.query);
    const filters = [];
    const values = [];

    if (req.query.status) {
      values.push(req.query.status);
      filters.push(`status = $${values.length}`);
    }
    if (req.query.intent) {
      values.push(req.query.intent);
      filters.push(`intent = $${values.length}`);
    }

    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const query = `
      SELECT plan_id, intent, status, requested_by, requested_role, correlation_id, started_at, completed_at, created_at
      FROM execution_plans
      ${where}
      ORDER BY created_at DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}
    `;

    const result = await pool.query(query, [...values, pageSize, offset]);
    return res.json({ page, pageSize, items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list plans', error: error.message });
  }
});

app.get('/plans/:planId', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM execution_plans WHERE plan_id = $1', [req.params.planId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Plan not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get plan', error: error.message });
  }
});

app.get('/plans/:planId/steps', async (req, res) => {
  try {
    const steps = await pool.query(
      `
        SELECT step_id, plan_id, step_order, capability_key, capability_version, input, output, status,
               error_message, duration_ms, started_at, completed_at, created_at
        FROM execution_plan_steps
        WHERE plan_id = $1
        ORDER BY step_order ASC
      `,
      [req.params.planId]
    );
    return res.json({ plan_id: req.params.planId, items: steps.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list plan steps', error: error.message });
  }
});

app.post('/plans/:planId/retry', async (req, res) => {
  try {
    const plan = await pool.query('SELECT * FROM execution_plans WHERE plan_id = $1', [req.params.planId]);
    if (!plan.rowCount) return res.status(404).json({ message: 'Plan not found' });

    const current = plan.rows[0];
    const retryCorrelation = `${current.correlation_id || current.plan_id}-retry-${Date.now()}`;

    const retryRequest = {
      intent: current.intent,
      context: current.context_snapshot,
      requested_by: current.requested_by || 'retry-system',
      role: current.requested_role || 'admin',
      correlation_id: retryCorrelation
    };

    const resolved = await resolveCapability(retryRequest.intent, retryRequest.role, retryRequest.requested_by);
    if (!resolved) {
      return res.status(404).json({ message: 'No eligible capability found for retry', intent: retryRequest.intent });
    }

    const steps = [
      {
        capability_key: resolved.capability_key,
        version: resolved.version,
        input: {
          intent: retryRequest.intent,
          context: retryRequest.context,
          correlation_id: retryRequest.correlation_id,
          retry_of: current.plan_id
        }
      }
    ];

    const planData = await createPlan({
      intent: retryRequest.intent,
      contextSnapshot: retryRequest.context,
      requestedBy: retryRequest.requested_by,
      requestedRole: retryRequest.role,
      correlationId: retryRequest.correlation_id,
      steps
    });

    const executed = await executePlan({
      planId: planData.plan.plan_id,
      steps: planData.steps,
      requestedRole: retryRequest.role,
      requestedBy: retryRequest.requested_by,
      correlationId: retryRequest.correlation_id
    });

    return res.status(executed.status === 'completed' ? 200 : 500).json({
      retried_from: current.plan_id,
      ...executed
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to retry plan', error: error.message });
  }
});

runMigrations()
  .then(() => {
    app.listen(port, () => {
      console.log(`Orchestrator listening on port ${port}`);
    });
  })
  .catch((error) => {
    console.error('Migration failed:', error);
    process.exit(1);
  });
