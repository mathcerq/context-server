/**
 * tools/executor.js
 *
 * Tool executor — dispatches tool calls to handler functions.
 *
 * Validates that the requested tool name exists in the registry, then
 * dispatches to the corresponding handler. Errors are NOT caught here;
 * they propagate to agenticLoop's try/catch which normalizes all results
 * to { success, data, error }. This avoids double-wrapping.
 *
 * Each handler receives (args, context) where context carries:
 *   - pool: pg Pool instance for DB queries
 *   - appId: the MCP app UUID for this session
 *   - domainCode: the app's domain code (e.g. 'crm-v2')
 *   - services: { journey, capabilities } — base URLs for microservices
 *   - sessionId: active session ID (if any)
 */

import { getToolByName } from './registry.js';
import { getAppContext } from './handlers/get_app_context.js';
import { listJourneys } from './handlers/list_journeys.js';
import { getJourney } from './handlers/get_journey.js';
import { executeCapability } from './handlers/execute_capability.js';
import { advanceStage } from './handlers/advance_stage.js';
import { getSessionContext } from './handlers/get_session_context.js';

/**
 * Handler map — maps tool names to async handler functions.
 * Each handler receives (args, context) and returns a raw result.
 * Normalization to { success, data, error } is done by agenticLoop.
 */
const handlers = {
  /**
   * echo — Test tool for verifying the tool execution pipeline end-to-end.
   * Returns the input message with a server-side timestamp.
   * Will be removed after Phase 1 verification.
   *
   * @param {Object} args
   * @param {string} args.message - The message to echo back
   * @param {Object} _context - Unused for echo
   */
  echo: async ({ message }, _context) => {
    return { echoed: message, timestamp: new Date().toISOString() };
  },

  get_app_context: getAppContext,
  list_journeys: listJourneys,
  get_journey: getJourney,
  execute_capability: executeCapability,
  advance_stage: advanceStage,
  get_session_context: getSessionContext
};

/**
 * Dispatch a tool call to its registered handler.
 *
 * Throws if:
 *   - The tool name is not registered in the registry ("Unknown tool")
 *   - The tool is registered but has no handler implementation
 *
 * Does NOT catch errors from the handler — they propagate to agenticLoop's
 * catch block which normalizes them to { success: false, data: null, error: <msg> }.
 *
 * @param {string} toolName       - The tool function name (e.g. 'echo')
 * @param {Object} args           - Parsed arguments object from the LLM tool call
 * @param {Object} [context={}]   - Runtime context (pool, appId, domainCode, services, sessionId)
 * @returns {Promise<any>}        Raw handler result (not yet normalized)
 */
export async function executeTool(toolName, args, context = {}) {
  // 1. Validate tool exists in registry
  const schema = getToolByName(toolName);
  if (!schema) {
    throw new Error(`Unknown tool: "${toolName}". Not found in tool registry.`);
  }

  // 2. Validate handler exists
  const handler = handlers[toolName];
  if (!handler) {
    throw new Error(`Tool "${toolName}" is registered but has no handler implementation.`);
  }

  // 3. Dispatch to handler — result is raw; agenticLoop normalizes to { success, data, error }
  console.log(`[executor] Dispatching tool: ${toolName}`);
  return handler(args, context);
}
