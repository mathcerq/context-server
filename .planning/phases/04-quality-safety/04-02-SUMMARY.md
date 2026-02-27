---
phase: 04-quality-safety
plan: 02
subsystem: testing
tags: [node-test, ajv, sanitization, audit-trail, tool-calling, observability, regression-tests]

# Dependency graph
requires:
  - phase: 04-01
    provides: AJV validation (QUAL-01) and injection sanitization (QUAL-02) implemented
  - phase: 02-02
    provides: callLLMWithTools + USE_TOOL_LOOP feature flag in server.js
  - phase: 01-02
    provides: executeTool dispatch function in executor.js

provides:
  - QUAL-03: audit-wrapping callback around executeTool recording toolName/args/success/duration_ms per call
  - QUAL-03: fire-and-forget persistence of toolAuditLog to memory_operational_events via logOperationalEvent
  - QUAL-03: debug.tools_called populated from audit log (replaces hardcoded [])
  - QUAL-04: executor.test.js — 8 AJV validation regression tests (node:test)
  - QUAL-04: sanitize.test.js — 8 injection denylist regression tests (node:test)
  - QUAL-04: audit.test.js — 5 audit wrapper pattern tests (node:test)
  - QUAL-04: fixtures/journey-greeting.fixture.js — greeting path fixture with validateAgainstFixture
  - backend/package.json "test" script: node --test test/**/*.test.js

affects:
  - future phases adding new tools (should add executor.test.js coverage)
  - future phases modifying loop.js denylist (sanitize.test.js is regression guard)
  - integration testing (greetingJourneyFixture usable against real audit logs)

# Tech tracking
tech-stack:
  added: [node:test (built-in), node:assert/strict (built-in)]
  patterns:
    - "Audit wrapper pattern: async callback wraps executeTool, pushes to local array, re-throws errors"
    - "Fire-and-forget persistence: .catch(() => {}) on logOperationalEvent to not block response"
    - "createAuditWrapper: isolated testable function mirroring server.js pattern"
    - "Fixture-driven integration spec: validateAgainstFixture(log, fixture) returns failure strings"

key-files:
  created:
    - backend/test/executor.test.js
    - backend/test/sanitize.test.js
    - backend/test/audit.test.js
    - backend/test/fixtures/journey-greeting.fixture.js
  modified:
    - backend/src/server.js
    - backend/package.json

key-decisions:
  - "toolAuditLog declared outside try block — accessible in both try and catch for audit persistence"
  - "Only toolName/args/success/error/duration_ms stored in audit entry — no result.data (prevents JSONB bloat)"
  - "Audit persistence is fire-and-forget (.catch(() => {})) — memory failure does not block API response"
  - "audit.test.js uses local createAuditWrapper — avoids Express/DB dependency, tests pattern in isolation"
  - "npm test script uses test/**/*.test.js glob — automatically picks up future test files"
  - "node:test built-in used — no external test framework dependency added"

patterns-established:
  - "Audit wrapper: wrap any async callback to record timing + success/error without changing return contract"
  - "Fixture validation: validateAgainstFixture(log, fixture) returns [] on success, string[] of failures"

# Metrics
duration: 3min
completed: 2026-02-27
---

# Phase 4 Plan 02: Quality & Safety — Audit Trail and Test Suite Summary

**Tool call audit trail persisted to session memory per turn, with 21-test regression suite covering AJV validation, injection denylist, and audit wrapper using node:test built-in**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-27T21:58:09Z
- **Completed:** 2026-02-27T22:01:00Z
- **Tasks:** 2 completed
- **Files modified:** 6

## Accomplishments

- QUAL-03: Every tool call in the USE_TOOL_LOOP path is now recorded with toolName, args, success/error, and duration_ms; audit log persisted to memory_operational_events (fire-and-forget) in both success and error paths; debug.tools_called populated from audit log instead of hardcoded []
- QUAL-04: 21 regression tests across 3 test files (8 executor, 8 sanitize, 5 audit) all passing via `npm test` using node:test with zero external dependencies
- Phase 4 complete: QUAL-01 through QUAL-04 all implemented and guarded by tests

## Task Commits

Each task was committed atomically:

1. **Task 1: Add audit-wrapping callback and debug population to server.js (QUAL-03)** - `a63475d` (feat)
2. **Task 2: Create regression test suite (QUAL-04)** - `87c729d` (feat)

**Plan metadata:** (docs commit below)

## Files Created/Modified

- `backend/src/server.js` — USE_TOOL_LOOP block: requestStart/toolAuditLog declared, async audit wrapper around executeTool, logOperationalEvent in try+catch, debug.tools_called from audit map
- `backend/package.json` — added "test": "node --test test/**/*.test.js" script
- `backend/test/executor.test.js` — 8 QUAL-01 regression tests: missing required args, wrong types, unknown tools, additionalProperties rejection, and validation-pass-through for no-arg tools
- `backend/test/sanitize.test.js` — 8 QUAL-02 regression tests: each injection pattern, clean passthrough, multiple patterns, empty string
- `backend/test/audit.test.js` — 5 QUAL-03 tests: success recording, error recording, sequence, no-data-bloat, tools_called derivation
- `backend/test/fixtures/journey-greeting.fixture.js` — greetingJourneyFixture + validateAgainstFixture exports for integration spec use

## Decisions Made

- `toolAuditLog` is declared before the `try` block so it is accessible in the `catch` block for audit persistence on error paths.
- Only `toolName`, `args`, `success`, `error`, and `duration_ms` are stored in audit entries — result data is intentionally excluded to prevent JSONB bloat in memory_operational_events.
- Audit persistence uses `.catch(() => {})` to make it fire-and-forget — memory failures do not block or affect the API response.
- `audit.test.js` uses a local `createAuditWrapper` function that mirrors the pattern in server.js, avoiding any Express or DB dependency in the test.
- `node:test` built-in was used for all tests — no external test framework added to package.json.

## Deviations from Plan

None — plan executed exactly as written. The package.json test script path was corrected from `backend/test/**` to `test/**` (since npm runs from the package directory, not the repo root), but this is a clarification of intent, not a deviation.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- Phase 4 (Quality & Safety) is fully complete: QUAL-01 through QUAL-04 implemented and tested
- All 4 safety layers are in production-ready state: input validation (AJV), output sanitization (denylist), audit trail (memory persistence), regression suite (node:test)
- The 21-test suite can be extended by adding new `.test.js` files to `backend/test/` — the npm test glob picks them up automatically
- Integration testing against running microservices remains as a noted concern from [02-02] — audit log and fixture infrastructure now support that work

---
*Phase: 04-quality-safety*
*Completed: 2026-02-27*
