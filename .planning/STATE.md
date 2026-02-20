# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-20)

**Core value:** Push na main deploya automaticamente todos os serviços no servidor, sem intervenção manual.
**Current focus:** Phase 2 — VPS Environment

## Current Position

Phase: 2 of 4 (VPS Environment)
Plan: 1 of 2 in current phase
Status: In progress
Last activity: 2026-02-20 — Completed 02-01-PLAN.md (Docker Compose Hardening)

Progress: [███░░░░░░░] 33% (2/3 phases started, 02-01 complete)

## Performance Metrics

**Velocity:**
- Total plans completed: 3
- Average duration: ~16 min
- Total execution time: ~48 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-ssh-foundation | 2/2 complete | ~46 min | ~23 min |
| 02-vps-environment | 1/2 | ~2 min | ~2 min |
| 03-ci-cd-pipeline | 0/2 | — | — |
| 04-production-hardening | 0/1 | — | — |

**Recent Trend:**
- Last 5 plans: [01-01: ~1 min, 01-02: ~45 min (human-interactive), 02-01: ~2 min]
- Trend: Tracking

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap]: Build on server (no registry) — simpler pipeline, no GHCR auth overhead
- [Roadmap]: Nginx deferred to v2 — services accessible via direct port
- [Roadmap]: Deploy user (not root) — dedicated `deploy` user in `docker` group
- [01-01]: appleboy/ssh-action@v1 for GitHub Actions SSH — major version pin
- [01-01]: ED25519 key with -a 100 KDF rounds and empty passphrase
- [01-02]: Fingerprint verification removed for v1 (SEC-01 deferred to v2)
- [01-02]: Hostinger hPanel firewall must explicitly allow port 22 from 0.0.0.0/0
- [01-02]: RSA is the negotiated host key type for appleboy/ssh-action
- [02-01]: DB_PASSWORD has no default — intentional, produces visible warnings not silent blank
- [02-01]: DB_NAME/DB_USER use :-buddy defaults for safe local dev without .env
- [02-01]: NEXT_PUBLIC_* vars wired with :-localhost defaults; Phase 4 overrides via .env
- [02-01]: docker-compose.yml has 12 services (plan said 11 — counting error in plan)

### Pending Todos

- Production .env file needs to be created on VPS with real credentials (Plan 02-02)
- VPS first-deploy: docker compose build + up (Plan 02-02)
- Database initialization via init.sql needs verification

### Blockers/Concerns

- [Phase 2]: VPS RAM capacity unknown — must run `free -h` before finalizing `--parallel N` for `docker compose build`; conservative starting point is `--parallel 2`
- [Phase 4]: `NEXT_PUBLIC_*` variable inventory is now complete — all 7 vars are wired in docker-compose.yml with localhost defaults; Phase 4 sets real domain values via .env
- [Hostinger]: Provider-level firewall requires explicit port rules in hPanel — all service ports (3000-5432) need to be opened before services are accessible externally

## Session Continuity

Last session: 2026-02-20T23:41:23Z
Stopped at: Completed 02-01-PLAN.md — docker-compose.yml hardened, commit 4fab786
Resume file: None
