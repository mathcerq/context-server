# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-01)

**Core value:** Sistema seguro — endpoints autenticados, serviços isolados, inputs validados, dados protegidos.
**Current focus:** Milestone v1.1 Security Hardening — Phase 6 Plan 01 complete, Auth foundation in place.

## Current Position

Phase: 6 of 8 (Auth+Authz) — In progress
Plan: 01 of N in current phase — COMPLETE
Status: In progress
Last activity: 2026-03-02 — Completed 06-01-PLAN.md (requireJwt, JWT_SECRET fail-fast, EOIW ownership)

Progress: [███░░░░░░░] 30%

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
- [06-01]: JWT_SECRET has no fallback — process.exit(1) forces explicit configuration in every environment
- [06-01]: SKIP_JWT_PREFIXES includes /api/v2/mcp-apps/ — V2 handlers do own hybrid auth (API key OR Bearer JWT)
- [06-01]: External proxy prefixes (/api/crm/, etc.) bypass JWT — called by capability-registry without user context
- [06-01]: EOIW ownership uses req.user.sub vs session.agent_id; ADMIN/SUPERVISOR/ops_lead bypass the check
- [06-01]: toolContext gains userRole/userId from req.user for downstream role enforcement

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

- [VPS-deploy]: Backend will refuse to start unless JWT_SECRET is set in /opt/context-server/.env on VPS
- [VPS-cleanup]: PM2 eoiw process still running on VPS (port 3200) — conflicts with Docker container on redeploy; should be permanently removed

## Session Continuity

Last session: 2026-03-02
Stopped at: Completed 06-01-PLAN.md — Auth foundation done, requireJwt enforced
Resume file: None
