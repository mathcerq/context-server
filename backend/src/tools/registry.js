/**
 * tools/registry.js
 *
 * Tool schema definitions in OpenAI format.
 * Each entry is a tool object with type: 'function' and a function descriptor.
 * All schemas use strict: true — requires additionalProperties: false
 * and all properties listed in required.
 *
 * Phase 2 will add: get_app_context, list_journeys, get_journey,
 * list_capabilities, execute_capability, advance_stage, get_session_context
 */

export const toolSchemas = [
  {
    type: 'function',
    function: {
      name: 'echo',
      description:
        'Test tool that echoes back the input message. Used to verify the agentic loop and tool execution pipeline work end-to-end. Will be removed after Phase 1 verification.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          message: {
            type: 'string',
            description: 'The message to echo back'
          }
        },
        required: ['message'],
        additionalProperties: false
      }
    }
  }
];

/**
 * Look up a tool schema by its function name.
 *
 * @param {string} name - The tool function name (e.g. 'echo')
 * @returns {Object|null} The full tool schema object, or null if not found
 */
export function getToolByName(name) {
  return toolSchemas.find(t => t.function.name === name) || null;
}
