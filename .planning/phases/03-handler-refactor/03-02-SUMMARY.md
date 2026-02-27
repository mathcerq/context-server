---
phase: 03-handler-refactor
plan: 02
subsystem: api
tags: [prompt-builder, v2-response, feature-flag, handler-refactor, frontend-compat]

# Dependency graph
requires:
  - phase: 03-handler-refactor plan 01
    provides: buildToolDrivenSystemPrompt import, echo removal, mcp_apps migration
provides:
  - Dynamic system prompt wired into V2 tool-driven path
  - V2Response-compatible response schema in tool-driven path
  - Complete Phase 3 handler refactor (all REFAC criteria met)
affects: [Phase 4 (UI component resolution), EOIW frontend integration]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "V2Response schema: session_id, chat_message, ui, journey_state, debug"
    - "debug.mode field for path identification without breaking V2Response contract"
    - "Feature flag gates prompt strategy and response shape simultaneously"

key-files:
  created: []
  modified:
    - backend/src/server.js

key-decisions:
  - "mode indicator moved from top-level to debug.mode — preserves V2Response contract"
  - "journey_state conditionally populated from session DB row (null when no active journey)"
  - "ui: null — tool-driven path defers UI resolution to future phase"

patterns-established:
  - "Tool-driven response mirrors old handler shape for zero-friction frontend migration"
  - "debug object carries tool-driven-specific metadata without polluting V2Response"

# Metrics
duration: 2min
completed: 2026-02-27
---

# Phase 3 Plan 02: Wire Dynamic Prompt and V2Response Schema Summary

**buildToolDrivenSystemPrompt wired into tool-driven path with V2Response-compatible response schema -- completing Phase 3 handler refactor**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-27T21:23:38Z
- **Completed:** 2026-02-27T21:25:11Z
- **Tasks:** 2 (1 code change + 1 verification-only)
- **Files modified:** 1

## Accomplishments
- Replaced hardcoded system prompt fallback with `buildToolDrivenSystemPrompt(mcpApp, toolSchemas)` -- LLM system prompt is now fully dynamic, generated from app metadata and tool schemas
- Aligned tool-driven response JSON to match V2Response type: `session_id`, `chat_message`, `ui`, `journey_state`, `debug`
- Moved `mode: 'tool-driven'` inside `debug` object (was top-level, breaking V2Response contract)
- Added conditional `journey_state` population from session DB row (populated when `advance_stage` tool has been used during the turn)
- Verified all 5 Phase 3 REFAC success criteria pass end-to-end
- Tool-driven block contains zero hardcoded entity strings, domain text, or Portuguese content

## Task Commits

Each task was committed atomically:

1. **Task 1: Replace system prompt with buildToolDrivenSystemPrompt and align response schema** - `94d387f` (feat)
2. **Task 2: Verify all Phase 3 success criteria end-to-end** - verification-only, no commit

## Files Modified
- `backend/src/server.js` - Tool-driven block updated: dynamic prompt via buildToolDrivenSystemPrompt, V2Response-compatible response schema, updated comment block

## Decisions Made
- `mode: 'tool-driven'` moved from top-level response field to `debug.mode` -- EOIW frontend reads `V2Response` shape (`session_id`, `chat_message`, `ui`, `journey_state`, `debug`), top-level `mode` field would break contract
- `journey_state` conditionally populated: `null` when no active journey, `{ journey_code, stage_code }` when `session.current_journey_id` exists (set by `advance_stage` handler)
- `ui: null` -- tool-driven path does not resolve UI components yet; frontend fallback (`response.ui || prev.uiBlock`) handles this safely

## Phase 3 REFAC Verification Results

| Check | Criterion | Result |
|-------|-----------|--------|
| REFAC-01 | callLLMWithTools is primary LLM call | PASS |
| REFAC-02 | System prompt is dynamic (no hardcoded fallback) | PASS |
| REFAC-03 | No hardcoded greeting in tool-driven path | PASS |
| REFAC-04 | Feature flag rollback path intact | PASS |
| REFAC-05 | Zero domain entity references | PASS |

## Deviations from Plan

None -- plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None -- no external service configuration required.

## Next Phase Readiness
- Phase 3 complete: tool-driven path has dynamic prompts, V2Response-compatible responses, and zero hardcoded content
- Feature flag (`USE_TOOL_LOOP=true`) cleanly enables the new path; `false` or unset reverts to old handler
- Ready for Phase 4: UI component resolution, tool result enrichment, integration testing

---
*Phase: 03-handler-refactor*
*Completed: 2026-02-27*
