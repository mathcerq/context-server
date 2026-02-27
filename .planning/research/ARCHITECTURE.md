# Architecture Research

**Domain:** LLM Tool-Calling Agent System (Node.js/Express backend)
**Researched:** 2026-02-27
**Confidence:** HIGH — core OpenAI tool-calling protocol verified via official documentation; integration patterns verified against actual codebase

---

## Standard Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                      Client (EOIW Frontend)                      │
│              POST /api/v2/mcp-apps/:id/sessions/:id/message      │
└──────────────────────────────┬──────────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────────┐
│                    V2 Message Handler (server.js)                │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐   │
│  │ Tool Registry│  │  LLM Loop    │  │  Tool Executor       │   │
│  │              │  │              │  │                      │   │
│  │ - list tools │  │ - build msgs │  │ - dispatch by name   │   │
│  │ - get schema │  │ - call LLM   │  │ - call microservice  │   │
│  │ - resolve by │  │ - parse resp │  │ - return result JSON │   │
│  │   app/context│  │ - tool loop  │  │                      │   │
│  └──────┬───────┘  └──────┬───────┘  └──────────┬───────────┘   │
│         │                 │                      │               │
│         └────────────────►│◄─────────────────────┘               │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                  Session + Memory Layer                  │    │
│  │  history_json · context_json · 4 memory tables          │    │
│  └─────────────────────────────────────────────────────────┘    │
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTP (internal Docker network)
          ┌────────────────────┼───────────────────────┐
          │                    │                       │
┌─────────▼──────┐  ┌──────────▼──────┐  ┌────────────▼────────┐
│ Journey        │  │ Capability      │  │ UI Component        │
│ Designer :4400 │  │ Registry :4200  │  │ Registry :4800      │
│                │  │                 │  │                     │
│ /api/journeys  │  │ /capabilities   │  │ /api/ui/resolve     │
│ /journey/      │  │ /execute        │  │ /api/components/... │
│  resolve       │  │                 │  │                     │
└────────────────┘  └─────────────────┘  └─────────────────────┘
          │
┌─────────▼──────────────────────────────┐
│ Backend DB :4000 (self-reference)       │
│ /api/customers/:cpf/context             │
│ memory tables via pool directly         │
└────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Location |
|-----------|----------------|----------|
| Tool Registry | Holds the catalog of tool definitions (name, description, JSON Schema). Returns the `tools` array that gets passed to the LLM API call. Resolves which tools are available for a given MCP App context. | New module in `backend/src/tools/registry.js` |
| LLM Loop | Manages the agentic conversation loop. Calls `callLLM` with tools, detects `finish_reason === "tool_calls"`, dispatches each tool call to the Executor, appends results as `role: "tool"` messages, and re-calls the LLM. Exits when `finish_reason === "stop"` or max iterations reached. | New function in `backend/src/tools/loop.js` or inline in V2 handler |
| Tool Executor | Dispatches a named tool call to its implementation. Each implementation calls the appropriate microservice HTTP endpoint and returns a result object. Acts as the router: `"list_journeys"` → Journey Designer call, `"execute_capability"` → Capability Registry call, etc. | New module in `backend/src/tools/executor.js` |
| Tool Implementations | Individual functions, one per tool. Contain the HTTP call logic to microservices. Accept parsed arguments, return result JSON. | New modules in `backend/src/tools/implementations/` |
| callLLM (extended) | Must be extended to accept a `tools` parameter and stop forcing `response_format: json_object` (incompatible with tool-calling mode). Must return the full message object, not just parsed content. | Modify existing `callLLM` in `backend/src/server.js` |
| V2 Handler | Entry point that wires together: load app/session, build system prompt, call LLM Loop, persist session/memory, return response. Becomes thin orchestrator. | Modify existing handler in `backend/src/server.js` lines 3086-3619 |
| Session + Memory Layer | Stores `history_json` (conversation turns), `context_json` (accumulated data), journey state, customer memory. Unchanged structurally — tool results feed into it the same way capability outputs currently do. | Existing `memory.js` + `mcp_sessions` table |

---

## Recommended Project Structure

```
backend/src/
├── server.js                    # V2 handler modified — thinner, delegates to loop
├── memory.js                    # Unchanged
└── tools/
    ├── registry.js              # Tool catalog + context-aware tool resolution
    ├── loop.js                  # Agentic loop: callLLM → detect tool_calls → execute → repeat
    ├── executor.js              # Dispatch: toolName → implementation function
    └── implementations/
        ├── get_app_context.js   # Reads mcpApp config from already-loaded app object
        ├── list_journeys.js     # GET /api/journeys?domain=X via Journey Designer
        ├── get_journey.js       # GET /api/journeys/:id via Journey Designer
        ├── list_capabilities.js # GET /capabilities?domain=X via Capability Registry
        ├── execute_capability.js# POST /execute via Capability Registry
        ├── advance_stage.js     # POST /journey/resolve with stageHint via Journey Designer
        └── get_session_context.js # Reads session memory from pool/memory module
```

### Structure Rationale

- **tools/registry.js:** Isolates tool discovery from tool execution. The LLM Loop only needs the registry to get the `tools` array for the API call. This is the only place that needs updating when a new tool is added.
- **tools/loop.js:** Isolates the agentic loop logic so it can be tested independently without a full HTTP request context. The loop is stateless about what the tools do — it only manages message accumulation and iteration.
- **tools/executor.js:** The single dispatch point. Keeps the loop clean. New tools require adding one line here and one implementation file.
- **tools/implementations/:** One file per tool keeps implementations focused and independently changeable. Each file knows about one microservice endpoint.

---

## Architectural Patterns

### Pattern 1: The Agentic While Loop

**What:** The core control flow. The LLM receives a system prompt, user message, and tools array. If it responds with `finish_reason === "tool_calls"`, all requested tools are executed and their results appended as `role: "tool"` messages. The LLM is called again with the updated message history. This repeats until `finish_reason === "stop"` or a max iteration guard fires.

**When to use:** Always — this replaces the current linear 11-step pipeline. The LLM drives what happens next instead of the handler hardcoding the sequence.

**Trade-offs:** Adds latency per tool call compared to the current parallel execution approach. Upside: the LLM can make conditional decisions about which capabilities to call and when to advance stages, enabling dynamic behavior the current system cannot support.

**Example:**
```javascript
// tools/loop.js
async function runToolLoop(llmResourceKey, messages, tools, executor, { maxIterations = 10 } = {}) {
  let iterations = 0;

  while (iterations < maxIterations) {
    iterations++;

    // Call LLM with tool definitions
    const response = await callLLMWithTools(llmResourceKey, messages, tools);
    const assistantMessage = response.choices[0].message;

    // Accumulate assistant message in history
    messages.push(assistantMessage);

    // Exit: LLM produced final response
    if (response.choices[0].finish_reason === 'stop' || !assistantMessage.tool_calls?.length) {
      return { finalMessage: assistantMessage.content, messages, iterations };
    }

    // Execute all requested tool calls (may be parallel)
    const toolResults = await Promise.all(
      assistantMessage.tool_calls.map(async (toolCall) => {
        const args = JSON.parse(toolCall.function.arguments);
        const result = await executor.execute(toolCall.function.name, args);
        return {
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(result)
        };
      })
    );

    // Append all tool results to message history
    messages.push(...toolResults);
  }

  // Max iterations reached — return last content or a fallback
  const lastAssistant = [...messages].reverse().find(m => m.role === 'assistant');
  return { finalMessage: lastAssistant?.content || 'Processing limit reached.', messages, iterations };
}
```

### Pattern 2: Tool Registry with JSON Schema

**What:** Each tool is defined once as a static object matching the OpenAI function definition format. The registry assembles the `tools` array filtered to what the current MCP App should expose.

**When to use:** At handler startup for each request — the system prompt and tools array are assembled from the registry per-request, allowing per-app tool scoping.

**Trade-offs:** Stateless registry (computed per request) is simpler than a dynamic registry, at the cost of not supporting runtime tool registration. For the current scope (fixed set of 7 tools), static is correct.

**Example:**
```javascript
// tools/registry.js
const TOOL_DEFINITIONS = {
  get_app_context: {
    type: 'function',
    function: {
      name: 'get_app_context',
      description: 'Returns the current MCP App configuration: domain, available features, and app settings.',
      parameters: {
        type: 'object',
        properties: {},
        required: []
      }
    }
  },
  list_journeys: {
    type: 'function',
    function: {
      name: 'list_journeys',
      description: 'Lists all journeys available in the current app domain. Returns journey names, product keys, and descriptions.',
      parameters: {
        type: 'object',
        properties: {
          domain: { type: 'string', description: 'Domain code to filter journeys. Uses app default if omitted.' }
        },
        required: []
      }
    }
  },
  execute_capability: {
    type: 'function',
    function: {
      name: 'execute_capability',
      description: 'Executes a capability by key. Returns the capability output.',
      parameters: {
        type: 'object',
        properties: {
          capability_key: { type: 'string', description: 'The capability key to execute.' },
          input: { type: 'object', description: 'Input parameters for the capability.' }
        },
        required: ['capability_key']
      }
    }
  }
  // ... other tools
};

function getToolsForApp(mcpApp) {
  // All tools enabled by default; can be filtered by app config
  const enabledTools = mcpApp.enabled_tools || Object.keys(TOOL_DEFINITIONS);
  return enabledTools
    .filter(name => TOOL_DEFINITIONS[name])
    .map(name => TOOL_DEFINITIONS[name]);
}
```

### Pattern 3: callLLM Extension for Tool-Calling Mode

**What:** The existing `callLLM` function forces `response_format: { type: 'json_object' }` and returns only parsed JSON content. Tool-calling is incompatible with forced JSON response format — the API will reject the combination. `callLLM` must be extended to support an optional `tools` parameter that switches it to tool-calling mode, returning the full message object instead of parsed content.

**When to use:** The agentic loop calls a new variant; existing callers (intent classification, summary generation) continue using the current behaviour unchanged.

**Trade-offs:** Two modes in one function increases complexity. Alternative: add `callLLMWithTools` as a separate function. The separate function approach is cleaner and avoids breaking existing callers.

**Example:**
```javascript
// New function alongside existing callLLM — does NOT force json_object format
async function callLLMWithTools(resourceKey, messages, tools) {
  // ... same resource resolution logic as callLLM ...
  const body = { model, temperature, messages };
  if (tools?.length) {
    body.tools = tools;
    body.tool_choice = 'auto';
    // NOTE: response_format NOT set — incompatible with tool-calling
  }

  const llmRes = await fetch(endpointUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authRef}` },
    body: JSON.stringify(body)
  });

  const llmData = await llmRes.json();
  // Return full response object, not parsed content
  return llmData;
}
```

---

## Data Flow

### Request Flow (Tool-Driven Architecture)

```
Client: POST /api/v2/mcp-apps/:appId/sessions/:sessionId/message
  { message, customerCpf }
        │
        ▼
Handler: Load MCP App + Session from DB
        │
        ▼
Handler: Build initial messages array
  [
    { role: 'system', content: <dynamic system prompt with tool instructions> },
    ...history.slice(-10),           ← conversation history
    { role: 'user', content: message }
  ]
        │
        ▼
Tool Registry: getToolsForApp(mcpApp)
  → returns tools[] array (JSON Schema definitions)
        │
        ▼
┌─────────────────────────── LLM LOOP ───────────────────────────────┐
│                                                                     │
│  callLLMWithTools(resourceKey, messages, tools)                     │
│        │                                                            │
│        ▼                                                            │
│  response.choices[0].finish_reason === ?                            │
│        │                                                            │
│   "stop"──────────────────────────────────► EXIT LOOP              │
│        │                                    finalMessage = content  │
│   "tool_calls"                                                      │
│        │                                                            │
│        ▼                                                            │
│  messages.push(assistantMessage)  ← accumulate tool call request   │
│        │                                                            │
│        ▼                                                            │
│  For each toolCall in assistantMessage.tool_calls:                  │
│    executor.execute(name, JSON.parse(arguments))                    │
│        │                                                            │
│        ▼                                                            │
│  Tool Executor dispatches to implementation:                        │
│    "list_journeys"      → GET journey-designer:4400/api/journeys    │
│    "execute_capability" → POST capability-registry:4200/execute     │
│    "get_session_context"→ pool query / memory.loadMemory()          │
│    "advance_stage"      → POST journey-designer:4400/journey/resolve│
│    ...                                                              │
│        │                                                            │
│        ▼                                                            │
│  messages.push({ role:'tool', tool_call_id, content: result })     │
│        │                                                            │
│        └──────────────────────► loop back to callLLMWithTools       │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
        │
        ▼
Handler: Extract finalMessage (LLM's text response)
        │
        ▼
Handler: Collect tool execution results from messages
  (scan messages for role:'tool' — these are capability outputs)
        │
        ▼
Handler: Resolve UI component
  resolveUIComponent(domain, productKey, journeyCode, stageCode)
        │
        ▼
Handler: Update session in DB
  history_json, context_json, current_stage_key, last_ui_json
        │
        ▼
Handler: Persist memory (non-blocking)
        │
        ▼
Response: { session_id, chat_message, ui, journey_state, debug }
```

### Message Accumulation Pattern

The messages array grows with each tool call round-trip. This is the standard OpenAI pattern — the entire conversation including tool calls and results must be included in every subsequent LLM call:

```
[system]                          ← static per request
[user: "quero segunda via"]       ← current message
[assistant: tool_calls=[list_journeys]] ← LLM iteration 1 response
[tool: id=x, "journeys: [...]"]   ← list_journeys result
[assistant: tool_calls=[execute_capability{segunda_via}]] ← LLM iteration 2
[tool: id=y, "output: {boleto_url:...}"] ← execute_capability result
[assistant: content="Sua segunda via foi gerada..."] ← final stop
```

### Key Data Flows

1. **App Context Discovery:** LLM calls `get_app_context` → handler reads already-loaded `mcpApp` object → returns domain, config, settings as JSON
2. **Journey Discovery:** LLM calls `list_journeys(domain)` → HTTP GET `journey-designer:4400/api/journeys?domain=X` → returns journey list with names and product_keys
3. **Capability Execution:** LLM calls `execute_capability(key, input)` → HTTP POST `capability-registry:4200/execute` → returns output_json
4. **Stage Navigation:** LLM calls `advance_stage(product_key, stage_hint, context)` → HTTP POST `journey-designer:4400/api/journey/resolve` → returns new stage + execution blueprint
5. **Session Context:** LLM calls `get_session_context` → reads `pool` for session data + calls `memory.loadMemory(sessionId, cpf)` → returns compact context pack

---

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| Current (single tenant, <100 concurrent) | Inline tool execution per loop iteration is fine. No caching needed. Docker internal network latency is negligible. |
| 100-1k concurrent sessions | Tool execution latency accumulates per loop iteration. Add response caching for `list_journeys` (journeys change rarely). Consider `Promise.all` for parallel tool calls when the LLM requests multiple in one turn. |
| 1k+ concurrent sessions | Tool call results should be cached per session per turn. LLM loop iterations add 1-3 extra LLM calls per request (vs current 2) — monitor token costs. Consider connection pooling for microservice HTTP calls. |

### Scaling Priorities

1. **First bottleneck:** LLM API latency multiplied by tool loop iterations. Each iteration adds ~500-2000ms. Mitigation: prefer models with low latency for tool calling; cap `maxIterations` at 8-10; surface tool call count in debug output for monitoring.
2. **Second bottleneck:** Memory/session persistence during a multi-turn tool loop. Current approach writes to DB at end of request — this is correct and should be kept.

---

## Anti-Patterns

### Anti-Pattern 1: Forcing `response_format: json_object` with Tool Calling

**What people do:** Pass both `tools` and `response_format: { type: 'json_object' }` to the LLM API.

**Why it's wrong:** OpenAI rejects this combination. The existing `callLLM` function always sets `response_format: json_object`. If tools are naively added to the same function, every tool-calling request will fail with a 400 error.

**Do this instead:** Use a separate `callLLMWithTools` function that omits `response_format`. Keep the original `callLLM` for all non-tool calls (intent classification, memory summarization). See Pattern 3 above.

### Anti-Pattern 2: Unlimited Loop Iterations

**What people do:** Run the tool loop without a maximum iteration guard.

**Why it's wrong:** If the LLM enters a reasoning loop (calls `list_journeys` repeatedly, or gets stuck calling tools that produce unexpected output), the request never completes. It runs until the HTTP timeout fires, consuming LLM tokens for every iteration.

**Do this instead:** Set `maxIterations = 10` (or configurable per app). On exceeding the limit, return the last available assistant message content or a generic fallback. Log the `iterations` count in the debug response payload.

### Anti-Pattern 3: Prompt-Injecting Business Data Alongside Tools

**What people do:** Keep injecting journey lists, customer products, and hardcoded greeting logic into the system prompt even after adding tool calling.

**Why it's wrong:** This defeats the purpose of tool calling. The LLM receives stale static data in the prompt AND can call tools to get the same data. It creates ambiguity about which source is authoritative. The system stays tied to specific business entities.

**Do this instead:** The system prompt instructs the LLM about its role and the available tools. Business data is fetched exclusively via tools at runtime. Remove `journeyList`, `productList`, `appContext` injection from the classification prompt. Replace the hardcoded greeting with LLM-driven behavior via `get_app_context`.

### Anti-Pattern 4: Blocking the Loop on Sequential Tool Calls

**What people do:** Process `tool_calls` one at a time with sequential `await` even when the LLM requests multiple tools in a single turn.

**Why it's wrong:** The LLM may request `list_journeys` and `get_session_context` in the same turn (independent calls). Sequential execution doubles the latency unnecessarily.

**Do this instead:** Use `Promise.all` to execute all tool calls in a single turn concurrently. Append results in the order of the original `tool_calls` array (the `tool_call_id` links them). See the loop example in Pattern 1.

### Anti-Pattern 5: Accumulating Unbounded Message History in the Loop

**What people do:** Pass the full session `history_json` (potentially 50+ turns) plus the growing tool call messages into every LLM call within the loop.

**Why it's wrong:** Each loop iteration re-sends the full history. With 50 turns of history + 4 tool call round-trips = 58+ messages per LLM call by the last iteration. This hits context limits and inflates token costs.

**Do this instead:** The loop's working messages array starts with `[system, ...history.slice(-10), user]` (the V2 handler already does this). Only the tool call turns appended within the current loop execution are added beyond that initial window. The full history is persisted at DB level, not passed to every LLM call.

---

## Integration Points

### Existing Microservices (Tools Bridge To These)

| Microservice | Port | Tool(s) That Call It | Endpoint | Notes |
|---|---|---|---|---|
| Journey Designer | 4400 | `list_journeys`, `get_journey`, `advance_stage` | `GET /api/journeys`, `GET /api/journeys/:id`, `POST /api/journey/resolve` | Auth via `x-role: admin` header. Already used in V2 handler — same pattern. |
| Capability Registry | 4200 | `list_capabilities`, `execute_capability` | `GET /capabilities`, `POST /execute` | `execute` requires `capability_key`, `input_json`. Already used in V2 handler. |
| UI Component Registry | 4800 | Not a tool — resolved by handler after loop exits | `GET /api/ui/resolve` | UI resolution stays in handler, not exposed as LLM tool. LLM focuses on data; UI is derived from results. |
| Backend (self) | 4000 | `get_session_context` | DB pool direct + `memory.loadMemory()` | Self-call via pool avoids HTTP round-trip for context |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| V2 Handler → Tool Registry | Direct function call | Sync, in-process |
| V2 Handler → LLM Loop | Direct function call, passes messages array and tools array | Loop returns `{ finalMessage, messages, iterations }` |
| LLM Loop → Tool Executor | Direct function call per tool call | Async, returns JSON result |
| Tool Executor → Implementations | Direct function call by name lookup | One function per tool |
| Tool Implementations → Microservices | HTTP via `fetch()` using `INTERNAL_SERVICE_MAP` | Existing pattern, no change |
| callLLMWithTools → Resource Registry | HTTP (existing callLLM pattern) | Resolves endpoint URL and auth token per-call |

### What Does NOT Change

- `INTERNAL_SERVICE_MAP` — same service addresses
- `memory.js` module — same 4-table structure, same `loadMemory`, `saveConversationalMemory`, `saveJourneyState`, `updateCustomerMemory`
- Session schema (`mcp_sessions`) — same columns, `history_json` now stores messages including tool call turns or just user/assistant turns (design decision: store only user/assistant in history, not raw tool messages)
- Response contract `{ session_id, chat_message, ui, journey_state, debug }` — unchanged, EOIW frontend requires this shape
- `resolveUIComponent` and `buildUIBlock` — called after loop exits, same as now

---

## Suggested Build Order

The components have strict dependencies. Build in this order:

### Phase 1: Extend callLLM (Foundation)

Add `callLLMWithTools(resourceKey, messages, tools)` alongside the existing `callLLM`. This is the lowest-level dependency — everything else depends on it.

**Validation:** Unit test with a bare tool definition; confirm the LLM returns `tool_calls` in the response when a tool is relevant.

### Phase 2: Tool Registry (Definitions First)

Implement `tools/registry.js` with static tool definitions for all 7 planned tools. Do not implement the execution logic yet — just the JSON Schema definitions and `getToolsForApp(mcpApp)`.

**Validation:** Call `getToolsForApp` with a mock app; confirm the returned array matches OpenAI tool format. Paste a definition into the OpenAI Playground to confirm the LLM calls it correctly.

### Phase 3: Tool Executor + First Two Implementations (Prove the Loop)

Implement `tools/executor.js` and two implementations: `get_app_context` (simplest — reads already-loaded data, no HTTP call) and `list_journeys` (first real microservice call). Implement `tools/loop.js` with max-iteration guard.

**Validation:** Wire these three pieces into a standalone test handler (separate Express route or test script). Confirm: LLM receives tools, calls `get_app_context`, receives result, calls `list_journeys`, receives journey list, produces a `finish_reason: stop` response.

### Phase 4: Remaining Tool Implementations

Add the remaining 5 implementations in dependency order:
1. `get_journey` — prerequisite for capability-aware decisions
2. `get_session_context` — needed for stateful interactions
3. `execute_capability` — core action tool
4. `advance_stage` — navigation tool
5. `list_capabilities` — discovery tool (LLM can explore capabilities of a stage)

### Phase 5: V2 Handler Refactor

Replace the 11-step pipeline with the tool loop. Key changes:
- Remove: intent classification prompt injection (steps 3-3b)
- Remove: hardcoded confidence check + greeting fallback (step 4)
- Remove: journey resolve HTTP call (step 5)
- Remove: silent capability execution loop (step 6)
- Replace: with `runToolLoop(resourceKey, messages, tools, executor)`
- Keep: session load/persist, memory persistence, UI resolution, response formatting

This is the highest-risk phase — the handler is 500+ lines and the entire V2 pipeline changes. Build this after all tool implementations are validated independently.

### Phase 6: System Prompt Design

Write the dynamic system prompt that instructs the LLM:
- It has tools available (list them by name)
- When to call each tool
- How to conduct the conversation
- What the session context means

This is iterative — refine based on observed LLM behavior in Phase 5.

---

## Sources

- [OpenAI: How to build an agent with the Node.js SDK](https://cookbook.openai.com/examples/how_to_build_an_agent_with_the_node_sdk) — HIGH confidence (official OpenAI documentation)
- [OpenAI: Function Calling Guide](https://platform.openai.com/docs/guides/function-calling) — HIGH confidence (official documentation)
- [Cloudflare Workers: OpenAI Function Calls Tutorial](https://developers.cloudflare.com/workers/tutorials/openai-function-calls-workers/) — HIGH confidence (verified implementation pattern)
- [Prompt Engineering Guide: Function Calling in AI Agents](https://www.promptingguide.ai/agents/function-calling) — MEDIUM confidence (community guide, consistent with official docs)
- [Simon Willison: Designing Agentic Loops](https://simonwillison.net/2025/Sep/30/designing-agentic-loops/) — MEDIUM confidence (practitioner article, good production guidance)
- [Braintrust: The canonical agent architecture](https://www.braintrust.dev/blog/agent-while-loop) — MEDIUM confidence (practitioner article)
- Existing codebase analysis (`backend/src/server.js` lines 3086-3619, `backend/src/memory.js`, `CapabilityRegistry/src/routes/index.js`, `JourneyDesigner/src/routes/api.js`) — HIGH confidence (direct inspection)

---
*Architecture research for: LLM Tool-Calling Agent System (Buddy Platform V2 Handler)*
*Researched: 2026-02-27*
