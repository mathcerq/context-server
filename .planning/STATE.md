# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-27)

**Core value:** LLM operates with full context awareness and action capability via tool-calling -- no hardcoded data in prompts
**Current focus:** Phase 4 complete -- All QUAL-01 through QUAL-04 implemented and tested.

## Current Position

Phase: 4 of 4 (Quality & Safety)
Plan: 2 of 2 in current phase
Status: Phase complete
Last activity: 2026-02-27 -- Completed 04-02-PLAN.md (QUAL-03 audit trail + QUAL-04 regression test suite)

Progress: [██████████] 100%

## Performance Metrics

**Velocity:**
- Total plans completed: 7
- Average duration: 2.6 min
- Total execution time: ~20 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-foundation | 2/2 | 4 min | 2 min |
| 02-core-tools | 2/2 | 8 min | 4 min |
| 03-handler-refactor | 2/2 | 5 min | 2.5 min |
| 04-quality-safety | 2/2 | 5 min | 2.5 min |

**Recent Trend:**
- Last 5 plans: 02-02 (5 min), 03-01 (3 min), 03-02 (2 min), 04-01 (2 min), 04-02 (3 min)
- Trend: Consistent 2-5 min/plan — project complete

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Init]: Tool-driven over prompt-driven -- scalability and LLM autonomy
- [Init]: Bridge existing microservices via tools -- no rewrite of journey-designer or capability-registry
- [Init]: Feature flag to guard handler migration -- safe rollback path
- [01-01]: Assistant message pushed to messages array BEFORE tool results -- required by OpenAI API
- [01-01]: response_format never sent alongside tools -- OpenAI rejects such requests
- [01-01]: Fingerprint uses raw toolCall.function.arguments (not re-serialized) -- preserves determinism
- [01-01]: executeToolCall injected as callback -- loop.js decoupled from tool registry
- [01-01]: callLLM() left completely untouched -- backward compatibility guaranteed
- [01-02]: executeTool does NOT normalize errors -- agenticLoop already wraps in try/catch, avoids double-wrapping
- [01-02]: handlers is a plain object (not Map) -- simpler syntax for Phase 1 scale
- [02-01]: executeTool context arg defaults to {} -- backward compatible with existing 2-arg call sites
- [02-01]: All handlers use (args, context) signature -- consistent pattern, context destructured at top of each handler
- [02-01]: get_journey uses versions.find(ACTIVE) || versions[0] -- handles draft-only journeys gracefully
- [02-01]: graph_json parsed with string/object guard -- journey-designer may return either depending on version
- [02-02]: USE_TOOL_LOOP strict string equality check -- explicit opt-in, not truthy
- [02-02]: Tool-driven path skips memory/contextPack loading -- LLM discovers state via get_session_context on demand
- [02-02]: advance_stage persists stage_key + journey_id + journey_code to DB -- prevents stale reads
- [02-02]: execute_capability uses 15s timeout -- capabilities may invoke external HTTP
- [02-02]: systemPrompt instructs LLM to use get_session_context -- bootstraps tool-driven discovery
- [03-01]: Echo tool safety filter in prompt-builder guards against stale deploys
- [03-01]: mcp_apps migration chained via .then() on CREATE TABLE -- ensures table exists first
- [03-02]: mode indicator moved to debug.mode -- preserves V2Response contract for EOIW frontend
- [03-02]: journey_state conditionally populated from session DB row (null when no active journey)
- [03-02]: ui: null in tool-driven path -- defers UI resolution to future phase
- [04-01]: AJV allErrors: true -- surfaces all validation failures in one error, not just the first
- [04-01]: No removeAdditional in AJV -- schemas already enforce additionalProperties: false, stripping extras would hide LLM bugs
- [04-01]: sanitizeToolResult in loop.js not executor.js -- runs after { success, data, error } normalization so full envelope is sanitized
- [04-01]: INJECTION_PATTERNS uses /gi flags -- case-insensitive to prevent trivial bypass via mixed case
- [04-02]: toolAuditLog declared before try block -- accessible in both try and catch for audit persistence
- [04-02]: Only toolName/args/success/error/duration_ms stored in audit -- no result.data to prevent JSONB bloat
- [04-02]: Audit persistence is fire-and-forget (.catch(() => {})) -- memory failure does not block API response
- [04-02]: audit.test.js uses local createAuditWrapper -- avoids Express/DB dependency, tests pattern in isolation
- [04-02]: node:test built-in used for all tests -- no external test framework dependency added

### Phase 1 Artifacts

- `backend/src/tools/loop.js` -- agenticLoop (iteration cap, loop detection, normalized results)
- `backend/src/tools/registry.js` -- toolSchemas array + getToolByName helper
- `backend/src/tools/executor.js` -- executeTool dispatch
- `backend/src/server.js` -- callLLMWithTools() + imports for all tool modules

### Phase 2 Artifacts (complete)

- `backend/src/tools/registry.js` -- 6 schemas: get_app_context, list_journeys, get_journey, execute_capability, advance_stage, get_session_context
- `backend/src/tools/executor.js` -- executeTool(toolName, args, context={}) with all 6 handler entries
- `backend/src/tools/handlers/get_app_context.js` -- queries mcp_apps WHERE id=$1, returns config fields
- `backend/src/tools/handlers/list_journeys.js` -- GET /api/journeys?domain=X from journey-designer
- `backend/src/tools/handlers/get_journey.js` -- 3-call HTTP sequence: metadata + versions + graph_json
- `backend/src/tools/handlers/execute_capability.js` -- POST to capability-registry /execute with admin headers
- `backend/src/tools/handlers/advance_stage.js` -- POST to journey-designer /api/journey/resolve + DB persist
- `backend/src/tools/handlers/get_session_context.js` -- SELECT from mcp_sessions, returns session state
- `backend/src/server.js` -- V2 handler with USE_TOOL_LOOP feature flag gating tool-driven path

### Phase 3 Artifacts (complete)

- `backend/src/tools/prompt-builder.js` -- buildToolDrivenSystemPrompt(mcpApp, toolSchemas) pure function
- `backend/src/server.js` -- Dynamic prompt wired, V2Response schema aligned, zero hardcoded content

### Phase 4 Artifacts (complete)

- `backend/src/tools/executor.js` -- AJV input validation with _getValidator() cache, validation block before dispatch (QUAL-01)
- `backend/src/tools/loop.js` -- INJECTION_PATTERNS denylist, exported sanitizeToolResult(), applied in agenticLoop messages.push (QUAL-02)
- `backend/package.json` -- ajv@8 dependency added; "test" script: node --test test/**/*.test.js
- `backend/src/server.js` -- USE_TOOL_LOOP block: audit-wrapping callback, toolAuditLog, logOperationalEvent, debug.tools_called (QUAL-03)
- `backend/test/executor.test.js` -- 8 QUAL-01 regression tests (node:test)
- `backend/test/sanitize.test.js` -- 8 QUAL-02 regression tests (node:test)
- `backend/test/audit.test.js` -- 5 QUAL-03 audit wrapper tests (node:test)
- `backend/test/fixtures/journey-greeting.fixture.js` -- QUAL-04 greeting path fixture, validateAgainstFixture()

### Handler Pattern (established in 02-01, completed in 02-02)

```js
// All handlers follow this signature:
export async function handlerName(args, context) {
  const { pool, appId, domainCode, services, sessionId } = context;
  // ... no try/catch, let errors propagate
}
```

### V2 Tool-Driven Path (established in 02-02, refined in 03-02)

```js
// Feature flag gates the tool-driven path in V2 message handler:
if (process.env.USE_TOOL_LOOP === 'true') {
  const systemPrompt = buildToolDrivenSystemPrompt(mcpApp, toolSchemas);
  const toolContext = { appId, sessionId, pool, services, domainCode, channel, productKey };
  const llmResponse = await callLLMWithTools(resourceKey, messages, toolSchemas,
    (toolName, toolArgs) => executeTool(toolName, toolArgs, toolContext));
  // ... persist history, return V2Response { session_id, chat_message, ui, journey_state, debug }
}
// Existing prompt-driven handler runs when flag is off
```

### Prompt Builder Pattern (established in 03-01)

```js
// Pure function -- no imports, no DB calls, no side effects
import { buildToolDrivenSystemPrompt } from './tools/prompt-builder.js';

// Operator override takes absolute precedence:
const systemPrompt = buildToolDrivenSystemPrompt(mcpApp, toolSchemas);
// If mcpApp.system_prompt is set -> returned verbatim
// Otherwise -> generated from mcpApp.name, domain, description + tool list
```

### Pending Todos

None.

### Blockers/Concerns

- [Pre-Phase 1]: server.js is ~5463 lines -- future phase should consider extracting V2 handler to separate module
- [02-02]: Integration testing requires running microservices (capability-registry, journey-designer) to be reachable

## Session Continuity

Last session: 2026-02-27T22:01:00Z
Stopped at: Completed 04-02-PLAN.md -- QUAL-03 audit trail + QUAL-04 regression suite complete. ALL PHASES COMPLETE.
Resume file: None
