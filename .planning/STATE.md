# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-20)

**Core value:** Push na main deploya automaticamente todos os serviços no servidor, sem intervenção manual.
**Current focus:** Phase 1 — SSH Foundation

## Current Position

Phase: 1 of 4 (SSH Foundation)
Plan: 0 of 2 in current phase
Status: Ready to plan
Last activity: 2026-02-20 — Roadmap created, phases derived from requirements

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:**
- Total plans completed: 0
- Average duration: —
- Total execution time: 0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

**Recent Trend:**
- Last 5 plans: —
- Trend: —

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap]: Build on server (no registry) — simpler pipeline, no GHCR auth overhead
- [Roadmap]: Nginx deferred to v2 — services accessible via direct port, Nginx routing not required for pipeline to function
- [Roadmap]: Deploy user (not root) — create dedicated `deploy` user in `docker` group per security best practice

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 2]: VPS RAM capacity unknown — must run `free -h` before finalizing `--parallel N` for `docker compose build`; conservative starting point is `--parallel 2`
- [Phase 4]: `NEXT_PUBLIC_*` variable inventory incomplete — each of the 4 Next.js frontends needs its API dependencies traced before Phase 4 begins

## Session Continuity

Last session: 2026-02-20
Stopped at: Roadmap created and written to disk; STATE.md initialized; REQUIREMENTS.md traceability updated
Resume file: None
