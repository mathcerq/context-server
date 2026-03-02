---
phase: 08-tool-hardening-data-protection
plan: 01
subsystem: api
tags: [ajv, json-schema, pattern-validation, fuzzy-match, prompt-injection, safety-guardrails]

# Dependency graph
requires:
  - phase: 07-ssrf-http-hardening
    provides: hardened HTTP layer (SSRF, CORS, rate limiting) that these tool-level fixes complement
provides:
  - AJV pattern constraints rejecting malformed UUIDs and non-kebab capability keys before handler dispatch
  - Fuzzy match restricted to ACTIVE-only, domain-scoped, score >= 3 threshold
  - SAFETY_GUARDRAILS constant appended to all system prompts (custom and generated)
affects:
  - 08-02 (DATA hardening — server.js refresh token hash, error sanitization, PII redaction)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "AJV pattern keyword on tool schema properties — compile-once, validate-before-dispatch"
    - "Conditional SQL domain filter — omit clause when domainCode is null to avoid NULL comparison pitfall"
    - "Immutable prompt policy block with UUID tag — prevents operator override via custom system_prompt"

key-files:
  created: []
  modified:
    - backend/src/tools/registry.js
    - backend/src/tools/handlers/execute_capability.js
    - backend/src/tools/prompt-builder.js

key-decisions:
  - "UUID pattern uses [0-9a-fA-F] (case-insensitive) to accommodate clients that may send uppercase hex"
  - "Domain filter is conditional (AND domain = $1 only when domainCode non-null) to handle apps with null domain without breaking fuzzy match entirely"
  - "Score threshold 3 = at least one key-term match (2pts) + one display-name match (1pt), preventing single-term accidental redirects"
  - "SAFETY_GUARDRAILS uses ID:b7f3a1c2 UUID tag to make social-engineering of the separator block impractical"

patterns-established:
  - "Tool schema pattern constraints: add pattern to any string property with known format; AJV compiles at startup via _getValidator()"
  - "Fuzzy match guard: always check both score threshold AND exact match before accepting a fuzzy result"
  - "Prompt guardrails: SAFETY_GUARDRAILS appended to both branches of buildToolDrivenSystemPrompt"

# Metrics
duration: 2min
completed: 2026-03-02
---

# Phase 8 Plan 01: Tool Hardening Summary

**AJV UUID/kebab-case pattern constraints on tool schemas, fuzzy match restricted to ACTIVE+domain+score>=3, and immutable SAFETY_GUARDRAILS appended to all system prompts**

## Performance

- **Duration:** ~2 min
- **Started:** 2026-03-02T13:40:02Z
- **Completed:** 2026-03-02T13:41:58Z
- **Tasks:** 3 completed
- **Files modified:** 3

## Accomplishments

- AJV pattern constraints added to `get_journey.journey_id` (UUID format) and `execute_capability.capability_key` (kebab-case), rejecting malformed inputs before any handler runs
- Fuzzy capability match now requires score >= 3, excludes DRAFT capabilities, and scopes results to the app's domain when `domainCode` is non-null
- `SAFETY_GUARDRAILS` constant with immutable policy block (ID:b7f3a1c2) appended to both custom operator prompts and dynamically generated prompts

## Task Commits

Each task was committed atomically:

1. **Task 1: Add AJV pattern constraints to tool schemas (TOOL-02)** - `382dc2d` (feat)
2. **Task 2: Harden fuzzy match in execute_capability (TOOL-01)** - `be6a203` (feat)
3. **Task 3: Append safety guardrails to custom system_prompt (TOOL-03)** - `f013eab` (feat)

**Plan metadata:** _(docs commit — see below)_

## Files Created/Modified

- `backend/src/tools/registry.js` - Added `pattern` on `journey_id` (UUID regex) and `capability_key` (kebab-case regex)
- `backend/src/tools/handlers/execute_capability.js` - Destructured `domainCode` from context; SQL to `status = 'ACTIVE'`; conditional domain filter; `bestScore >= 3` threshold; below-threshold log branch
- `backend/src/tools/prompt-builder.js` - Added `SAFETY_GUARDRAILS` constant; both return paths now append guardrails; updated JSDoc

## Decisions Made

- **UUID pattern is case-insensitive** (`[0-9a-fA-F]`): UUID RFC 4122 allows both cases; Postgres generates lowercase but some clients may send uppercase — the broader pattern avoids false rejections.
- **Domain filter conditional on non-null**: Adding `AND domain = $1` with `params = [null]` would produce a SQL NULL comparison matching no rows, breaking fuzzy match entirely for apps with no domain. Conditional clause is the safe default.
- **Score threshold = 3**: Requires at least one key-term match (2 pts) plus one display-name match (1 pt), or two key-term matches. A score of 1 or 2 (single display_name term) is too easily triggered by coincidental word overlap.
- **Guardrail uses ID tag**: `[SYSTEM POLICY — ID:b7f3a1c2 — IMMUTABLE]` makes social-engineering the separator impractical — a malicious operator would need to know the ID in advance to fake the block as already-stated.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- `node --test test/` (directory form) failed with "Cannot find module" on Node 24.6.0; the correct invocation is `node --test test/executor.test.js test/sanitize.test.js test/audit.test.js` (explicit files). All 21 tests passed. No regressions introduced.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Tool-level hardening (TOOL-01, TOOL-02, TOOL-03) is complete
- Phase 08-02 targets data protection: refresh token SHA-256 hashing (DATA-01), generic production error messages (DATA-02), PII redaction in tool logs (DATA-04)
- DATA-03 (cookie `secure`/`httpOnly` flags) is a Next.js layer concern — must be located in `EngMultiAgentMCP/app/api/` not backend

---
*Phase: 08-tool-hardening-data-protection*
*Completed: 2026-03-02*
