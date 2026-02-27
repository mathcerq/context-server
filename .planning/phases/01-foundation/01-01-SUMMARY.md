---
phase: 01-foundation
plan: 01
subsystem: api
tags: [openai, tool-calling, agentic-loop, fetch, esm]

# Dependency graph
requires: []
provides:
  - agenticLoop function in backend/src/tools/loop.js — reusable engine for OpenAI tool-calling loops
  - callLLMWithTools function in backend/src/server.js — entry point resolving LLM resource + running agentic loop
affects:
  - 01-02 (tool registration and dispatch)
  - Phase 2 (any feature that calls LLM with tools)
  - Phase 3 (multi-agent orchestration using tool-call infrastructure)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Agentic loop: send tools array to OpenAI, process tool_calls, feed results back as role:tool, repeat until finish_reason=stop"
    - "Loop detection via Set with toolName::rawArguments fingerprint (no JSON round-trip)"
    - "Tool result normalization: always { success, data, error }"
    - "Inject executeToolCall as callback to keep loop.js decoupled from tool registry"
    - "Resource Registry resolution: fetch resource -> find active version -> fetch version details"

key-files:
  created:
    - backend/src/tools/loop.js
    - backend/src/tools/ (directory)
  modified:
    - backend/src/server.js

key-decisions:
  - "Assistant message (with tool_calls) pushed to messages array BEFORE tool results — required by OpenAI API"
  - "response_format never sent alongside tools — OpenAI rejects such requests"
  - "Fingerprint uses raw toolCall.function.arguments string (not re-serialized) to preserve determinism"
  - "maxIterations defaults to 10 in agenticLoop; callLLMWithTools does not override — keeps call site simple"
  - "executeToolCall injected as callback — loop.js has no knowledge of tool registry, fully decoupled"
  - "callLLM() left completely untouched — backward compatibility guaranteed"

patterns-established:
  - "Pattern 1: All tool results normalized to { success, data, error } inside the loop"
  - "Pattern 2: Resource Registry resolution duplicated (not refactored) per plan — callLLM backward compat"
  - "Pattern 3: ESM import of tools from ./tools/ subdirectory within backend/src/"

# Metrics
duration: 2min
completed: 2026-02-27
---

# Phase 1 Plan 01: Agentic Loop Infrastructure Summary

**OpenAI agentic loop engine (loop.js) with iteration cap, loop detection, and callLLMWithTools entry point wired into Resource Registry resolution**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-27T19:05:56Z
- **Completed:** 2026-02-27T19:08:00Z
- **Tasks:** 2
- **Files modified:** 2 (1 created new, 1 modified existing)

## Accomplishments

- Created `backend/src/tools/loop.js` as ES module exporting `agenticLoop` — the core engine for all tool-calling in the Buddy Platform
- Added `callLLMWithTools()` to `backend/src/server.js` with Resource Registry resource resolution delegating to `agenticLoop`
- Established agentic loop patterns: hard iteration cap (10), loop detection via fingerprint Set, tool result normalization, correct message ordering

## Task Commits

Each task was committed atomically:

1. **Task 1: Create backend/src/tools/loop.js with agenticLoop()** - `8318636` (feat)
2. **Task 2: Add callLLMWithTools() to backend/src/server.js** - `f18d657` (feat)

**Plan metadata:** _(docs commit follows)_

## Files Created/Modified

- `backend/src/tools/loop.js` - Agentic loop engine: sends tools to OpenAI, processes tool_calls, feeds results back, iterates until stop or max iterations
- `backend/src/server.js` - Added `import { agenticLoop }` at line 8 and `callLLMWithTools()` function after existing `callLLM()` at line 1756

## Decisions Made

- Used raw `toolCall.function.arguments` string for fingerprint instead of `JSON.stringify(JSON.parse(...))` — avoids key-order non-determinism which would break loop detection
- Chose callback injection pattern for `executeToolCall` — keeps `loop.js` fully decoupled from any tool registry implementation
- Did not add `response_format` comment suppression to grep check — the two matches are in explanatory comments, not actual API call bodies; the behavior is correct
- Resource Registry resolution block duplicated in `callLLMWithTools` instead of extracted to shared helper — preserves `callLLM()` unchanged and avoids refactor risk on a large file

## Deviations from Plan

None - plan executed exactly as written.

The verification check `grep -c "response_format" backend/src/tools/loop.js` returned 2 (not 0) because two explanatory comments mention `response_format` to document why it is absent from the API call. The actual JSON body sent to OpenAI does not include `response_format`. This is correct behavior and the spirit of the verification is satisfied.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required. The agentic loop is wired to use `resourceRegistryUrl` (already configured in server.js) and accepts credentials via `authRef` from the resource version.

## Next Phase Readiness

- `agenticLoop` is ready to be used by any tool-calling code in the platform
- `callLLMWithTools` is exported as a function inside server.js and can be called from any route handler
- Phase 01-02 can now implement tool registration and the `executeToolCall` dispatcher that gets injected into `callLLMWithTools`
- No blockers

---
*Phase: 01-foundation*
*Completed: 2026-02-27*
