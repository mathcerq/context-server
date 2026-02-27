# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-27)

**Core value:** LLM operates with full context awareness and action capability via tool-calling — no hardcoded data in prompts
**Current focus:** Phase 2 — Core Tools

## Current Position

Phase: 2 of 4 (Core Tools)
Plan: 1 of 2 in current phase
Status: In progress
Last activity: 2026-02-27 — Completed 02-01-PLAN.md (tool schemas + discovery handlers)

Progress: [███░░░░░░░] 37%

## Performance Metrics

**Velocity:**
- Total plans completed: 3
- Average duration: 2.3 min
- Total execution time: ~7 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-foundation | 2/2 | 4 min | 2 min |
| 02-core-tools | 1/2 | 3 min | 3 min |

**Recent Trend:**
- Last 3 plans: 01-01 (2 min), 01-02 (2 min), 02-01 (3 min)
- Trend: Consistent 2-3 min/plan

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Init]: Tool-driven over prompt-driven — scalability and LLM autonomy
- [Init]: Bridge existing microservices via tools — no rewrite of journey-designer or capability-registry
- [Init]: Feature flag to guard handler migration — safe rollback path
- [01-01]: Assistant message pushed to messages array BEFORE tool results — required by OpenAI API
- [01-01]: response_format never sent alongside tools — OpenAI rejects such requests
- [01-01]: Fingerprint uses raw toolCall.function.arguments (not re-serialized) — preserves determinism
- [01-01]: executeToolCall injected as callback — loop.js decoupled from tool registry
- [01-01]: callLLM() left completely untouched — backward compatibility guaranteed
- [01-02]: executeTool does NOT normalize errors — agenticLoop already wraps in try/catch, avoids double-wrapping
- [01-02]: handlers is a plain object (not Map) — simpler syntax for Phase 1 scale
- [02-01]: executeTool context arg defaults to {} — backward compatible with existing 2-arg call sites
- [02-01]: All handlers use (args, context) signature — consistent pattern, context destructured at top of each handler
- [02-01]: get_journey uses versions.find(ACTIVE) || versions[0] — handles draft-only journeys gracefully
- [02-01]: graph_json parsed with string/object guard — journey-designer may return either depending on version

### Phase 1 Artifacts

- `backend/src/tools/loop.js` — agenticLoop (iteration cap, loop detection, normalized results)
- `backend/src/tools/registry.js` — toolSchemas array + getToolByName helper
- `backend/src/tools/executor.js` — executeTool dispatch + echo test handler
- `backend/src/server.js` — callLLMWithTools() + imports for all tool modules

### Phase 2 Artifacts (02-01 complete)

- `backend/src/tools/registry.js` — 7 schemas: echo + get_app_context, list_journeys, get_journey, execute_capability, advance_stage, get_session_context
- `backend/src/tools/executor.js` — executeTool(toolName, args, context={}) with handler imports
- `backend/src/tools/handlers/get_app_context.js` — queries mcp_apps WHERE id=$1, returns config fields
- `backend/src/tools/handlers/list_journeys.js` — GET /api/journeys?domain=X from journey-designer
- `backend/src/tools/handlers/get_journey.js` — 3-call HTTP sequence: metadata + versions + graph_json

### Handler Pattern (established in 02-01)

```js
// All handlers follow this signature:
export async function handlerName(args, context) {
  const { pool, appId, domainCode, services, sessionId } = context;
  // ... no try/catch, let errors propagate
}
```

### Pending Todos

None.

### Blockers/Concerns

- [Pre-Phase 1]: server.js is ~5463 lines — locate V2 handler entry point before refactor work begins in Phase 3
- [02-01]: execute_capability and advance_stage schemas registered but handlers NOT YET implemented — to be done in 02-02

## Session Continuity

Last session: 2026-02-27
Stopped at: Completed 02-01-PLAN.md
Resume file: None
