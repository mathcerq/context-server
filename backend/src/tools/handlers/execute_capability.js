/**
 * tools/handlers/execute_capability.js
 *
 * Executes a capability via the capability-registry POST /execute endpoint.
 * Parses the input_json string to an object, sends the request with admin
 * headers, and returns a structured execution result.
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

/**
 * Execute a capability by key via the capability-registry service.
 *
 * @param {Object} args
 * @param {string} args.capability_key - The capability to execute (e.g. 'crm.customer.lookup')
 * @param {string} args.input_json     - JSON string of input parameters for the capability
 * @param {Object} context             - Runtime context
 * @param {Object} context.services            - Microservice base URLs
 * @param {string} context.services.registry   - Base URL for capability-registry
 * @param {string} context.sessionId           - Active session ID for correlation
 * @returns {Promise<Object>} Execution result with status, output, and timing
 */
export async function executeCapability(args, context) {
  const { services, sessionId } = context;

  // Parse input_json — let the LLM know if it sent invalid JSON so it can retry
  let inputJson;
  try {
    inputJson = JSON.parse(args.input_json);
  } catch {
    throw new Error(`input_json is not valid JSON: ${args.input_json}`);
  }

  const res = await fetch(`${services.registry}/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-role': 'admin',
      'x-actor-id': 'mcp-tool'
    },
    body: JSON.stringify({
      capability_key: args.capability_key,
      invocation_source: 'mcp-tool',
      correlation_id: sessionId,
      input_json: inputJson,
      requested_by: 'mcp-app-v2'
    }),
    signal: AbortSignal.timeout(15000)
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(
      `Capability execution failed: ${data.error_message || data.message || res.status}`
    );
  }

  return {
    execution_id: data.execution_id,
    capability_key: args.capability_key,
    status: data.status,
    duration_ms: data.duration_ms,
    output: data.output_json
  };
}
