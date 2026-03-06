/**
 * task-manager.js
 *
 * Maps A2A Task lifecycle to MCP Sessions.
 *
 * A2A Task    ←→  MCP Session
 * ---------------------------------
 * tasks/send  →   Create session + send message → return task with status
 * tasks/get   →   Read session state → return task
 * tasks/cancel →  Close session → update task status
 *
 * Task status mapping:
 *   working        ←  Session active, journey running
 *   input-required ←  Session waiting for structured input
 *   completed      ←  Journey completed / all capabilities done
 *   failed         ←  Capability failed
 *   canceled       ←  Client requested cancel
 *   rejected       ←  Domain doesn't have matching capability
 */

import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import { A2AError, A2A_ERRORS } from './jsonrpc.js';
import pool from './db.js';

const BACKEND_URL = process.env.BACKEND_BASE_URL || 'http://backend:4000';
const JWT_SECRET = process.env.JWT_SECRET || 'buddy-secret';

/** Generate an internal service JWT for backend calls. */
function getServiceToken() {
  return jwt.sign(
    { sub: 'a2a-gateway', role: 'admin', service: true },
    JWT_SECRET,
    { expiresIn: '5m' }
  );
}

// ── tasks/send ──────────────────────────────────────────────────────────────

export async function handleSendMessage(params, context) {
  const { domainCode } = context;
  const message = params.message;

  if (!message || !message.parts || !message.parts.length) {
    throw new A2AError(A2A_ERRORS.INVALID_PARAMS, 'message.parts is required');
  }

  // Extract text from parts
  const textPart = message.parts.find(p => p.type === 'text' || p.text);
  const text = textPart?.text || textPart?.content || '';
  if (!text) {
    throw new A2AError(A2A_ERRORS.INVALID_PARAMS, 'No text content found in message parts');
  }

  const taskId = params.taskId || null;
  const contextId = params.contextId || null;
  const config = params.configuration || {};

  // If taskId provided, this is a continuation
  if (taskId) {
    return await continueTask(taskId, text, message, domainCode);
  }

  // New task — find MCP app for this domain
  const mcpApp = await findMcpAppForDomain(domainCode);
  if (!mcpApp) {
    throw new A2AError(A2A_ERRORS.UNSUPPORTED_OPERATION, `No agent available for domain: ${domainCode}`);
  }

  // Create MCP session
  const sessionRes = await fetch(`${BACKEND_URL}/api/v2/mcp-apps/${mcpApp.id}/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${getServiceToken()}`
    },
    body: JSON.stringify({
      channel: 'a2a',
      metadata: { a2a_context_id: contextId, remote_agent: params._remoteAgent || null }
    }),
    signal: AbortSignal.timeout(10000)
  });

  if (!sessionRes.ok) {
    const err = await sessionRes.json().catch(() => ({}));
    throw new A2AError(A2A_ERRORS.INTERNAL_ERROR, `Failed to create session: ${err.message || sessionRes.status}`);
  }

  const sessionData = await sessionRes.json();
  const mcpSessionId = sessionData.session_id;

  // Create a2a_task record
  const newTaskId = uuidv4();
  const a2aMessages = [{ role: message.role || 'user', parts: message.parts }];

  await pool.query(
    `INSERT INTO a2a_tasks (id, context_id, domain_code, mcp_app_id, mcp_session_id, status, messages_json, metadata_json, remote_agent_url)
     VALUES ($1, $2, $3, $4, $5, 'working', $6::jsonb, $7::jsonb, $8)`,
    [newTaskId, contextId, domainCode, mcpApp.id, mcpSessionId, JSON.stringify(a2aMessages), JSON.stringify(config), params._remoteAgent || null]
  );

  // Send message to MCP session
  const mcpResponse = await sendToMcpSession(mcpApp.id, mcpSessionId, text);

  // Map MCP response to A2A task status
  const status = mapMcpResponseToStatus(mcpResponse);
  const agentMessage = buildAgentMessage(mcpResponse);

  // Update task
  a2aMessages.push(agentMessage);
  await pool.query(
    `UPDATE a2a_tasks SET status = $2, messages_json = $3::jsonb, title = $4, updated_at = NOW() WHERE id = $1`,
    [newTaskId, status, JSON.stringify(a2aMessages), text.substring(0, 200)]
  );

  // Build artifacts if completed
  const artifacts = status === 'completed' ? buildArtifacts(mcpResponse) : [];
  if (artifacts.length) {
    await pool.query(
      'UPDATE a2a_tasks SET artifacts_json = $2::jsonb WHERE id = $1',
      [newTaskId, JSON.stringify(artifacts)]
    );
  }

  return buildTaskResponse(newTaskId, contextId, status, a2aMessages, artifacts);
}

// ── tasks/get ───────────────────────────────────────────────────────────────

export async function handleGetTask(params, context) {
  const { id } = params;
  if (!id) throw new A2AError(A2A_ERRORS.INVALID_PARAMS, 'Task id is required');

  const result = await pool.query(
    'SELECT * FROM a2a_tasks WHERE id = $1 AND domain_code = $2',
    [id, context.domainCode]
  );

  if (!result.rowCount) {
    throw new A2AError(A2A_ERRORS.TASK_NOT_FOUND, `Task not found: ${id}`);
  }

  const task = result.rows[0];
  const historyLength = params.historyLength ?? 10;
  const messages = task.messages_json || [];
  const trimmedMessages = historyLength > 0 ? messages.slice(-historyLength) : [];

  return buildTaskResponse(task.id, task.context_id, task.status, trimmedMessages, task.artifacts_json || []);
}

// ── tasks/cancel ────────────────────────────────────────────────────────────

export async function handleCancelTask(params, context) {
  const { id } = params;
  if (!id) throw new A2AError(A2A_ERRORS.INVALID_PARAMS, 'Task id is required');

  const result = await pool.query(
    'SELECT * FROM a2a_tasks WHERE id = $1 AND domain_code = $2',
    [id, context.domainCode]
  );

  if (!result.rowCount) {
    throw new A2AError(A2A_ERRORS.TASK_NOT_FOUND, `Task not found: ${id}`);
  }

  const task = result.rows[0];
  const terminalStates = ['completed', 'failed', 'canceled', 'rejected'];
  if (terminalStates.includes(task.status)) {
    throw new A2AError(A2A_ERRORS.TASK_NOT_CANCELABLE, `Task is in terminal state: ${task.status}`);
  }

  await pool.query(
    "UPDATE a2a_tasks SET status = 'canceled', updated_at = NOW() WHERE id = $1",
    [id]
  );

  return buildTaskResponse(id, task.context_id, 'canceled', task.messages_json || [], task.artifacts_json || []);
}

// ── tasks/list ──────────────────────────────────────────────────────────────

export async function handleListTasks(params, context) {
  const { contextId, status, limit = 20, offset = 0 } = params;
  const filters = ['domain_code = $1'];
  const values = [context.domainCode];

  if (contextId) {
    values.push(contextId);
    filters.push(`context_id = $${values.length}`);
  }
  if (status) {
    values.push(status);
    filters.push(`status = $${values.length}`);
  }

  values.push(limit, offset);
  const result = await pool.query(
    `SELECT id, context_id, status, title, created_at, updated_at
     FROM a2a_tasks WHERE ${filters.join(' AND ')}
     ORDER BY updated_at DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );

  return { tasks: result.rows.map(t => ({ id: t.id, contextId: t.context_id, status: { state: t.status }, title: t.title, createdAt: t.created_at, updatedAt: t.updated_at })) };
}

// ── Push notification config ────────────────────────────────────────────────

export async function handleCreatePushConfig(params, context) {
  const { taskId, pushNotificationConfig } = params;
  if (!taskId || !pushNotificationConfig?.url) {
    throw new A2AError(A2A_ERRORS.INVALID_PARAMS, 'taskId and pushNotificationConfig.url are required');
  }

  // Verify task exists
  const taskResult = await pool.query('SELECT id FROM a2a_tasks WHERE id = $1 AND domain_code = $2', [taskId, context.domainCode]);
  if (!taskResult.rowCount) throw new A2AError(A2A_ERRORS.TASK_NOT_FOUND, `Task not found: ${taskId}`);

  const configId = uuidv4();
  await pool.query(
    `INSERT INTO a2a_push_configs (id, task_id, url, token, event_types) VALUES ($1, $2, $3, $4, $5)`,
    [configId, taskId, pushNotificationConfig.url, pushNotificationConfig.token || null, pushNotificationConfig.eventTypes || ['status', 'artifact']]
  );

  return { id: configId, taskId, url: pushNotificationConfig.url };
}

export async function handleGetPushConfig(params, context) {
  const { id } = params;
  if (!id) throw new A2AError(A2A_ERRORS.INVALID_PARAMS, 'Push config id is required');

  const result = await pool.query(
    `SELECT pc.* FROM a2a_push_configs pc JOIN a2a_tasks t ON t.id = pc.task_id WHERE pc.id = $1 AND t.domain_code = $2`,
    [id, context.domainCode]
  );

  if (!result.rowCount) throw new A2AError(A2A_ERRORS.TASK_NOT_FOUND, `Push config not found: ${id}`);
  const c = result.rows[0];
  return { id: c.id, taskId: c.task_id, url: c.url, eventTypes: c.event_types };
}

export async function handleDeletePushConfig(params, context) {
  const { id } = params;
  if (!id) throw new A2AError(A2A_ERRORS.INVALID_PARAMS, 'Push config id is required');

  await pool.query(
    `DELETE FROM a2a_push_configs pc USING a2a_tasks t WHERE pc.task_id = t.id AND pc.id = $1 AND t.domain_code = $2`,
    [id, context.domainCode]
  );

  return { id, deleted: true };
}

// ── Internal helpers ────────────────────────────────────────────────────────

async function continueTask(taskId, text, message, domainCode) {
  const result = await pool.query(
    'SELECT * FROM a2a_tasks WHERE id = $1 AND domain_code = $2',
    [taskId, domainCode]
  );

  if (!result.rowCount) {
    throw new A2AError(A2A_ERRORS.TASK_NOT_FOUND, `Task not found: ${taskId}`);
  }

  const task = result.rows[0];
  const terminalStates = ['completed', 'failed', 'canceled', 'rejected'];
  if (terminalStates.includes(task.status)) {
    throw new A2AError(A2A_ERRORS.INVALID_PARAMS, `Task is in terminal state: ${task.status}. Cannot send more messages.`);
  }

  // Send to existing MCP session
  const mcpResponse = await sendToMcpSession(task.mcp_app_id, task.mcp_session_id, text);

  const status = mapMcpResponseToStatus(mcpResponse);
  const agentMessage = buildAgentMessage(mcpResponse);

  const messages = [...(task.messages_json || []), { role: message.role || 'user', parts: message.parts }, agentMessage];

  const artifacts = status === 'completed' ? buildArtifacts(mcpResponse) : (task.artifacts_json || []);

  await pool.query(
    'UPDATE a2a_tasks SET status = $2, messages_json = $3::jsonb, artifacts_json = $4::jsonb, updated_at = NOW() WHERE id = $1',
    [taskId, status, JSON.stringify(messages), JSON.stringify(artifacts)]
  );

  // Fire push notifications if configured
  firePushNotifications(taskId, status, agentMessage).catch(() => {});

  return buildTaskResponse(taskId, task.context_id, status, messages, artifacts);
}

async function findMcpAppForDomain(domainCode) {
  const result = await pool.query(
    "SELECT id, name FROM mcp_apps WHERE (domain = $1 OR default_domain_code = $1) AND status = 'ACTIVE' LIMIT 1",
    [domainCode]
  );
  return result.rows[0] || null;
}

async function sendToMcpSession(appId, sessionId, text) {
  const res = await fetch(`${BACKEND_URL}/api/v2/mcp-apps/${appId}/sessions/${sessionId}/message`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${getServiceToken()}`
    },
    body: JSON.stringify({ message: text }),
    signal: AbortSignal.timeout(60000) // LLM calls can be slow
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new A2AError(A2A_ERRORS.INTERNAL_ERROR, `MCP message failed: ${err.message || res.status}`);
  }

  return await res.json();
}

function mapMcpResponseToStatus(mcpResponse) {
  // Check for structured input request (form)
  if (mcpResponse.ui?.component === 'FormPanel' || mcpResponse.ui?.component === 'StructuredInputPanel') {
    return 'input-required';
  }

  // Check debug info for execution status
  const caps = mcpResponse.debug?.capabilities_executed || [];
  if (caps.length > 0) {
    return 'completed';
  }

  // Check journey state
  if (mcpResponse.journey_state?.stage_code) {
    return 'working';
  }

  // Default: if there's a chat message, consider it completed
  if (mcpResponse.chat_message) {
    return 'completed';
  }

  return 'working';
}

function buildAgentMessage(mcpResponse) {
  const parts = [];

  // Text part from chat message
  if (mcpResponse.chat_message) {
    parts.push({ type: 'text', text: mcpResponse.chat_message });
  }

  // Data part from UI block (structured output)
  if (mcpResponse.ui?.data) {
    parts.push({
      type: 'data',
      mimeType: 'application/json',
      data: mcpResponse.ui.data
    });
  }

  // If the UI has a form (input-required), include schema
  if (mcpResponse.ui?.schema) {
    parts.push({
      type: 'data',
      mimeType: 'application/json',
      data: {
        _type: 'input_schema',
        schema: mcpResponse.ui.schema,
        component: mcpResponse.ui.component
      }
    });
  }

  if (parts.length === 0) {
    parts.push({ type: 'text', text: 'Processing...' });
  }

  return { role: 'agent', parts };
}

function buildArtifacts(mcpResponse) {
  if (!mcpResponse.ui?.data) return [];

  return [{
    name: 'capability_output',
    description: 'Output from capability execution',
    parts: [{
      type: 'data',
      mimeType: 'application/json',
      data: mcpResponse.ui.data
    }],
    metadata: {
      component: mcpResponse.ui?.component || null,
      capabilities_executed: mcpResponse.debug?.capabilities_executed || []
    }
  }];
}

function buildTaskResponse(id, contextId, status, messages, artifacts) {
  return {
    id,
    contextId: contextId || undefined,
    status: { state: status },
    messages,
    artifacts: artifacts.length > 0 ? artifacts : undefined
  };
}

async function firePushNotifications(taskId, status, agentMessage) {
  const configs = await pool.query('SELECT * FROM a2a_push_configs WHERE task_id = $1', [taskId]);

  for (const config of configs.rows) {
    if (!config.event_types.includes('status')) continue;

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (config.token) headers['Authorization'] = `Bearer ${config.token}`;

      await fetch(config.url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          taskId,
          event: 'status',
          status: { state: status },
          message: agentMessage
        }),
        signal: AbortSignal.timeout(10000)
      });
    } catch (err) {
      console.error(`[A2A Push] Failed to notify ${config.url}:`, err.message);
    }
  }
}
