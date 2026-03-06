/**
 * tools/handlers/call_a2a_agent.js
 *
 * Tool handler that enables the LLM to call external A2A agents.
 * Resolves the agent URL from the Resource Registry (type: A2A_AGENT)
 * or accepts a direct URL, then sends a task via the A2A protocol.
 *
 * Use cases:
 *   - Cross-domain collaboration: Telecom agent calls Banking agent for credit check
 *   - External integrations: Call a partner's A2A-compatible agent
 *   - Multi-agent orchestration: Chain tasks across agents
 */

import jwt from 'jsonwebtoken';
import { sendTaskAndWait, fetchAgentCard, listSkills } from '../../a2a-client.js';

const RESOURCE_REGISTRY_URL = process.env.RESOURCE_REGISTRY_URL || 'http://resource-registry:4500';
const JWT_SECRET = process.env.JWT_SECRET || 'buddy-secret';

/** Generate internal service JWT for A2A Gateway calls. */
function getServiceToken() {
  return jwt.sign(
    { sub: 'a2a-client', role: 'admin', service: true },
    JWT_SECRET,
    { expiresIn: '5m' }
  );
}

/**
 * Call an external A2A agent and return the task result.
 *
 * @param {Object} args
 * @param {string} args.agent_key  - Resource key (from Resource Registry) or direct agent URL
 * @param {string} args.message    - Text message to send to the agent
 * @param {string} args.task_id    - Optional: existing task ID for continuation (empty string for new task)
 * @param {Object} context         - Runtime context (pool, sessionId, services, domainCode)
 * @returns {Object} Task result { agent, task_id, status, response, skills }
 */
export async function callA2aAgent(args, context) {
  const { pool, sessionId } = context;
  const agentKey = args.agent_key;
  const message = args.message;
  const taskId = args.task_id || null;

  // Resolve agent URL and auth
  let agentUrl;
  let auth;
  let agentName = agentKey;

  // Try Resource Registry first
  const resource = await resolveA2AResource(agentKey);
  if (resource) {
    agentUrl = resource.endpoint_url;
    auth = buildAuth(resource);
    agentName = resource.name || agentKey;
    console.log(`[call_a2a_agent] Resolved "${agentKey}" → ${agentUrl}`);
  } else if (agentKey.startsWith('http')) {
    // Direct URL mode
    agentUrl = agentKey;
    console.log(`[call_a2a_agent] Using direct URL: ${agentUrl}`);
  } else {
    throw new Error(`Agent "${agentKey}" not found in Resource Registry and is not a valid URL`);
  }

  // Fetch Agent Card for context (non-blocking, best-effort)
  let skills = [];
  try {
    skills = await listSkills(agentUrl);
  } catch (err) {
    console.log(`[call_a2a_agent] Could not fetch Agent Card: ${err.message}`);
  }

  // Send task and wait for completion
  console.log(`[call_a2a_agent] Sending task to "${agentName}": ${message.substring(0, 100)}...`);

  const result = await sendTaskAndWait({
    agentUrl,
    text: message,
    taskId,
    contextId: sessionId,
    auth,
    timeoutMs: 90000,
    pollIntervalMs: 2000,
    maxPollMs: 120000
  });

  // Extract text response from agent messages
  const agentMessages = (result.messages || []).filter(m => m.role === 'agent');
  const lastAgentMessage = agentMessages[agentMessages.length - 1];
  const textParts = (lastAgentMessage?.parts || []).filter(p => p.type === 'text');
  const responseText = textParts.map(p => p.text).join('\n') || 'No response from agent';

  // Extract structured data from artifacts
  const artifactData = (result.artifacts || []).flatMap(a =>
    (a.parts || []).filter(p => p.type === 'data').map(p => p.data)
  );

  return {
    agent: agentName,
    agent_url: agentUrl,
    task_id: result.id,
    status: result.status?.state || 'unknown',
    response: responseText,
    data: artifactData.length === 1 ? artifactData[0] : (artifactData.length > 1 ? artifactData : null),
    skills_available: skills.map(s => s.id)
  };
}

// ── Internal helpers ────────────────────────────────────────────────────────

async function resolveA2AResource(resourceKey) {
  try {
    // Check if it's a resource key (not a URL)
    if (resourceKey.startsWith('http')) return null;

    const res = await fetch(
      `${RESOURCE_REGISTRY_URL}/api/resources/${encodeURIComponent(resourceKey)}`,
      {
        headers: { 'x-role': 'admin', 'x-actor-id': 'a2a-client' },
        signal: AbortSignal.timeout(5000)
      }
    );
    if (!res.ok) return null;

    const resourceData = await res.json();
    const resource = resourceData.resource || resourceData;
    if (resource.type !== 'A2A_AGENT') return null;

    // Get active version for the resource
    const versionsRes = await fetch(
      `${RESOURCE_REGISTRY_URL}/api/resources/${encodeURIComponent(resourceKey)}/versions?env=PRD`,
      {
        headers: { 'x-role': 'admin', 'x-actor-id': 'a2a-client' },
        signal: AbortSignal.timeout(5000)
      }
    );
    if (!versionsRes.ok) return null;

    const versionsData = await versionsRes.json();
    const versions = versionsData.items || versionsData;
    const activeVersion = versions.find(v => v.status === 'ACTIVE') || versions[0];
    if (!activeVersion) return null;

    return {
      name: resource.name,
      endpoint_url: activeVersion.endpointUrl || activeVersion.endpoint_url,
      auth_type: activeVersion.authType || activeVersion.auth_type,
      auth_ref: activeVersion.authRef || activeVersion.auth_ref,
      connection_json: activeVersion.connection || activeVersion.connection_json || {}
    };
  } catch (err) {
    console.error(`[call_a2a_agent] Resource resolve error for "${resourceKey}":`, err.message);
    return null;
  }
}

function buildAuth(resource) {
  const conn = resource.connection_json || {};

  // For NONE auth, check if endpoint is internal (Docker DNS) — generate service JWT
  if (!resource.auth_type || resource.auth_type === 'NONE') {
    if (resource.endpoint_url && resource.endpoint_url.includes('a2a-gateway')) {
      return { type: 'bearer', token: getServiceToken() };
    }
    return null;
  }

  switch (resource.auth_type) {
    case 'API_KEY':
      return { type: 'apiKey', apiKey: resource.auth_ref || conn.apiKey };
    case 'JWT':
    case 'OAUTH2_CLIENT_CREDENTIALS':
      return { type: 'bearer', token: resource.auth_ref || conn.token };
    case 'BASIC':
      return { type: 'basic', username: conn.username, password: conn.password || resource.auth_ref };
    default:
      return null;
  }
}
