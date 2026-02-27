---
phase: 01-foundation
plan: 02
subsystem: api
tags: [openai, tool-calling, tool-registry, tool-executor, esm]

# Dependency graph
requires:
  - phase: 01-01
    provides: agenticLoop in backend/src/tools/loop.js — injected executeToolCall callback that executor now implements
provides:
  - toolSchemas array in backend/src/tools/registry.js — OpenAI-format tool schemas with strict: true
  - getToolByName() helper in backend/src/tools/registry.js — look up schema by name for validation
  - executeTool(toolName, args) in backend/src/tools/executor.js — validates name, dispatches to handler, propagates errors
  - echo test tool — end-to-end pipeline verification tool (returns { echoed, timestamp })
affects:
  - Phase 2 (add six real tool handlers: get_app_context, list_journeys, get_journey, list_capabilities, execute_capability, advance_stage, get_session_context)
  - Phase 3 (multi-agent orchestration will add tools to registry)
  - backend/src/server.js (callLLMWithTools wiring: pass toolSchemas and executeTool as executeToolCall)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Registry pattern: toolSchemas array is single source of truth for tool definitions sent to OpenAI"
    - "Strict schema compliance: strict: true, additionalProperties: false, all properties in required"
    - "Dispatch pattern: handlers plain object maps toolName to async handler function"
    - "Error propagation: executeTool throws, agenticLoop catches and normalizes to { success, data, error }"
    - "Distinct error modes: Unknown tool vs registered but no handler — clear separation for debugging"

key-files:
  created:
    - backend/src/tools/registry.js
    - backend/src/tools/executor.js
  modified: []

key-decisions:
  - "executeTool does NOT normalize errors — agenticLoop already wraps in try/catch, avoiding double-wrapping"
  - "handlers is a plain object (not Map) — simpler syntax, sufficient for Phase 1 scale"
  - "getToolByName exported from registry — executor imports it to validate before handler lookup"
  - "echo handler is the single Phase 1 tool — verifies full pipeline without requiring real data sources"

patterns-established:
  - "Pattern 1: Add new tools by appending to toolSchemas array in registry.js (schema) and handlers object in executor.js (implementation)"
  - "Pattern 2: All executeTool errors propagate up — never silently swallow or double-normalize"
  - "Pattern 3: Registry is the single source of truth — executor validates against it before dispatch"

# Metrics
duration: 2min
completed: 2026-02-27
---

# Phase 1 Plan 02: Tool Registry and Executor Summary

**OpenAI strict-mode tool registry (registry.js) and dispatcher (executor.js) with echo test tool completing the Phase 1 agentic tool-calling infrastructure**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-27T19:10:41Z
- **Completed:** 2026-02-27T19:11:41Z
- **Tasks:** 2
- **Files modified:** 2 (both created new)

## Accomplishments

- Created `backend/src/tools/registry.js` exporting `toolSchemas` (OpenAI-format schemas with strict: true) and `getToolByName()` helper
- Created `backend/src/tools/executor.js` exporting `executeTool(toolName, args)` with registry validation, handler dispatch, and clean error propagation
- Echo test tool verifies the full pipeline: `executeTool('echo', { message: 'hello' })` returns `{ echoed: 'hello', timestamp: '...' }`
- Unknown tool names and missing handlers produce distinct, descriptive error messages

## Task Commits

Each task was committed atomically:

1. **Task 1: Create backend/src/tools/registry.js with tool schemas** - `d67470f` (feat)
2. **Task 2: Create backend/src/tools/executor.js with tool dispatch and normalized response** - `71f7d67` (feat)

**Plan metadata:** _(docs commit follows)_

## Files Created/Modified

- `backend/src/tools/registry.js` - Tool schema definitions: `toolSchemas` array with OpenAI-format echo schema (strict: true, additionalProperties: false) and `getToolByName()` validator helper
- `backend/src/tools/executor.js` - Tool dispatcher: validates tool name against registry, dispatches to handler map, logs dispatch, propagates errors to agenticLoop for normalization

## Decisions Made

- `executeTool` intentionally does NOT wrap handler errors — `agenticLoop` in `loop.js` already catches and normalizes to `{ success, data, error }`. Double-wrapping would cause `{ success: true, data: { success: false, error: '...' } }` which the LLM would misread.
- `handlers` is a plain object rather than a Map — cleaner syntax for a small fixed set of tools; Phase 2 can switch to Map or imported handler modules if needed.
- `getToolByName()` exported separately from the registry rather than inlined in executor — keeps executor's dependency explicit and testable.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required. The registry and executor are pure JS modules with no external dependencies.

## Next Phase Readiness

- `executeTool` is ready to be passed as the `executeToolCall` callback to `callLLMWithTools()` in `server.js`
- Full tool-calling infrastructure is complete: `loop.js` (agentic loop) + `registry.js` (schemas) + `executor.js` (dispatch)
- Phase 2 adds real tool handlers by: (1) appending schemas to `toolSchemas` in registry.js, (2) adding handler functions to `handlers` in executor.js
- No blockers

---
*Phase: 01-foundation*
*Completed: 2026-02-27*
