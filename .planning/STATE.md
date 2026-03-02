# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-01)

**Core value:** Sistema seguro — endpoints autenticados, serviços isolados, inputs validados, dados protegidos.
**Current focus:** Milestone v1.1 Security Hardening — Phase 5 complete, ready for Phase 6 (Auth+Authz).

## Current Position

Phase: 5 of 8 (Network Isolation) — COMPLETE
Plan: 01 of 01 in current phase — COMPLETE
Status: Phase complete — verified live on VPS
Last activity: 2026-03-02 — Completed 05-01-PLAN.md, checkpoint approved, VPS verified

Progress: [██░░░░░░░░] 20%

## Performance Metrics

**Velocity (from v1.0):**
- Total plans completed: 8
- Average duration: 2.6 min
- Total execution time: ~20 min

*Will be updated during v1.1 execution*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [v1.0 decisions preserved — see MILESTONES.md for full v1.0 context]
- [v1.1-init]: Full security hardening (all 7 categories) in this milestone — not incremental
- [v1.1-init]: Skip research — security audit already provides complete findings
- [v1.1-roadmap]: 4 phases (5-8): Network Isolation → Auth+Authz → SSRF+HTTP → Tool+Data
- [v1.1-roadmap]: Phase 6 groups all auth and authz together — role enforcement depends on JWT being established first
- [05-01]: Removed ports: from 8 internal services (4100-4500, 4700-4800, 5000); only 3100, 3200, 4600 exposed to host
- [05-01]: Docker DNS env vars (http://service:port) unaffected by host port removal — no env changes needed

### Key Artifacts from v1.0

- `backend/src/tools/loop.js` — agenticLoop + sanitizeToolResult
- `backend/src/tools/registry.js` — 6 tool schemas
- `backend/src/tools/executor.js` — AJV validation + dispatch
- `backend/src/tools/prompt-builder.js` — dynamic system prompt
- `backend/src/tools/handlers/*.js` — 6 tool handler implementations
- `backend/src/server.js` — V2 handler with USE_TOOL_LOOP flag (~6800 lines)
- `backend/test/*.test.js` — regression tests (node:test)

### Pending Todos

None.

### Blockers/Concerns

- [Pre-Phase 6]: server.js is ~6800 lines — global auth middleware must be added carefully to avoid breaking existing routes
- [VPS-cleanup]: PM2 eoiw process still running on VPS (port 3200) — conflicts with Docker container on redeploy; should be permanently removed

## Session Continuity

Last session: 2026-03-02
Stopped at: Completed 05-01-PLAN.md — Phase 5 done, ready for Phase 6
Resume file: None
