---
phase: 04-quality-safety
plan: 01
subsystem: api
tags: [ajv, validation, json-schema, injection, sanitization, security, tool-pipeline]

# Dependency graph
requires:
  - phase: 03-handler-refactor
    provides: executor.js dispatch pipeline and loop.js agentic loop that this builds on
provides:
  - AJV-based JSON Schema validation in executeTool before handler dispatch
  - sanitizeToolResult function exported from loop.js, applied to all tool results before LLM sees them
  - Structured validation error messages mentioning 'argument validation failed' and the field name
affects: [04-02-quality-safety, any future tool handler additions]

# Tech tracking
tech-stack:
  added: [ajv@8]
  patterns:
    - "QUAL-01: Validate args at executor boundary before dispatch — prevents cryptic handler errors from bad LLM calls"
    - "QUAL-02: Sanitize tool results after normalization but before messages.push — defense-in-depth against prompt injection from external microservices"
    - "Validator cache at module scope — compile once per tool name, reuse on subsequent calls"

key-files:
  created: []
  modified:
    - backend/package.json
    - backend/src/tools/executor.js
    - backend/src/tools/loop.js

key-decisions:
  - "AJV allErrors: true — report all validation failures in one error, not just the first"
  - "No removeAdditional in AJV options — schemas already enforce additionalProperties: false"
  - "Validation error propagates without catch in executor — agenticLoop normalizes it to { success: false, error } (decision [01-02])"
  - "sanitizeToolResult applied AFTER try/catch normalization in loop — ensures clean { success, data, error } envelope is sanitized, not raw handler output"
  - "INJECTION_PATTERNS uses /gi flags — case-insensitive matching catches variations"

patterns-established:
  - "QUAL-01 pattern: _getValidator(toolName, schema) helper compiles and caches AJV validators per tool"
  - "QUAL-02 pattern: sanitizeToolResult(JSON.stringify(toolResult)) wraps all content values before messages.push in agenticLoop"

# Metrics
duration: 2min
completed: 2026-02-27
---

# Phase 4 Plan 1: Input Validation and Prompt Injection Sanitization Summary

**AJV JSON Schema validation at executor dispatch boundary (QUAL-01) and prompt injection denylist sanitization of tool results before LLM ingestion (QUAL-02)**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-27T21:53:18Z
- **Completed:** 2026-02-27T21:55:07Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- executeTool now validates all tool arguments against their JSON Schema before dispatching to any handler — missing required fields and wrong types produce structured errors with field names
- AJV validators are compiled once per tool name and cached at module scope for zero-overhead on repeated calls
- sanitizeToolResult is exported from loop.js and applied to every tool result before it enters the LLM messages array, neutralizing 10 known injection patterns (<SYSTEM>, [INST], <<SYS>>, IGNORE PREVIOUS INSTRUCTIONS, etc.)

## Task Commits

Each task was committed atomically:

1. **Task 1: Install AJV and add input validation to executor.js (QUAL-01)** - `f0bc5e2` (feat)
2. **Task 2: Add prompt injection sanitization to loop.js (QUAL-02)** - `0a5f838` (feat)

**Plan metadata:** `[pending]` (docs: complete plan)

## Files Created/Modified
- `backend/package.json` - Added ajv dependency
- `backend/package-lock.json` - Lock file updated with ajv@8 and its 20 transitive dependencies
- `backend/src/tools/executor.js` - Added Ajv import, module-level instance + validator cache, _getValidator() helper, validation block between handler lookup and dispatch
- `backend/src/tools/loop.js` - Added INJECTION_PATTERNS constant, exported sanitizeToolResult(), applied sanitization in agenticLoop messages.push

## Decisions Made
- AJV `allErrors: true` — surfaces all validation failures in one error message, not just the first mismatch; improves LLM error recovery context
- No `removeAdditional` AJV option — tool schemas already use `additionalProperties: false` (strict mode), so stripping extras would silently hide LLM over-specification bugs
- Validation error does NOT have a try/catch in executor.js — propagates to agenticLoop's catch block which normalizes to `{ success: false, data: null, error: msg }` (aligned with decision [01-02])
- `sanitizeToolResult` placed in loop.js not executor.js — sanitization must run after `{ success, data, error }` normalization so the full envelope is sanitized, including the error field of a failed tool call
- `INJECTION_PATTERNS` uses `/gi` regex flags — case-insensitive matching prevents trivial bypass via mixed case

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- QUAL-01 and QUAL-02 defensive layers are in place; tool pipeline is now production-safe for argument validation and injection resistance
- Phase 04-02 can build on this foundation for additional quality/safety concerns
- No blockers; executor.js and loop.js both load cleanly and pass all verification tests

---
*Phase: 04-quality-safety*
*Completed: 2026-02-27*
