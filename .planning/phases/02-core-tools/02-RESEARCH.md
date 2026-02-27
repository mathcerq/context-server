# Phase 02: Core Tools - Research

**Researched:** 2026-02-27
**Domain:** Node.js ESM tool handler modules, inter-service HTTP bridging, OpenAI strict tool schemas
**Confidence:** HIGH (all findings come from direct codebase inspection of running service source files)

---

## Summary

Phase 2 adds six LLM-callable tools to the existing tool infrastructure built in Phase 1. All six tools bridge to microservices that already exist and are already being called by the V2 message handler in `server.js`. This is not a new integration — it is a refactoring of known working HTTP calls into tool handler functions.

The tools need injected context (appId, sessionId, pool) that is not currently passed through to `executeTool`. The key architectural question is: **how do tool handlers access session state and DB?** The answer is a context injection pattern at the point where `callLLMWithTools` is invoked — a closure is created that captures `appId`, `sessionId`, `pool`, and service URLs, then passed as `executeToolCall` callback into the agentic loop.

The existing `executeTool` in `executor.js` currently has no mechanism to receive per-request context. Handlers must either receive context as a second argument, or the handlers themselves must be factories that close over context. The factory/closure pattern is cleanest given the prior decision that `handlers` is a plain object and `executeToolCall` is injected as a callback.

**Primary recommendation:** Add a `context` argument to `executeTool(toolName, args, context)`, pass it to handlers, and create each tool handler in a dedicated module under `backend/src/tools/handlers/`. The `context` object should contain `{ appId, sessionId, pool, services }` where `services` mirrors `INTERNAL_SERVICE_MAP`.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Node.js native `fetch` | built-in (Node 18+) | HTTP calls to journey-designer and capability-registry | Already used throughout server.js and in executor.js callers |
| `pg.Pool` (passed as context) | already in package.json | DB access for `get_app_context`, `get_session_context` | Pool already instantiated in server.js |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `AbortSignal.timeout(ms)` | Node 18+ built-in | Timeout HTTP calls to microservices | Use 10000ms for journey resolve, 15000ms for capability execute (mirrors V2 handler) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Context injection via argument | Global singleton store | Singletons break per-request isolation; argument injection is already the pattern in agenticLoop |
| Direct DB queries in handlers | Internal REST calls to context-server itself | Direct DB is simpler and faster; REST to self is unnecessary indirection |

**Installation:** No new packages required. All needed functionality already exists in the codebase.

---

## Architecture Patterns

### Recommended Project Structure

```
backend/src/tools/
├── loop.js           # existing — no changes needed
├── registry.js       # existing — ADD 6 new tool schemas
├── executor.js       # existing — MODIFY executeTool to accept context arg, pass to handler
└── handlers/
    ├── get_app_context.js
    ├── list_journeys.js
    ├── get_journey.js
    ├── execute_capability.js
    ├── advance_stage.js
    └── get_session_context.js
```

Putting each handler in its own file keeps `executor.js` clean and makes individual tools testable.

### Pattern 1: Context Injection via executeTool Argument

**What:** `executeTool(toolName, args, context)` receives a context object containing DB pool, service URLs, and session identifiers. Handlers are imported and called with `(args, context)`.

**When to use:** Any tool that needs session state, DB access, or service URLs.

**Example:**
```javascript
// executor.js
import { getAppContext } from './handlers/get_app_context.js';
// ...

const handlers = {
  get_app_context: getAppContext,
  list_journeys: listJourneys,
  // ...
};

export async function executeTool(toolName, args, context = {}) {
  const schema = getToolByName(toolName);
  if (!schema) throw new Error(`Unknown tool: "${toolName}". Not found in tool registry.`);

  const handler = handlers[toolName];
  if (!handler) throw new Error(`Tool "${toolName}" is registered but has no handler implementation.`);

  console.log(`[executor] Dispatching tool: ${toolName}`);
  return handler(args, context);
}
```

### Pattern 2: callLLMWithTools Invocation with Context

**What:** When `callLLMWithTools` is called from a V2 route, it wraps `executeTool` with a closure that captures session/app context.

**Example (in server.js at the V2 message handler):**
```javascript
const toolContext = {
  appId: mcpApp.id,
  sessionId: session.id,
  pool,
  services: INTERNAL_SERVICE_MAP,
  domainCode: mcpApp.default_domain_code || mcpApp.domain,
};

const result = await callLLMWithTools(
  mcpApp.llm_resource_key,
  messages,
  toolSchemas,
  (toolName, toolArgs) => executeTool(toolName, toolArgs, toolContext)
);
```

The `executeToolCall` signature is already `async (toolName, args) => result` — the closure captures `toolContext` so `executeTool` always gets what it needs without changing the loop's interface.

### Pattern 3: Tool Handler Structure

**What:** Each handler is an async function `(args, context) => data`. It makes an HTTP call or DB query, extracts the relevant fields, and returns a plain object. Errors propagate up (not caught); `agenticLoop` normalizes them.

**Example — get_app_context.js:**
```javascript
export async function getAppContext(args, context) {
  const { pool, appId } = context;
  const result = await pool.query('SELECT * FROM mcp_apps WHERE id = $1', [appId]);
  if (!result.rowCount) throw new Error(`MCP app not found: ${appId}`);
  const app = result.rows[0];
  return {
    app_id: app.id,
    name: app.name,
    description: app.description,
    domain: app.domain,
    product_key: app.product_key,
    default_domain_code: app.default_domain_code,
    config: app.config_json,
    status: app.status,
  };
}
```

### Pattern 4: Service URL Resolution for Microservice Calls

**What:** Handlers receive `context.services` (which is `INTERNAL_SERVICE_MAP`). Use `context.services.journey` for journey-designer and `context.services.registry` for capability-registry.

**Example — list_journeys.js:**
```javascript
export async function listJourneys(args, context) {
  const { services, domainCode } = context;
  const url = `${services.journey}/api/journeys?domain=${encodeURIComponent(domainCode)}`;
  const res = await fetch(url, {
    headers: { 'x-role': 'admin', 'x-actor-id': 'mcp-tool' },
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error(`journey-designer returned ${res.status}`);
  const data = await res.json();
  return { journeys: data.items };
}
```

### Anti-Patterns to Avoid

- **Re-implementing journey resolution in the tool handler:** Use `POST /api/journey/resolve` (journey-designer). The full resolution logic (graph traversal, condition evaluation, version selection) lives there. Don't replicate it.
- **Using `callLLM` inside tool handlers:** Handlers are synchronous units of work. No nested LLM calls.
- **Catching errors inside handlers:** Do NOT wrap handler bodies in try/catch. `agenticLoop` already wraps `executeToolCall` in try/catch and normalizes `{ success: false, data: null, error: "..." }`. Double-wrapping would lose the error message.
- **Making `get_session_context` call the V2 state endpoint on itself:** Direct DB query is simpler and avoids an HTTP hop to self.
- **Passing `pool` as a module-level global in handler files:** Always receive pool via `context`. Keeps handlers testable with mock context.

---

## Exact API Contracts (from codebase inspection, HIGH confidence)

### Journey Designer (internal: `http://journey-designer:4400`, prefix: `/api`)

#### `GET /api/journeys?domain=<domain>`
Lists all journeys for a domain. Supports `?domain=` and `?productKey=` filters.

Response:
```json
{
  "items": [
    {
      "id": "uuid",
      "name": "string",
      "domain": "string",
      "product_key": "string",
      "product_name": "string | null",
      "description": "string | null",
      "owner_team": "string",
      "created_at": "timestamp",
      "updated_at": "timestamp"
    }
  ]
}
```

#### `GET /api/journeys/:journeyId`
Gets full journey record (no version details, no graph).

Response: single journey object with `id, name, domain, product_key, description, owner_team`.

#### `GET /api/journeys/:journeyId/versions/:versionId`
Gets the full `graph_json` for a specific version.

Response: journey_version row including `graph_json` (JSONB). The `graph_json` has shape:
```json
{
  "startStageKey": "string",
  "stages": [
    {
      "stageKey": "string",
      "stageName": "string",
      "stageType": "START | NORMAL | DECISION | END",
      "description": "string | null",
      "llmAssist": true,
      "promptTemplate": "string | null",
      "capabilities": [
        {
          "capabilityKey": "string",
          "selector": "active",
          "required": true,
          "orderIndex": 10,
          "gate": { "type": "ALWAYS | CONDITION | MANUAL_APPROVAL", "condition": "..." },
          "inputMapping": []
        }
      ]
    }
  ],
  "transitions": [
    {
      "from": "stageKey",
      "to": "stageKey",
      "priority": 1,
      "condition": "expression | null",
      "description": "string | null"
    }
  ]
}
```

#### `POST /api/journey/resolve` — ADVANCE STAGE
This is the endpoint used for both initial resolution AND stage advancement. Pass `stageHint` to jump to a specific stage.

Request body:
```json
{
  "domain": "string",
  "productKey": "string",
  "actorRole": "agent",
  "channel": "web",
  "intent": "string | null",
  "stageHint": "targetStageKey | null",
  "context": {}
}
```

Response:
```json
{
  "journey": {
    "id": "uuid",
    "name": "string",
    "domain": "string",
    "productKey": "string",
    "ownerTeam": "string"
  },
  "version": {
    "id": "uuid",
    "version": "string",
    "status": "ACTIVE"
  },
  "stage": {
    "stageKey": "string",
    "stageName": "string",
    "stageType": "START | NORMAL | DECISION | END",
    "llmAssist": false,
    "promptTemplate": null
  },
  "executionBlueprint": {
    "steps": [
      {
        "capabilityKey": "string",
        "selector": "active",
        "resolvedVersion": "string | null",
        "required": true,
        "orderIndex": 10,
        "gate": { "type": "ALWAYS" },
        "inputPreview": {}
      }
    ],
    "transitionCandidates": [
      {
        "from": "string",
        "to": "string",
        "priority": 1,
        "condition": null,
        "conditionPass": true
      }
    ],
    "constraints": {},
    "decisionExplain": {}
  }
}
```

**Note for `get_journey` tool:** The journey designer does NOT have a single endpoint that returns all stages + capabilities in one call. To get full journey details, the tool must: (1) call `GET /api/journeys/:journeyId`, (2) call `GET /api/journeys/:journeyId/versions` to find the active version, (3) call `GET /api/journeys/:journeyId/versions/:versionId` to get the graph. OR: use `POST /api/journey/resolve` which returns stage details but only for one stage at a time. **Recommendation:** For `get_journey`, call steps 1+2+3 to get the full `graph_json` which contains all stages and transitions.

---

### Capability Registry (internal: `http://capability-registry:4200`, NO prefix — routes at `/`)

#### `GET /capabilities?domain=<domain>&status=ACTIVE`
Lists capabilities. Supports `domain`, `status`, `search`, `owner`, `tag` filters.

Response: `{ page, pageSize, total, items: [...] }` where each item has `capability_id, capability_key, display_name, description, domain, owner_team, status, tags`.

**Access headers:** requires `x-role: admin` (checked via `requirePermission`).

#### `POST /execute` — EXECUTE CAPABILITY
Request body:
```json
{
  "capability_key": "string",
  "version": "string | null",
  "invocation_source": "mcp-tool",
  "correlation_id": "session_id",
  "input_json": {},
  "requested_by": "mcp-app-v2"
}
```

Response:
```json
{
  "execution_id": "uuid",
  "capability_key": "string",
  "version": "string",
  "status": "SUCCEEDED | FAILED",
  "duration_ms": 100,
  "error_code": null,
  "error_message": null,
  "output_json": {}
}
```

Returns HTTP 200 on SUCCEEDED, HTTP 500 on FAILED. The `output_json` shape depends on the capability's execution_type: for HTTP capabilities it is `{ httpStatus: 200, body: {...} }`.

---

### Backend DB — `mcp_apps` Table

Columns available for `get_app_context`:
- `id`, `name`, `description`, `domain`, `product_key`
- `llm_resource_key`, `system_prompt`, `config_json` (JSONB)
- `app_version`, `intent_prompt_template`, `default_domain_code`
- `intent_confidence_threshold`, `fallback_journey_code`, `ui_theme`
- `status`, `created_at`, `updated_at`

**Note:** The `CREATE TABLE` DDL only has the base columns. Additional columns (`app_version`, `intent_prompt_template`, etc.) are added via `INSERT INTO mcp_apps (... app_version, intent_prompt_template, ...)` — meaning they exist in the live schema because the seeding code references them. These columns DO exist in production but are added via INSERT not ALTER TABLE.

---

### Backend DB — `mcp_sessions` Table

Columns available for `get_session_context`:
- `id`, `app_id`, `customer_cpf`
- `current_journey_id`, `current_stage_key`
- `context_json` (JSONB) — merged entity/capability output state
- `history_json` (JSONB array) — conversation turns
- `journey_code`, `journey_version` — added by V2 session update
- `channel`, `last_ui_json` — added by V2 session creation/update
- `status` (`ACTIVE | COMPLETED | ABANDONED`), `created_at`, `updated_at`

**Warning:** The base DDL does NOT include `channel`, `journey_code`, `journey_version`, or `last_ui_json`. These columns are added implicitly via `INSERT INTO mcp_sessions (app_id, customer_cpf, channel)` at V2 session creation. The live schema has these columns but they are not in the original `CREATE TABLE` block. When reading the session for `get_session_context`, all these fields should be read defensively with `|| null` fallbacks.

---

### Backend DB — Journey Lists (for `list_journeys`)

The V2 message handler queries the journey-designer's DB directly for available journeys. However, journey-designer is a separate service with its own DB. The tool handlers should NOT reach across DB boundaries. Instead, `list_journeys` should call `GET /api/journeys?domain=<domain>` on journey-designer.

The `domainCode` comes from `mcpApp.default_domain_code || mcpApp.domain`.

---

## Tool Schema Definitions (OpenAI strict mode)

All schemas use `strict: true`, `additionalProperties: false`, all properties in `required`.

### TOOL-01: `get_app_context`
```javascript
{
  type: 'function',
  function: {
    name: 'get_app_context',
    description: 'Returns the current MCP App configuration: domain, description, product key, and app config settings.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false
    }
  }
}
```
Note: No parameters needed — appId is injected from context, not from LLM.

### TOOL-02: `list_journeys`
```javascript
{
  type: 'function',
  function: {
    name: 'list_journeys',
    description: 'Lists available journeys for the current app domain. Returns journey names, descriptions, and product keys.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false
    }
  }
}
```
No LLM params — domain comes from context.

### TOOL-03: `get_journey`
```javascript
{
  type: 'function',
  function: {
    name: 'get_journey',
    description: 'Gets journey details including all stages, capabilities per stage, and transition rules.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        journey_id: {
          type: 'string',
          description: 'The UUID of the journey to inspect. Use list_journeys to get valid journey IDs.'
        }
      },
      required: ['journey_id'],
      additionalProperties: false
    }
  }
}
```

### TOOL-04: `execute_capability`
```javascript
{
  type: 'function',
  function: {
    name: 'execute_capability',
    description: 'Executes a capability with the given input parameters and returns the structured result.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        capability_key: {
          type: 'string',
          description: 'The capability key to execute (e.g. "consultar-cliente").'
        },
        input_json: {
          type: 'string',
          description: 'JSON string of input parameters for the capability.'
        }
      },
      required: ['capability_key', 'input_json'],
      additionalProperties: false
    }
  }
}
```
**Note on input_json:** OpenAI strict mode requires all nested objects to have `additionalProperties: false` with all fields in `required` — this is impractical for a dynamic capability input. The workaround is to type `input_json` as a `string` (LLM serializes to JSON string) and parse it in the handler. This is the same pattern used elsewhere in the codebase where dynamic input shapes are needed.

### TOOL-05: `advance_stage`
```javascript
{
  type: 'function',
  function: {
    name: 'advance_stage',
    description: 'Navigates to a specific stage in the current journey. Returns the new stage context including capabilities to execute.',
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
}
```

### TOOL-06: `get_session_context`
```javascript
{
  type: 'function',
  function: {
    name: 'get_session_context',
    description: 'Returns the current session state: journey, stage, session memory/context, and customer info if identified.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false
    }
  }
}
```

---

## Context Injection Design

The key design question is what `toolContext` needs to contain. Based on the handler requirements:

```javascript
const toolContext = {
  appId: mcpApp.id,           // for get_app_context, list_journeys
  sessionId: session.id,      // for get_session_context, advance_stage
  pool,                       // for get_app_context, get_session_context (direct DB)
  services: INTERNAL_SERVICE_MAP,  // for list_journeys, get_journey, execute_capability, advance_stage
  domainCode: mcpApp.default_domain_code || mcpApp.domain,  // for list_journeys, advance_stage
  channel: session.channel || 'web',  // for advance_stage (required by journey/resolve)
};
```

This context is built in `server.js` at the call site and passed as a closure to `executeTool`.

---

## Common Pitfalls

### Pitfall 1: `strict: true` with Nested Object Parameters

**What goes wrong:** Defining `input_json` as `type: 'object'` with `additionalProperties: true` (or no `additionalProperties` key) triggers an OpenAI API validation error: "In 'strict' mode, 'additionalProperties' is required to be supplied and to be false".

**Why it happens:** `strict: true` enforces that every nested object schema includes `additionalProperties: false` and has all properties in `required`. This is fundamentally incompatible with dynamic open-ended input schemas.

**How to avoid:** Type dynamic inputs as `type: 'string'` (JSON-serialized). The handler parses them with `JSON.parse`.

**Warning signs:** OpenAI API returns 400 with message about `additionalProperties`.

---

### Pitfall 2: Empty Parameters Schema for No-Arg Tools

**What goes wrong:** Defining `parameters: {}` (empty object) for tools with no arguments. OpenAI strict mode requires `parameters` to be a valid JSON Schema object.

**Why it happens:** OpenAI validates the schema even for empty tool definitions.

**How to avoid:** Always use `parameters: { type: 'object', properties: {}, required: [], additionalProperties: false }`.

---

### Pitfall 3: `execute_capability` Receiving Non-JSON `input_json` String

**What goes wrong:** The LLM passes `input_json` as a malformed string (e.g., Python dict syntax with single quotes).

**Why it happens:** LLMs occasionally produce invalid JSON in string arguments.

**How to avoid:** In the `execute_capability` handler, wrap `JSON.parse(args.input_json)` in a try/catch and throw a descriptive error if it fails. The agenticLoop will return this error to the LLM so it can retry with valid JSON.

---

### Pitfall 4: `advance_stage` Updating DB Without Session Persistence

**What goes wrong:** `advance_stage` calls journey-designer to resolve the new stage but does NOT update `mcp_sessions.current_stage_key` in the DB. Later calls to `get_session_context` return the old stage.

**Why it happens:** It's easy to forget DB writes inside tool handlers since they're focused on returning data.

**How to avoid:** `advance_stage` handler must update `mcp_sessions SET current_stage_key = $2, current_journey_id = $3, journey_code = $4, updated_at = NOW() WHERE id = $1` after successful resolution.

---

### Pitfall 5: Missing `x-role` Header to Capability Registry

**What goes wrong:** Calls to `POST /execute` return 403 Forbidden.

**Why it happens:** The capability registry uses `requirePermission(req, 'capability:execute')` which checks the `x-role` header. Without it, the role defaults to something without execute permission.

**How to avoid:** Always include `'x-role': 'admin'` header in calls to capability-registry from tool handlers (same as V2 handler in server.js).

---

### Pitfall 6: `get_journey` — No Single-Endpoint Full Journey Detail

**What goes wrong:** Assuming there's an endpoint that returns all stages + transitions in a single call.

**Why it happens:** The journey designer's `GET /api/journeys/:journeyId` returns only journey metadata (name, domain, product_key, etc.), NOT the graph/stages. The graph lives in `journey_versions.graph_json`.

**How to avoid:** `get_journey` handler must: (1) `GET /api/journeys/:journeyId` for metadata, (2) `GET /api/journeys/:journeyId/versions` to find the ACTIVE version, (3) `GET /api/journeys/:journeyId/versions/:versionId` for the graph. Parse `graph_json.stages` and `graph_json.transitions`.

---

### Pitfall 7: docker-compose does NOT inject `REGISTRY_INTERNAL_BASE_URL` / `JOURNEY_INTERNAL_BASE_URL` for `buddy-backend`

**What goes wrong:** Tool handlers use `context.services.registry` and `context.services.journey` — these resolve to hardcoded Docker service names (`http://capability-registry:4200` and `http://journey-designer:4400`). This works inside the Docker network.

**Impact:** No change needed — the existing `INTERNAL_SERVICE_MAP` defaults already point to the correct Docker hostnames. Just ensure `context.services = INTERNAL_SERVICE_MAP` is passed correctly.

---

## Code Examples

### Handler: execute_capability.js
```javascript
// Source: mirrors V2 handler in server.js:3456-3498
export async function executeCapability(args, context) {
  const { services, sessionId } = context;
  let inputJson;
  try {
    inputJson = JSON.parse(args.input_json);
  } catch {
    throw new Error(`input_json is not valid JSON: ${args.input_json}`);
  }

  const execUrl = `${services.registry}/execute`;
  const res = await fetch(execUrl, {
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
  if (!res.ok && data.status !== 'SUCCEEDED') {
    throw new Error(`Capability execution failed: ${data.error_message || data.message}`);
  }

  return {
    execution_id: data.execution_id,
    capability_key: data.capability_key,
    status: data.status,
    duration_ms: data.duration_ms,
    output: data.output_json
  };
}
```

### Handler: advance_stage.js
```javascript
// Source: mirrors journey resolve calls in server.js:3390-3404
export async function advanceStage(args, context) {
  const { services, pool, sessionId, appId, domainCode, channel } = context;

  // Load session to get current journey product_key
  const sResult = await pool.query(
    'SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2',
    [sessionId, appId]
  );
  if (!sResult.rowCount) throw new Error(`Session not found: ${sessionId}`);
  const session = sResult.rows[0];

  // Resolve the new stage via journey-designer
  const resolveRes = await fetch(`${services.journey}/api/journey/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-tool' },
    body: JSON.stringify({
      domain: domainCode,
      productKey: session.context_json?._last_product_key || 'ALL',
      actorRole: 'agent',
      channel: channel,
      stageHint: args.target_stage_key,
      context: { cpf: session.customer_cpf, ...(session.context_json || {}) }
    }),
    signal: AbortSignal.timeout(10000)
  });

  if (!resolveRes.ok) {
    const errBody = await resolveRes.json().catch(() => ({}));
    throw new Error(`Journey resolve failed: ${errBody.message || resolveRes.status}`);
  }

  const journeyResult = await resolveRes.json();
  const newStageKey = journeyResult.stage?.stageKey;
  const newJourneyCode = journeyResult.journey?.journeyCode || journeyResult.journey?.code;

  // Persist stage advancement to DB
  await pool.query(
    `UPDATE mcp_sessions SET
      current_stage_key = $2,
      current_journey_id = $3,
      journey_code = $4,
      updated_at = NOW()
     WHERE id = $1`,
    [sessionId, newStageKey, journeyResult.journey?.id || session.current_journey_id, newJourneyCode || session.journey_code]
  );

  return {
    stage: journeyResult.stage,
    capabilities: journeyResult.executionBlueprint?.steps || [],
    transitions: journeyResult.executionBlueprint?.transitionCandidates || []
  };
}
```

### Wiring in server.js (V2 message handler)
```javascript
// In the V2 message handler, replace direct capability/journey calls with:
const toolContext = {
  appId: mcpApp.id,
  sessionId: session.id,
  pool,
  services: INTERNAL_SERVICE_MAP,
  domainCode: mcpApp.default_domain_code || mcpApp.domain,
  channel: session.channel || 'web',
};

const finalResponse = await callLLMWithTools(
  mcpApp.llm_resource_key,
  messages,
  toolSchemas,
  (toolName, toolArgs) => executeTool(toolName, toolArgs, toolContext)
);
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|---|---|---|---|
| `functions` API (OpenAI) | `tools` API with `type: 'function'` | OpenAI deprecated `functions` in 2023 | `tools` is required; `functions` is no longer accepted |
| `response_format: json_object` | Omit `response_format` when using tools | Always true | These two options are mutually exclusive; existing `callLLM` uses json_object, so it cannot be reused for tool calls |

**Deprecated/outdated:**
- `functions` array parameter: replaced by `tools` array. Server.js already uses `tools` correctly.

---

## Open Questions

1. **Feature flag for V2 handler migration**
   - What we know: Prior decision [Init] requires a feature flag to guard handler migration
   - What's unclear: Should the flag be an env var, a DB column on `mcp_apps`, or an in-memory config? The current codebase has no feature flag infrastructure.
   - Recommendation: Use `process.env.USE_TOOL_LOOP` boolean env var — simplest, consistent with existing env var pattern, and can be set per-container in docker-compose without redeployment.

2. **Where `callLLMWithTools` is invoked from**
   - What we know: `callLLMWithTools` exists but is NEVER called in the current codebase (only defined). The V2 message handler still uses the old prompt-driven flow.
   - What's unclear: Phase 2 should add the 6 tool handlers. Does it also wire them into the V2 message handler, or just make them available?
   - Recommendation: Phase 2 should add the handlers AND wire them in behind the feature flag. Without a call site, the tools cannot be tested end-to-end.

3. **`product_key` resolution in `advance_stage`**
   - What we know: `POST /api/journey/resolve` requires `productKey`. This must come from session context (`context_json._last_product_key`) or be passed to the tool.
   - What's unclear: What if the session has no `_last_product_key` yet (first message)?
   - Recommendation: Fall back to `mcpApp.product_key`. Add `productKey` to `toolContext` as `context.productKey = session.context_json?._last_product_key || mcpApp.product_key`.

---

## Sources

### Primary (HIGH confidence)
- Direct inspection of `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/backend/src/server.js` — V2 message handler (lines 3124-3657), INTERNAL_SERVICE_MAP (line 22), callLLMWithTools (lines 1758-1789)
- Direct inspection of `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/backend/src/tools/executor.js` — existing executeTool pattern
- Direct inspection of `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/JourneyDesigner/src/routes/api.js` — resolveJourneyInternal (lines 655-806), GET /journeys (lines 215-254), GET /journeys/:id (lines 256-272), GET versions (lines 467-483)
- Direct inspection of `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/JourneyDesigner/sql/schema.sql` — DB schema for journeys, stages, transitions
- Direct inspection of `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/CapabilityRegistry/src/routes/index.js` — POST /execute (lines 422-585), GET /capabilities (lines 48-92)
- Direct inspection of `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/docker-compose.yml` — service names, ports, environment variables

### Secondary (MEDIUM confidence)
- OpenAI strict tool schema constraints: verified from Phase 1 research (same codebase, same API)

---

## Metadata

**Confidence breakdown:**
- Exact API endpoints: HIGH — read directly from service source files
- Tool schema patterns: HIGH — verified from Phase 1 (strict mode constraints well-documented)
- Context injection design: HIGH — derived from existing codebase patterns
- `mcp_sessions` schema: MEDIUM — base DDL is in CREATE TABLE block; additional columns (`channel`, `journey_code`, `last_ui_json`) inferred from INSERT/UPDATE usage but not in original DDL

**Research date:** 2026-02-27
**Valid until:** 2026-03-29 (service APIs are stable; 30-day window for stable backend services)
