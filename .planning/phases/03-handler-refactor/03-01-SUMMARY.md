---
phase: 03-handler-refactor
plan: 01
subsystem: api
tags: [prompt-builder, system-prompt, migration, postgres, tool-registry]

# Dependency graph
requires:
  - phase: 02-core-tools
    provides: toolSchemas array, executor dispatch, handler modules
provides:
  - buildToolDrivenSystemPrompt(mcpApp, toolSchemas) function
  - echo tool removal from registry and executor
  - mcp_apps column migration block (6 columns)
  - buildToolDrivenSystemPrompt import in server.js
affects: [03-handler-refactor plan 02, V2 handler wiring]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Dynamic system prompt generation from app metadata + tool schemas"
    - "Operator system_prompt override — verbatim passthrough, no append"
    - "Idempotent DB migration via DO $$ BEGIN / ADD COLUMN IF NOT EXISTS"

key-files:
  created:
    - backend/src/tools/prompt-builder.js
  modified:
    - backend/src/tools/registry.js
    - backend/src/tools/executor.js
    - backend/src/server.js

key-decisions:
  - "Echo tool safety filter kept in prompt-builder to guard against old deploys"
  - "Migration block chained via .then() on existing mcp_apps CREATE TABLE query"

patterns-established:
  - "Pure prompt builder: no imports, no DB calls, no side effects"
  - "Operator system_prompt always takes precedence — no generated content appended"

# Metrics
duration: 3min
completed: 2026-02-27
---

# Phase 3 Plan 01: Prompt Builder and Echo Removal Summary

**Dynamic system prompt generator from app metadata + tool schemas, echo tool cleanup, and mcp_apps 6-column migration block**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-27T21:18:10Z
- **Completed:** 2026-02-27T21:21:40Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- Created `buildToolDrivenSystemPrompt` — generates LLM system prompts dynamically from app name/domain/description and available tool list, with zero hardcoded entity strings
- Operator-configured `system_prompt` returned verbatim when present (no generated content appended)
- Removed echo test tool from both registry (6 schemas remain) and executor (6 handlers remain)
- Added idempotent mcp_apps migration block with 6 missing columns needed by INSERT/UPDATE statements

## Task Commits

Each task was committed atomically:

1. **Task 1: Create prompt-builder.js and remove echo tool** - `da432c6` (feat)
2. **Task 2: Add mcp_apps column migration block to server.js** - `7586c78` (feat)

## Files Created/Modified
- `backend/src/tools/prompt-builder.js` - New file: buildToolDrivenSystemPrompt(mcpApp, toolSchemas) pure function
- `backend/src/tools/registry.js` - Echo schema removed, JSDoc updated to Phase 3
- `backend/src/tools/executor.js` - Echo handler removed, JSDoc updated
- `backend/src/server.js` - buildToolDrivenSystemPrompt import added, mcp_apps ALTER TABLE migration block chained

## Decisions Made
- Echo tool safety filter kept in prompt-builder (`toolSchemas.filter(t => t.function.name !== 'echo')`) to guard against stale deployments where registry may still contain echo
- Migration block chained via `.then()` on existing mcp_apps CREATE TABLE query rather than standalone pool.query — ensures table exists before ALTER TABLE runs

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- `buildToolDrivenSystemPrompt` is imported and ready for Plan 02 to wire into V2 handler
- All 6 tool handlers available without echo noise
- mcp_apps migration ensures all columns exist that Plan 02's handler code references

---
*Phase: 03-handler-refactor*
*Completed: 2026-02-27*
