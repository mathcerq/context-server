---
phase: 02-core-tools
verified: 2026-02-27T20:54:00Z
status: passed
score: 11/11 must-haves verified
---

# Phase 2: Core Tools Verification Report

**Phase Goal:** The LLM can discover app context, list and inspect journeys, query session state, execute capabilities, and advance stages — all via tool calls against existing microservice APIs
**Verified:** 2026-02-27T20:54:00Z
**Status:** PASSED
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | The LLM can call `get_app_context` and receive the current MCP App domain, description, and config | VERIFIED | Handler queries `SELECT * FROM mcp_apps WHERE id = $1`, returns app_id, name, description, domain, product_key, default_domain_code, config (from config_json), status. Schema registered with strict:true, no params. |
| 2 | The LLM can call `list_journeys` and receive a list of journeys with names and descriptions for the current app | VERIFIED | Handler calls `GET ${services.journey}/api/journeys?domain=...` with x-role:admin header, 10s timeout, returns `{ journeys: data.items }`. Schema registered with strict:true, no params. |
| 3 | The LLM can call `get_journey` with a journey ID and receive stages, capabilities per stage, and transition rules | VERIFIED | Handler makes 3 sequential HTTP calls (metadata, versions list, active version graph), parses graph_json (handles string or object), returns `{ journey, stages, transitions, start_stage_key }`. Schema requires journey_id param. |
| 4 | The LLM can call `execute_capability` with capability ID and input params and receive the execution result | VERIFIED | Handler parses input_json string, POSTs to `${services.registry}/execute` with x-role:admin, returns `{ execution_id, capability_key, status, duration_ms, output }`. Schema requires capability_key + input_json params. |
| 5 | The LLM can call `advance_stage` and receive the new stage context after navigation | VERIFIED | Handler loads session from DB, POSTs to `/api/journey/resolve` with stageHint, then CRITICALLY persists new stage_key via `UPDATE mcp_sessions SET current_stage_key = $2, current_journey_id = $3, journey_code = $4`. Returns `{ stage, capabilities, transitions }`. |
| 6 | The LLM can call `get_session_context` and receive current journey state, stage, memory, and customer info | VERIFIED | Handler queries `SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2`, returns session_id, app_id, status, customer_cpf, current_journey_id, current_stage_key, journey_code, context (from context_json), channel, created_at, updated_at. |
| 7 | All 6 tool schemas are present in toolSchemas array and pass OpenAI strict mode | VERIFIED | Runtime verification: 7 schemas (echo + 6 core), all have strict:true and additionalProperties:false. getToolByName returns correct schema for all 7 names. |
| 8 | executeTool accepts context third argument and passes it to handler functions | VERIFIED | Signature is `executeTool(toolName, args, context = {})`, dispatches via `handler(args, context)`. Runtime test: echo still works with 3-arg call. |
| 9 | callLLMWithTools is invoked from V2 handler with toolContext closure | VERIFIED | Line 3175: `callLLMWithTools(mcpApp.llm_resource_key, toolMessages, toolSchemas, (toolName, toolArgs) => executeTool(toolName, toolArgs, toolContext))`. toolContext includes appId, sessionId, pool, services (INTERNAL_SERVICE_MAP), domainCode, channel, productKey. |
| 10 | USE_TOOL_LOOP env var gates the new path — when falsy, old handler runs unchanged | VERIFIED | Line 3154: `if (process.env.USE_TOOL_LOOP === 'true')`. The entire tool-driven block is inside this if-statement. The existing prompt-driven handler starts at line 3205 and runs only when the flag is not 'true'. |
| 11 | With USE_TOOL_LOOP=true, response includes mode:'tool-driven' | VERIFIED | Line 3196: `mode: 'tool-driven'` in the res.json() response object. |

**Score:** 11/11 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `backend/src/tools/registry.js` | 7 tool schemas (echo + 6 core) | VERIFIED (156 lines) | All schemas have type:'function', strict:true, additionalProperties:false. Runtime confirmed 7 schemas, all names resolve via getToolByName. |
| `backend/src/tools/executor.js` | Context-aware dispatch with 7 handlers | VERIFIED (85 lines) | Imports all 6 handler modules + inline echo. executeTool validates against registry, checks handler exists, dispatches with context. No error swallowing — errors propagate to agenticLoop. |
| `backend/src/tools/handlers/get_app_context.js` | DB query handler for mcp_apps | VERIFIED (44 lines) | Exports getAppContext. Queries pool with appId, throws on not found, returns structured app config. |
| `backend/src/tools/handlers/list_journeys.js` | HTTP handler for journey-designer | VERIFIED (44 lines) | Exports listJourneys. Fetches from services.journey with domain filter, x-role:admin header, 10s timeout, error handling with status text. |
| `backend/src/tools/handlers/get_journey.js` | 3-call HTTP handler for journey graph | VERIFIED (91 lines) | Exports getJourney. 3 sequential fetches via shared fetchJourney helper. Finds ACTIVE version or falls back to first. Handles graph_json as string or object. |
| `backend/src/tools/handlers/execute_capability.js` | POST to capability-registry /execute | VERIFIED (67 lines) | Exports executeCapability. Parses input_json with error handling, POSTs to services.registry/execute with admin headers, 15s timeout, returns structured result. |
| `backend/src/tools/handlers/advance_stage.js` | POST to journey-designer + DB persist | VERIFIED (94 lines) | Exports advanceStage. Loads session, POSTs to /api/journey/resolve with stageHint, persists resolved stage_key + journey_id + journey_code to mcp_sessions via UPDATE. |
| `backend/src/tools/handlers/get_session_context.js` | Session state from mcp_sessions | VERIFIED (51 lines) | Exports getSessionContext. Queries mcp_sessions with sessionId + appId, returns full session state with defensive null fallbacks. |
| `backend/src/server.js` | Imports + callLLMWithTools + feature flag | VERIFIED | Lines 8-10: imports agenticLoop, toolSchemas, executeTool. Line 1758: callLLMWithTools function definition. Lines 3148-3203: USE_TOOL_LOOP feature-flagged tool-driven path. node --check passes. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| executor.js | get_app_context.js | `import { getAppContext }` | WIRED | Line 20: import statement. Line 46: mapped in handlers object. |
| executor.js | list_journeys.js | `import { listJourneys }` | WIRED | Line 21: import statement. Line 47: mapped in handlers object. |
| executor.js | get_journey.js | `import { getJourney }` | WIRED | Line 22: import statement. Line 48: mapped in handlers object. |
| executor.js | execute_capability.js | `import { executeCapability }` | WIRED | Line 23: import statement. Line 49: mapped in handlers object. |
| executor.js | advance_stage.js | `import { advanceStage }` | WIRED | Line 24: import statement. Line 50: mapped in handlers object. |
| executor.js | get_session_context.js | `import { getSessionContext }` | WIRED | Line 25: import statement. Line 51: mapped in handlers object. |
| list_journeys.js | journey-designer API | `fetch(${services.journey}/api/journeys?domain=...)` | WIRED | Line 24: URL construction. Line 26: fetch with admin headers + timeout. |
| get_journey.js | journey-designer API (3 calls) | `fetchJourney(${base}/api/journeys/${journey_id}[/versions[/${versionId}]])` | WIRED | Lines 55, 58, 69-70: three sequential fetch calls through shared helper. |
| execute_capability.js | capability-registry API | `fetch(${services.registry}/execute, { method: 'POST' })` | WIRED | Line 35: POST to services.registry/execute with x-role:admin, input_json parsed from string. |
| advance_stage.js | journey-designer resolve | `fetch(${services.journey}/api/journey/resolve, { method: 'POST' })` | WIRED | Line 47: POST with stageHint in body. |
| advance_stage.js | mcp_sessions DB persist | `pool.query('UPDATE mcp_sessions SET current_stage_key...')` | WIRED | Lines 79-87: UPDATE persists newStageKey, journey id, and journey code. |
| get_session_context.js | mcp_sessions DB query | `pool.query('SELECT * FROM mcp_sessions...')` | WIRED | Lines 27-29: SELECT with sessionId + appId. |
| server.js | executor.js | `executeTool(toolName, toolArgs, toolContext)` closure | WIRED | Line 3179: closure passes toolContext with appId, sessionId, pool, INTERNAL_SERVICE_MAP, domainCode, channel, productKey. |
| server.js | registry.js | `toolSchemas` passed to callLLMWithTools | WIRED | Line 3178: toolSchemas passed as tools argument to callLLMWithTools, which forwards to agenticLoop. |
| server.js | loop.js | callLLMWithTools delegates to agenticLoop | WIRED | Line 1788: `return agenticLoop({ ..., tools, executeToolCall })`. |
| INTERNAL_SERVICE_MAP | handler service URLs | services.journey, services.registry | WIRED | Lines 26-27: registry maps to capability-registry:4200, journey maps to journey-designer:4400. Handlers use services.journey and services.registry. |

### Requirements Coverage

| Requirement | Status | Evidence |
|-------------|--------|----------|
| TOOL-01: get_app_context tool | SATISFIED | Schema in registry, handler queries mcp_apps DB, wired through executor, invocable via feature-flagged V2 path. |
| TOOL-02: list_journeys tool | SATISFIED | Schema in registry, handler fetches from journey-designer with domain filter, wired through executor. |
| TOOL-03: get_journey tool | SATISFIED | Schema in registry, handler makes 3 sequential HTTP calls for full journey graph with stages/transitions, wired through executor. |
| TOOL-04: execute_capability tool | SATISFIED | Schema in registry, handler POSTs to capability-registry /execute with parsed input_json, wired through executor. |
| TOOL-05: advance_stage tool | SATISFIED | Schema in registry, handler POSTs to journey-designer resolve AND persists to DB, wired through executor. |
| TOOL-06: get_session_context tool | SATISFIED | Schema in registry, handler queries mcp_sessions for full session state, wired through executor. |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| (none) | - | - | - | No TODO, FIXME, placeholder, stub, or empty return patterns found in any tool file. |

Zero anti-patterns detected across all 9 tool-related files (760 total lines).

### Human Verification Required

### 1. End-to-end tool-driven message flow

**Test:** Set `USE_TOOL_LOOP=true` in env, send a message to `POST /api/v2/mcp-apps/:appId/sessions/:sessionId/message`. Observe the response.
**Expected:** Response includes `mode: 'tool-driven'` and a meaningful LLM-generated response (not an error). The LLM should have called tools during the agentic loop.
**Why human:** Requires running services (DB, journey-designer, capability-registry, OpenAI) to verify the full chain works at runtime.

### 2. Feature flag fallback

**Test:** Ensure `USE_TOOL_LOOP` is not set or set to any value other than `'true'`. Send the same message.
**Expected:** Response does NOT include `mode: 'tool-driven'`. The old prompt-driven handler runs unchanged.
**Why human:** Requires running the server to confirm runtime branching behavior.

### 3. Tool execution with real microservices

**Test:** With tool-driven mode on, ask the LLM a question that would trigger `get_app_context`, `list_journeys`, or `execute_capability`.
**Expected:** The LLM calls the appropriate tools, receives real data from the microservices, and synthesizes a response.
**Why human:** Requires all microservices running and responding correctly.

## Summary

Phase 2 goal is fully achieved at the structural/code level. All 6 core tools (plus echo) have:

1. **Schemas registered** in registry.js with OpenAI strict mode compliance (strict:true, additionalProperties:false).
2. **Substantive handler implementations** -- no stubs, no placeholders, no empty returns. Each handler contains real DB queries or HTTP calls with proper error handling, timeouts, and structured return values.
3. **Full wiring** from server.js imports through executor dispatch to individual handlers, with proper context injection (appId, sessionId, pool, services, domainCode, channel, productKey).
4. **Feature-flagged integration** via USE_TOOL_LOOP in the V2 message handler, preserving the existing prompt-driven path as fallback.
5. **Critical persistence** in advance_stage -- the DB UPDATE after journey resolve ensures get_session_context returns current stage data on subsequent calls.

The only verification remaining is runtime testing with actual microservices (human verification items above).

---

_Verified: 2026-02-27T20:54:00Z_
_Verifier: Claude (gsd-verifier)_
