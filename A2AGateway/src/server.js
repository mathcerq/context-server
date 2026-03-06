/**
 * A2A Gateway — server.js
 *
 * Exposes the Google A2A (Agent-to-Agent) protocol for the Contex Platform.
 * Each domain is an A2A Agent with its own Agent Card and JSON-RPC endpoint.
 *
 * A2A Protocol Endpoints:
 *   GET  /.well-known/agent.json              → Root Agent Card (lists domains)
 *   GET  /a2a/:domainCode/.well-known/agent.json → Domain Agent Card (lists skills)
 *   POST /a2a/:domainCode                     → JSON-RPC 2.0 (tasks/send, tasks/get, etc.)
 *
 * REST API (Governance Console):
 *   GET  /api/agents                          → List domain agents with task stats
 *   GET  /api/agents/:domainCode/card         → Get Agent Card for a domain
 *   GET  /api/tasks                           → List tasks (filters: domain, status, limit, offset)
 *   GET  /api/tasks/:id                       → Get task details
 *   GET  /api/stats                           → Aggregate stats (tasks by status, by domain)
 *   GET  /health                              → Health check
 */

import express from 'express';
import dotenv from 'dotenv';
import pool from './db.js';
import { runMigrations } from './migrate.js';
import { buildAgentCard, buildRootAgentCard } from './agent-card.js';
import { createJsonRpcRouter } from './jsonrpc.js';
import { a2aAuthMiddleware } from './auth.js';
import {
  handleSendMessage,
  handleGetTask,
  handleCancelTask,
  handleListTasks,
  handleCreatePushConfig,
  handleGetPushConfig,
  handleDeletePushConfig
} from './task-manager.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 4900);
const BASE_URL = process.env.A2A_BASE_URL || `http://localhost:${port}`;

app.use(express.json({ limit: '2mb' }));

// ── A2A Protocol version header ─────────────────────────────────────────────

app.use((req, res, next) => {
  res.setHeader('A2A-Version', '1.0');
  next();
});

// ── Health check ────────────────────────────────────────────────────────────

app.get('/health', async (_, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'a2a-gateway', version: '1.0.0' });
  } catch {
    res.status(500).json({ status: 'error', service: 'a2a-gateway' });
  }
});

// ── Agent Card discovery (public, no auth) ──────────────────────────────────

// Root Agent Card — lists all domain agents
app.get('/.well-known/agent.json', async (req, res) => {
  try {
    const domains = await getActiveDomains();
    const card = await buildRootAgentCard(domains, BASE_URL);
    res.json(card);
  } catch (err) {
    console.error('[A2A] Root Agent Card error:', err.message);
    res.status(500).json({ error: 'Failed to build root Agent Card' });
  }
});

// Domain Agent Card — lists skills (capabilities) for a specific domain
app.get('/a2a/:domainCode/.well-known/agent.json', async (req, res) => {
  try {
    const { domainCode } = req.params;
    const domain = await getDomain(domainCode);
    if (!domain) {
      return res.status(404).json({ error: `Domain not found: ${domainCode}` });
    }

    const card = await buildAgentCard(domainCode, domain, BASE_URL);
    res.json(card);
  } catch (err) {
    console.error(`[A2A] Agent Card error for ${req.params.domainCode}:`, err.message);
    res.status(500).json({ error: 'Failed to build Agent Card' });
  }
});

// ── JSON-RPC endpoint (authenticated) ───────────────────────────────────────

const rpcRouter = createJsonRpcRouter({
  'tasks/send':                        handleSendMessage,
  'tasks/get':                         handleGetTask,
  'tasks/cancel':                      handleCancelTask,
  'tasks/list':                        handleListTasks,
  'tasks/pushNotification/create':     handleCreatePushConfig,
  'tasks/pushNotification/get':        handleGetPushConfig,
  'tasks/pushNotification/delete':     handleDeletePushConfig,
});

app.post('/a2a/:domainCode', a2aAuthMiddleware, rpcRouter);

// ── REST API (Governance Console) ────────────────────────────────────────────

// List domain agents with task stats
app.get('/api/agents', async (req, res) => {
  try {
    const domains = await getActiveDomains();

    // Get task counts per domain
    const statsResult = await pool.query(
      `SELECT domain_code, status, COUNT(*)::int as count
       FROM a2a_tasks
       GROUP BY domain_code, status`
    );

    const statsMap = {};
    for (const row of statsResult.rows) {
      if (!statsMap[row.domain_code]) statsMap[row.domain_code] = { total: 0 };
      statsMap[row.domain_code][row.status] = row.count;
      statsMap[row.domain_code].total += row.count;
    }

    const agents = domains.map(d => ({
      domainCode: d.name,
      name: d.label || d.name,
      description: d.description,
      url: `${BASE_URL}/a2a/${d.name}`,
      cardUrl: `${BASE_URL}/a2a/${d.name}/.well-known/agent.json`,
      tasks: statsMap[d.name] || { total: 0 }
    }));

    res.json({ agents });
  } catch (err) {
    console.error('[API] /api/agents error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get Agent Card for a domain
app.get('/api/agents/:domainCode/card', async (req, res) => {
  try {
    const { domainCode } = req.params;
    const domain = await getDomain(domainCode);
    if (!domain) return res.status(404).json({ error: `Domain not found: ${domainCode}` });

    const card = await buildAgentCard(domainCode, domain, BASE_URL);
    res.json({ card });
  } catch (err) {
    console.error(`[API] Agent Card error for ${req.params.domainCode}:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

// List tasks with filters
app.get('/api/tasks', async (req, res) => {
  try {
    const { domain, status, limit = '50', offset = '0', from, to } = req.query;
    const filters = [];
    const values = [];

    if (domain) {
      values.push(domain);
      filters.push(`domain_code = $${values.length}`);
    }
    if (status) {
      values.push(status);
      filters.push(`status = $${values.length}`);
    }
    if (from) {
      values.push(from);
      filters.push(`created_at >= $${values.length}::timestamptz`);
    }
    if (to) {
      values.push(to);
      filters.push(`created_at <= $${values.length}::timestamptz`);
    }

    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const lim = Math.min(parseInt(limit, 10) || 50, 200);
    const off = parseInt(offset, 10) || 0;

    values.push(lim, off);
    const result = await pool.query(
      `SELECT id, context_id, domain_code, status, title, mcp_session_id,
              created_at, updated_at
       FROM a2a_tasks ${where}
       ORDER BY created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values
    );

    // Get total count
    const countResult = await pool.query(
      `SELECT COUNT(*)::int as total FROM a2a_tasks ${where}`,
      values.slice(0, -2) // remove limit/offset
    );

    res.json({
      items: result.rows,
      total: countResult.rows[0].total,
      limit: lim,
      offset: off
    });
  } catch (err) {
    console.error('[API] /api/tasks error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get task details
app.get('/api/tasks/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, context_id, domain_code, mcp_app_id, mcp_session_id,
              status, title, messages_json, artifacts_json, metadata_json,
              remote_agent_url, created_at, updated_at
       FROM a2a_tasks WHERE id = $1`,
      [req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Task not found' });
    res.json({ task: result.rows[0] });
  } catch (err) {
    console.error('[API] /api/tasks/:id error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Aggregate stats
app.get('/api/stats', async (req, res) => {
  try {
    const byStatus = await pool.query(
      `SELECT status, COUNT(*)::int as count FROM a2a_tasks GROUP BY status ORDER BY count DESC`
    );
    const byDomain = await pool.query(
      `SELECT domain_code, COUNT(*)::int as count FROM a2a_tasks GROUP BY domain_code ORDER BY count DESC`
    );
    const recent = await pool.query(
      `SELECT date_trunc('hour', created_at) as hour, COUNT(*)::int as count
       FROM a2a_tasks WHERE created_at >= NOW() - INTERVAL '24 hours'
       GROUP BY hour ORDER BY hour`
    );
    const total = await pool.query(`SELECT COUNT(*)::int as total FROM a2a_tasks`);

    res.json({
      total: total.rows[0].total,
      byStatus: byStatus.rows,
      byDomain: byDomain.rows,
      last24h: recent.rows
    });
  } catch (err) {
    console.error('[API] /api/stats error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Test agent (Governance Console) ─────────────────────────────────────────

app.post('/api/test-agent', async (req, res) => {
  const { domainCode, message } = req.body || {};
  if (!domainCode || !message) {
    return res.status(400).json({ error: 'domainCode and message are required' });
  }

  try {
    // Call tasks/send internally via handleSendMessage
    const sendResult = await handleSendMessage(
      {
        message: { role: 'user', parts: [{ type: 'text', text: message }] },
      },
      { domainCode }
    );

    const taskId = sendResult.id;
    const maxPolls = 30; // 30 * 2s = 60s max
    let task = sendResult;

    // Poll until terminal status
    for (let i = 0; i < maxPolls; i++) {
      if (['completed', 'failed', 'canceled', 'rejected'].includes(task.status)) break;
      await new Promise(r => setTimeout(r, 2000));
      task = await handleGetTask({ id: taskId }, { domainCode });
    }

    res.json({ task });
  } catch (err) {
    console.error('[API] /api/test-agent error:', err.message);
    const status = err.code === -32004 ? 404 : 500;
    res.status(status).json({ error: err.message, code: err.code });
  }
});

// ── Domain helpers ──────────────────────────────────────────────────────────

async function getActiveDomains() {
  const result = await pool.query(
    "SELECT name, label, description FROM domains WHERE is_active != false ORDER BY name"
  );
  return result.rows;
}

async function getDomain(domainCode) {
  const result = await pool.query(
    'SELECT name, label, description FROM domains WHERE name = $1',
    [domainCode]
  );
  return result.rows[0] || null;
}

// ── Start ───────────────────────────────────────────────────────────────────

async function start() {
  try {
    await runMigrations();
  } catch (err) {
    console.error('[A2A Gateway] Migration error:', err.message);
  }

  app.listen(port, () => {
    console.log(`A2A Gateway listening on port ${port}`);
    console.log(`Root Agent Card: ${BASE_URL}/.well-known/agent.json`);
  });
}

start();
