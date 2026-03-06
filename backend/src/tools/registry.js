/**
 * tools/registry.js
 *
 * Tool schema definitions in OpenAI format.
 * Each entry is a tool object with type: 'function' and a function descriptor.
 * All schemas use strict: true — requires additionalProperties: false
 * and all properties listed in required.
 *
 * Phase 3 tools: get_app_context, list_journeys, get_journey,
 * execute_capability, advance_stage, get_session_context
 * Phase 4 tools: search_knowledge_base, list_capabilities, request_structured_input
 * Phase 5 tools: start_journey, render_ui_component, summarize_session, transfer_session
 */

export const toolSchemas = [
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
            pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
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
            pattern: '^[a-z0-9][a-z0-9-]*[a-z0-9]$',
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
  },
  {
    type: 'function',
    function: {
      name: 'search_knowledge_base',
      description:
        'Searches the domain knowledge base for relevant information (FAQs, policies, procedures, product documentation). Use when the user asks a question that may be answered by documentation rather than by executing a capability.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              'Natural language search query (e.g., "política de cancelamento", "como configurar roteador")'
          },
          top_k: {
            type: 'string',
            description: 'Number of results to return (1-10). Default: 5'
          }
        },
        required: ['query', 'top_k'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_capabilities',
      description:
        'Lists all available capabilities for the current domain, independent of journeys. Use to discover what actions can be executed ad-hoc without following a predefined journey.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          search: {
            type: 'string',
            description:
              'Optional search term to filter by capability name or description. Use empty string to list all.'
          }
        },
        required: ['search'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'request_structured_input',
      description:
        'Requests structured information from the operator via a form with typed fields and validation. Use instead of free-text questions when you need specific data in a known format (addresses, document numbers, dates, etc.).',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Form title (e.g., "Endereço de Instalação")'
          },
          fields_json: {
            type: 'string',
            description:
              'JSON array of field definitions. Each field: { "name": "field_key", "label": "Display Label", "type": "text|number|date|select|email|phone|cpf|cep", "required": true/false, "placeholder": "hint", "options": ["a","b"] (for select type) }'
          }
        },
        required: ['title', 'fields_json'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'start_journey',
      description:
        'Starts a journey in the current session. Use after list_journeys to activate a specific journey and load its first stage with capabilities.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          journey_id: {
            type: 'string',
            pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
            description:
              'The UUID of the journey to start. Use list_journeys to get valid journey IDs.'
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
      name: 'render_ui_component',
      description:
        'Resolves and renders a UI component for the operator. Supports two modes:\n1. Single-capability: pass capability_key and data_json with the output.\n2. Composite (multi-capability): set capability_key to empty string "" and pass data_json as a JSON map of capability keys to their outputs (e.g. {"consultar-consumo": {...}, "abrir-chamado": {...}}). The component is resolved by context (domain, journey, stage). Each section in the component\'s ui_contract references its data_source capability key.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          capability_key: {
            type: 'string',
            description:
              'Capability key for single-capability components. Use empty string "" for composite components resolved by context only.'
          },
          data_json: {
            type: 'string',
            description:
              'JSON string. Single mode: capability output object. Composite mode: map of capability_key to output data (e.g. {"cap-a": {...}, "cap-b": {...}}).'
          }
        },
        required: ['capability_key', 'data_json'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'summarize_session',
      description:
        'Generates a session summary (wrap-up) with outcome classification. Use at the end of an interaction for post-call documentation. Can optionally close the session.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          summary: {
            type: 'string',
            description:
              'Concise summary of the session: reason for contact, actions taken, and resolution.'
          },
          outcome: {
            type: 'string',
            description:
              'Session outcome classification: "resolved", "escalated", "abandoned", or "pending".'
          },
          close_session: {
            type: 'string',
            description:
              'Set to "true" to mark the session as COMPLETED. Use "false" to keep it active.'
          }
        },
        required: ['summary', 'outcome', 'close_session'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'transfer_session',
      description:
        'Transfers or escalates the current session to another operator, supervisor, or a different MCP App. Generates a handoff context package with recent conversation, capabilities executed, and accumulated context.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          transfer_type: {
            type: 'string',
            description:
              'Type of transfer: "agent" (another operator), "supervisor" (escalation), or "app" (different MCP App).'
          },
          reason: {
            type: 'string',
            description:
              'Reason for the transfer (shown to the receiving party).'
          },
          target_info: {
            type: 'string',
            description:
              'Target identifier: agent name/queue, supervisor queue, or MCP App ID.'
          }
        },
        required: ['transfer_type', 'reason', 'target_info'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'call_a2a_agent',
      description:
        'Calls an external AI agent via the A2A (Agent-to-Agent) protocol. Use when the current domain does not have a capability for the request, or when collaboration with another domain/external agent is needed. The agent is identified by its resource key in the Resource Registry (type: A2A_AGENT) or by a direct URL.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          agent_key: {
            type: 'string',
            description:
              'Resource key of the A2A agent (e.g. "banking-agent", "paypal-payment-agent") or a direct URL (e.g. "https://agent.example.com/a2a/banking"). Use resource keys when available.'
          },
          message: {
            type: 'string',
            description:
              'Natural language message to send to the agent. Be specific about what you need.'
          },
          task_id: {
            type: 'string',
            description:
              'Existing A2A task ID for multi-turn conversations with the same agent. Use empty string for a new task.'
          }
        },
        required: ['agent_key', 'message', 'task_id'],
        additionalProperties: false
      }
    }
  }
];

/**
 * Look up a tool schema by its function name.
 *
 * @param {string} name - The tool function name (e.g. 'get_app_context')
 * @returns {Object|null} The full tool schema object, or null if not found
 */
export function getToolByName(name) {
  return toolSchemas.find(t => t.function.name === name) || null;
}
