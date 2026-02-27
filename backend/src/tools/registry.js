/**
 * tools/registry.js
 *
 * Tool schema definitions in OpenAI format.
 * Each entry is a tool object with type: 'function' and a function descriptor.
 * All schemas use strict: true — requires additionalProperties: false
 * and all properties listed in required.
 *
 * Phase 2 tools: get_app_context, list_journeys, get_journey,
 * execute_capability, advance_stage, get_session_context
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
  },
  {
    type: 'function',
    function: {
      name: 'get_app_context',
      description:
        'Returns the current MCP App configuration: domain, description, product key, and app config settings.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {},
        required: [],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_journeys',
      description:
        'Lists available journeys for the current app domain. Returns journey names, descriptions, and product keys.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {},
        required: [],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_journey',
      description:
        'Gets journey details including all stages, capabilities per stage, and transition rules.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          journey_id: {
            type: 'string',
            description:
              'The UUID of the journey to inspect. Use list_journeys to get valid journey IDs.'
          }
        },
        required: ['journey_id'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'execute_capability',
      description:
        'Executes a capability with the given input parameters and returns the structured result.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          capability_key: {
            type: 'string',
            description:
              'The capability key to execute (e.g. "consultar-cliente").'
          },
          input_json: {
            type: 'string',
            description:
              'JSON string of input parameters for the capability.'
          }
        },
        required: ['capability_key', 'input_json'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'advance_stage',
      description:
        'Navigates to a specific stage in the current journey. Returns the new stage context including capabilities to execute.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          target_stage_key: {
            type: 'string',
            description: 'The stageKey to navigate to.'
          }
        },
        required: ['target_stage_key'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_session_context',
      description:
        'Returns the current session state: journey, stage, session memory/context, and customer info if identified.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {},
        required: [],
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
