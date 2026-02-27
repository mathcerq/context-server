---
phase: 02-core-tools
plan: 01
subsystem: api
tags: [tools, registry, executor, journey-designer, postgres, fetch]

# Dependency graph
requires:
  - phase: 01-foundation
    provides: registry.js (echo schema), executor.js (echo handler), loop.js (agenticLoop)
provides:
  - 7-schema tool registry (echo + 6 core tools)
  - Context-aware executeTool(toolName, args, context) dispatcher
  - get_app_context handler — DB query for MCP app config
  - list_journeys handler — HTTP call to journey-designer GET /api/journeys
  - get_journey handler — 3-call HTTP sequence for full journey graph
affects:
  - 02-02-execute-capability (needs executor context and handler pattern)
  - 03-session-management (uses get_session_context schema)
  - 04-integration (relies on all 6 core schemas being registered)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Handler modules imported into executor.js and registered in handlers map
    - All handlers receive (args, context) — context carries pool, appId, domainCode, services
    - Errors propagate from handlers without catching — agenticLoop normalizes
    - AbortSignal.timeout(10000) on all outbound HTTP calls
    - graph_json handled as either string or object (JSON.parse guard)

key-files:
  created:
    - backend/src/tools/handlers/get_app_context.js
    - backend/src/tools/handlers/list_journeys.js
    - backend/src/tools/handlers/get_journey.js
  modified:
    - backend/src/tools/registry.js
    - backend/src/tools/executor.js

key-decisions:
  - "executeTool context arg defaults to {} — backward compatible with existing call sites"
  - "echo handler updated to (args, _context) — consistent handler signature across all tools"
  - "get_journey uses versions.find(ACTIVE) || versions[0] fallback — handles draft-only journeys"
  - "list_journeys passes x-role: admin, x-actor-id: mcp-tool headers — matches journey-designer auth expectations"

patterns-established:
  - "Handler pattern: export async function handlerName(args, context) — named export, no default"
  - "Error pattern: throw new Error(message) — no catch, propagate to agenticLoop"
  - "HTTP pattern: fetch with admin headers + AbortSignal.timeout(10000)"
  - "Context destructuring: const { pool, appId } = context at top of handler"

# Metrics
duration: 3min
completed: 2026-02-27
---

# Phase 2 Plan 01: Core Tool Schemas and Discovery Handlers Summary

**7-schema tool registry with context-injected executor and 3 read-only discovery handlers (get_app_context via DB, list_journeys + get_journey via journey-designer HTTP)**

## Performance

- **Duration:** ~3 min
- **Started:** 2026-02-27T20:32:45Z
- **Completed:** 2026-02-27T20:36:02Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Added 6 core tool schemas to registry (all with strict: true, additionalProperties: false)
- Upgraded executeTool to accept and forward context to every handler
- Created 3 handler files in backend/src/tools/handlers/ covering app config and journey discovery

## Task Commits

Each task was committed atomically:

1. **Task 1: Add 6 tool schemas to registry + context arg to executor** - `336befa` (feat)
2. **Task 2: Create 3 read-only handler files** - `f11fc83` (feat)

## Files Created/Modified
- `backend/src/tools/registry.js` - Extended from 1 to 7 tool schemas; echo + 6 core tools
- `backend/src/tools/executor.js` - executeTool now accepts context arg; imports 3 handler modules
- `backend/src/tools/handlers/get_app_context.js` - Queries mcp_apps table; returns app config fields
- `backend/src/tools/handlers/list_journeys.js` - Fetches journey-designer GET /api/journeys?domain=X
- `backend/src/tools/handlers/get_journey.js` - 3-call HTTP sequence: metadata, versions, graph_json

## Decisions Made
- `executeTool` context arg defaults to `{}` — backward compatible with existing call sites that pass 2 args.
- Echo handler signature updated to `(args, _context)` — establishes consistent 2-arg pattern for all handlers.
- `get_journey` uses `versions.find(v => v.status === 'ACTIVE') || versions[0]` — gracefully handles journeys that only have draft versions.
- HTTP helpers in `list_journeys` and `get_journey` send `x-role: admin, x-actor-id: mcp-tool` headers to match journey-designer's auth expectations.
- `graph_json` parsed with string/object guard — journey-designer may return it either way depending on version.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required. Runtime context (pool, appId, domainCode, services) is injected by the session setup layer in Phase 3.

## Next Phase Readiness

- All 6 core tool schemas registered and passing OpenAI strict mode requirements.
- Discovery handlers (get_app_context, list_journeys, get_journey) ready for integration testing once journey-designer is reachable.
- execute_capability and advance_stage schemas are registered; handlers to be implemented in 02-02.
- get_session_context schema registered; handler deferred to Phase 3 (session management).
- Handler pattern established: all future handlers follow (args, context) signature with propagating errors.

---
*Phase: 02-core-tools*
*Completed: 2026-02-27*
