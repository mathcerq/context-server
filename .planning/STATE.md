# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-20)

**Core value:** Push na main deploya automaticamente todos os serviços no servidor, sem intervenção manual.
**Current focus:** Phase 2 — VPS Environment

## Current Position

Phase: 2 of 4 (VPS Environment)
Plan: 0 of 2 in current phase
Status: Planning needed
Last activity: 2026-02-20 — Completed Phase 1 (SSH Foundation)

Progress: [██░░░░░░░░] 25% (1/4 phases complete)

## Performance Metrics

**Velocity:**
- Total plans completed: 2
- Average duration: ~23 min
- Total execution time: ~46 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-ssh-foundation | 2/2 complete | ~46 min | ~23 min |
| 02-vps-environment | 0/2 | — | — |
| 03-ci-cd-pipeline | 0/2 | — | — |
| 04-production-hardening | 0/1 | — | — |

**Recent Trend:**
- Last 5 plans: [01-01: ~1 min, 01-02: ~45 min (human-interactive)]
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

### Pending Todos

- Phase 2 plans need to be created (plan-phase 2)
- Production .env file needs to be created on VPS with real credentials
- docker-compose.yml needs restart: unless-stopped on all services
- Database initialization via init.sql needs verification

### Blockers/Concerns

- [Phase 2]: VPS RAM capacity unknown — must run `free -h` before finalizing `--parallel N` for `docker compose build`; conservative starting point is `--parallel 2`
- [Phase 4]: `NEXT_PUBLIC_*` variable inventory incomplete — each of the 4 Next.js frontends needs its API dependencies traced before Phase 4 begins
- [Hostinger]: Provider-level firewall requires explicit port rules in hPanel — all service ports (3000-5432) need to be opened before services are accessible externally

## Session Continuity

Last session: 2026-02-20T23:15:00Z
Stopped at: Completed Phase 1 — SSH Foundation verified, all 3 success criteria met
Resume file: None
