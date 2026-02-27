---
phase: 02-core-tools
plan: 02
subsystem: api
tags: [tools, executor, capability-registry, journey-designer, postgres, fetch, feature-flag]

# Dependency graph
requires:
  - phase: 02-01
    provides: tool registry (7 schemas), executor with context injection, 3 discovery handlers
  - phase: 01-foundation
    provides: agenticLoop, callLLMWithTools, toolSchemas/executeTool imports in server.js
provides:
  - execute_capability handler — POST to capability-registry /execute with admin headers
  - advance_stage handler — POST to journey-designer /api/journey/resolve + DB persist
  - get_session_context handler — mcp_sessions query for live session state
  - Complete executor with all 7 tool entries (echo + 6 core)
  - Feature-flagged tool-driven path in V2 message handler (USE_TOOL_LOOP)
affects:
  - 03-session-management (tool-driven path already wires session context)
  - 04-integration (all tools now dispatchable end-to-end)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Feature flag pattern: process.env.USE_TOOL_LOOP === 'true' gates tool-driven path
    - toolContext closure captures appId, sessionId, pool, services, domainCode, channel, productKey
    - advance_stage persists resolved stage to DB after journey resolve (critical for consistency)
    - input_json parsed with try/catch — error message sent to LLM for retry

key-files:
  created:
    - backend/src/tools/handlers/execute_capability.js
    - backend/src/tools/handlers/advance_stage.js
    - backend/src/tools/handlers/get_session_context.js
  modified:
    - backend/src/tools/executor.js
    - backend/src/server.js

key-decisions:
  - "USE_TOOL_LOOP feature flag as string equality check — explicit opt-in, not truthy check"
  - "Tool-driven path skips memory/contextPack loading — LLM uses get_session_context on demand"
  - "advance_stage persists stage_key, journey_id, journey_code to DB after resolve — prevents stale reads"
  - "execute_capability uses 15s timeout (vs 10s for others) — capabilities may invoke external HTTP"
  - "systemPrompt instructs LLM to use get_session_context — bootstraps tool-driven discovery loop"

patterns-established:
  - "Feature flag pattern: early return in handler with separate try/catch block"
  - "toolContext closure: all context captured once, passed via executeTool callback"
  - "DB persist after external service call: advance_stage writes back resolved state"

# Metrics
duration: 5min
completed: 2026-02-27
---

# Phase 2 Plan 02: Stateful Action Handlers and Tool-Driven V2 Wiring Summary

**3 stateful action tool handlers (execute_capability, advance_stage, get_session_context) with feature-flagged callLLMWithTools integration in V2 message handler via USE_TOOL_LOOP**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-02-27T20:41:59Z
- **Completed:** 2026-02-27T20:47:40Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Created execute_capability handler that POST to capability-registry /execute with admin headers, JSON parsing, and 15s timeout
- Created advance_stage handler that resolves journey stages via journey-designer and persists result to mcp_sessions (critical DB write)
- Created get_session_context handler that queries live session state including journey, stage, context memory, and customer CPF
- Wired all 7 tool entries into executor.js (echo + 6 core handlers)
- Added feature-flagged tool-driven path in V2 message handler with toolContext closure and callLLMWithTools invocation

## Task Commits

Each task was committed atomically:

1. **Task 1: Create 3 stateful handler files + wire into executor** - `c578a3b` (feat)
2. **Task 2: Wire callLLMWithTools into V2 handler behind USE_TOOL_LOOP flag** - `7d9dafa` (feat)

## Files Created/Modified
- `backend/src/tools/handlers/execute_capability.js` - POST to capability-registry /execute; parses input_json, returns execution result
- `backend/src/tools/handlers/advance_stage.js` - POST to journey-designer /api/journey/resolve + UPDATE mcp_sessions with resolved stage
- `backend/src/tools/handlers/get_session_context.js` - SELECT from mcp_sessions; returns session state with defensive null fallbacks
- `backend/src/tools/executor.js` - Added 3 imports and 3 handler entries; now dispatches all 7 tools
- `backend/src/server.js` - Feature-flagged tool-driven path in V2 handler: toolContext closure, callLLMWithTools, history persist

## Decisions Made
- `USE_TOOL_LOOP` checked via strict string equality (`=== 'true'`) rather than truthy check — explicit opt-in prevents accidental activation.
- Tool-driven path intentionally skips the memory/contextPack loading block — in tool-driven architecture, the LLM queries state on demand via get_session_context rather than receiving pre-loaded context.
- advance_stage persists `current_stage_key`, `current_journey_id`, and `journey_code` to mcp_sessions after journey resolve — this prevents stale data when get_session_context is called subsequently.
- execute_capability uses 15s timeout (vs 10s for other handlers) because capabilities may invoke external HTTP calls that take longer.
- The system prompt in the tool-driven path explicitly instructs the LLM to use get_session_context — bootstraps the on-demand discovery pattern.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - the tool-driven path is gated behind `USE_TOOL_LOOP=true` environment variable. Set it in your `.env` or deployment config to enable the new path. When unset, the existing prompt-driven handler runs unchanged.

## Next Phase Readiness

- All 7 tools (echo + 6 core) are fully implemented and dispatchable end-to-end.
- Feature flag allows gradual rollout: set `USE_TOOL_LOOP=true` to test tool-driven path, unset to fall back to prompt-driven.
- Phase 2 (Core Tools) is now complete — all schemas registered, all handlers implemented, V2 handler wired.
- Ready for Phase 3 (Session Management) which can build on the tool-driven path.
- Integration testing requires running services (capability-registry, journey-designer) to be reachable.

---
*Phase: 02-core-tools*
*Completed: 2026-02-27*
