/**
 * a2a-client.js
 *
 * A2A protocol client for calling external A2A agents.
 * Used by the call_a2a_agent tool handler to send tasks to remote agents
 * and retrieve results.
 *
 * Supports:
 *   - Agent Card discovery (GET /.well-known/agent.json)
 *   - Task creation and continuation (tasks/send)
 *   - Task status polling (tasks/get)
 *   - Task cancellation (tasks/cancel)
 */

// In-memory cache for Agent Cards (TTL: 5 minutes)
const cardCache = new Map();
const CARD_TTL_MS = 5 * 60 * 1000;

/**
 * Fetch and cache an Agent Card from a remote A2A agent.
 *
 * @param {string} agentUrl - Base URL of the agent (e.g. "https://agent.example.com/a2a/banking")
 * @returns {Object} Agent Card JSON
 */
export async function fetchAgentCard(agentUrl) {
  const cacheKey = agentUrl;
  const cached = cardCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CARD_TTL_MS) {
    return cached.card;
  }

  const cardUrl = `${agentUrl.replace(/\/$/, '')}/.well-known/agent.json`;
  const res = await fetch(cardUrl, {
    signal: AbortSignal.timeout(10000),
    headers: { 'Accept': 'application/json' }
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch Agent Card from ${cardUrl}: ${res.status}`);
  }

  const card = await res.json();
  cardCache.set(cacheKey, { card, fetchedAt: Date.now() });
  return card;
}

/**
 * Send a task to a remote A2A agent via JSON-RPC.
 *
 * @param {Object} opts
 * @param {string} opts.agentUrl - A2A endpoint URL
 * @param {string} opts.text - Message text to send
 * @param {string} [opts.taskId] - Existing task ID for continuation
 * @param {string} [opts.contextId] - Context ID for grouping tasks
 * @param {Object} [opts.auth] - Auth config { type, apiKey, token }
 * @param {number} [opts.timeoutMs] - Request timeout (default: 60s)
 * @returns {Object} A2A Task response
 */
export async function sendTask({ agentUrl, text, taskId, contextId, auth, timeoutMs = 60000 }) {
  const params = {
    message: {
      role: 'user',
      parts: [{ type: 'text', text }]
    }
  };

  if (taskId) params.taskId = taskId;
  if (contextId) params.contextId = contextId;

  return await callJsonRpc(agentUrl, 'tasks/send', params, auth, timeoutMs);
}

/**
 * Get task status from a remote A2A agent.
 *
 * @param {string} agentUrl - A2A endpoint URL
 * @param {string} taskId - Task ID
 * @param {Object} [auth] - Auth config
 * @returns {Object} A2A Task response
 */
export async function getTask(agentUrl, taskId, auth) {
  return await callJsonRpc(agentUrl, 'tasks/get', { id: taskId }, auth, 10000);
}

/**
 * Cancel a task on a remote A2A agent.
 *
 * @param {string} agentUrl - A2A endpoint URL
 * @param {string} taskId - Task ID
 * @param {Object} [auth] - Auth config
 * @returns {Object} A2A Task response
 */
export async function cancelTask(agentUrl, taskId, auth) {
  return await callJsonRpc(agentUrl, 'tasks/cancel', { id: taskId }, auth, 10000);
}

/**
 * Send a task and poll until terminal state.
 * Useful for synchronous-style calls to async agents.
 *
 * @param {Object} opts - Same as sendTask
 * @param {number} [opts.pollIntervalMs=2000] - Poll interval
 * @param {number} [opts.maxPollMs=120000] - Max total poll time
 * @returns {Object} Final A2A Task response
 */
export async function sendTaskAndWait(opts) {
  const { pollIntervalMs = 2000, maxPollMs = 120000, ...sendOpts } = opts;
  const result = await sendTask(sendOpts);

  const terminalStates = ['completed', 'failed', 'canceled', 'rejected'];
  if (terminalStates.includes(result.status?.state)) {
    return result;
  }

  // Poll for completion
  const taskId = result.id;
  const deadline = Date.now() + maxPollMs;

  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, pollIntervalMs));

    const status = await getTask(sendOpts.agentUrl, taskId, sendOpts.auth);
    if (terminalStates.includes(status.status?.state)) {
      return status;
    }
  }

  throw new Error(`A2A task ${taskId} did not complete within ${maxPollMs}ms`);
}

/**
 * List skills from an Agent Card.
 *
 * @param {string} agentUrl - Base URL of the agent
 * @returns {Array} Array of skill objects { id, name, description }
 */
export async function listSkills(agentUrl) {
  const card = await fetchAgentCard(agentUrl);
  return card.skills || [];
}

// ── Internal ────────────────────────────────────────────────────────────────

let rpcIdCounter = 0;

async function callJsonRpc(agentUrl, method, params, auth, timeoutMs) {
  const headers = {
    'Content-Type': 'application/json',
    'A2A-Version': '1.0'
  };

  // Apply auth
  if (auth?.type === 'apiKey' && auth.apiKey) {
    headers['x-api-key'] = auth.apiKey;
  } else if (auth?.type === 'bearer' && auth.token) {
    headers['Authorization'] = `Bearer ${auth.token}`;
  } else if (auth?.type === 'basic' && auth.username && auth.password) {
    headers['Authorization'] = `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString('base64')}`;
  }

  const body = {
    jsonrpc: '2.0',
    id: `a2a-client-${++rpcIdCounter}`,
    method,
    params
  };

  const res = await fetch(agentUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (!res.ok) {
    throw new Error(`A2A RPC failed: HTTP ${res.status}`);
  }

  const rpcResponse = await res.json();

  if (rpcResponse.error) {
    throw new Error(`A2A RPC error [${rpcResponse.error.code}]: ${rpcResponse.error.message}`);
  }

  return rpcResponse.result;
}
