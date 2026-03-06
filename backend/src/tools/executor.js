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

import Ajv from 'ajv';
import { getToolByName } from './registry.js';
import { getAppContext } from './handlers/get_app_context.js';
import { listJourneys } from './handlers/list_journeys.js';
import { getJourney } from './handlers/get_journey.js';
import { executeCapability } from './handlers/execute_capability.js';
import { advanceStage } from './handlers/advance_stage.js';
import { getSessionContext } from './handlers/get_session_context.js';
import { searchKnowledgeBase } from './handlers/search_knowledge_base.js';
import { listCapabilities } from './handlers/list_capabilities.js';
import { requestStructuredInput } from './handlers/request_structured_input.js';
import { startJourney } from './handlers/start_journey.js';
import { renderUiComponent } from './handlers/render_ui_component.js';
import { summarizeSession } from './handlers/summarize_session.js';
import { transferSession } from './handlers/transfer_session.js';
import { callA2aAgent } from './handlers/call_a2a_agent.js';

// QUAL-01: AJV instance and validator cache — compiled per tool name on first use
const ajv = new Ajv({ allErrors: true });
const _validatorCache = {};

/**
 * Return a compiled AJV validator for the given tool schema.
 * Validators are cached at module scope to avoid recompilation on every call.
 *
 * @param {string} toolName - Tool function name (cache key)
 * @param {Object} schema   - Full tool schema object (schema.function.parameters used)
 * @returns {Function} Compiled AJV validator
 */
function _getValidator(toolName, schema) {
  if (!_validatorCache[toolName]) {
    _validatorCache[toolName] = ajv.compile(schema.function.parameters);
  }
  return _validatorCache[toolName];
}

/**
 * Handler map — maps tool names to async handler functions.
 * Each handler receives (args, context) and returns a raw result.
 * Normalization to { success, data, error } is done by agenticLoop.
 */
const handlers = {
  get_app_context: getAppContext,
  list_journeys: listJourneys,
  get_journey: getJourney,
  execute_capability: executeCapability,
  advance_stage: advanceStage,
  get_session_context: getSessionContext,
  search_knowledge_base: searchKnowledgeBase,
  list_capabilities: listCapabilities,
  request_structured_input: requestStructuredInput,
  start_journey: startJourney,
  render_ui_component: renderUiComponent,
  summarize_session: summarizeSession,
  transfer_session: transferSession,
  call_a2a_agent: callA2aAgent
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
 * @param {string} toolName       - The tool function name (e.g. 'get_app_context')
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

  // QUAL-01: Validate args against the tool's JSON Schema before dispatch.
  // Errors propagate to agenticLoop's catch block (decision [01-02] — no double-wrapping).
  const validate = _getValidator(toolName, schema);
  if (!validate(args)) {
    const errs = validate.errors
      .map(e => `${e.instancePath || '(root)'} ${e.message}`)
      .join('; ');
    throw new Error(`Tool "${toolName}" argument validation failed: ${errs}`);
  }

  // 3. Dispatch to handler — result is raw; agenticLoop normalizes to { success, data, error }
  console.log(`[executor] Dispatching tool: ${toolName}`);
  return handler(args, context);
}
