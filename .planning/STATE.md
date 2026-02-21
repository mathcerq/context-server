# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-20)

**Core value:** Push na main deploya automaticamente todos os serviços no servidor, sem intervenção manual.
**Current focus:** Phase 4 — Production Hardening

## Current Position

Phase: 4 of 4 (Production Hardening)
Plan: 0 of 1 in current phase
Status: Not started
Last activity: 2026-02-20 — Completed Phase 3 (CI/CD Pipeline)

Progress: [████████░░] 85% (6/7 plans complete — counting individual plans across all phases)

## Performance Metrics

**Velocity:**
- Total plans completed: 6
- Average duration: ~13 min
- Total execution time: ~80 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-ssh-foundation | 2/2 complete | ~46 min | ~23 min |
| 02-vps-environment | 2/2 complete | ~14 min | ~7 min |
| 03-ci-cd-pipeline | 2/2 complete | ~16 min | ~8 min |
| 04-production-hardening | 0/1 | — | — |

**Recent Trend:**
- Last 5 plans: [01-02: ~45 min (human-interactive), 02-01: ~2 min, 02-02: ~12 min (human-interactive), 03-01: ~1 min, 03-02: ~15 min (human-interactive)]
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
- [02-02]: Port 5432 removed from db service — host PostgreSQL occupies it, internal-only access sufficient
- [02-02]: journey-designer-web remapped to host:3400 — host process occupies port 3000
- [02-02]: backend remapped to host:4600 — host process occupies port 4000
- [02-02]: deploy user has no sudo — VPS admin requires root login
- [02-02]: VPS has 31GB RAM — docker compose build can use high parallelism
- [03-01]: deploy.sh uses separate build + up -d commands (not up -d --build) for clear log separation
- [03-01]: command_timeout: 30m (not default 10m) — 12-service Next.js builds can exceed 10 min on cold cache
- [03-01]: Workflow calls bash /opt/context-server/scripts/deploy.sh instead of inlining script for independent testability
- [03-01]: docker image prune -f (not docker system prune) — preserves build cache for faster subsequent deploys
- [03-02]: Bootstrap fix — git pull added to deploy.yml SSH script before calling deploy.sh (chicken-and-egg on first deploy)
- [03-02]: PAT was already embedded in VPS remote URL from Phase 2 clone — no additional config needed
- [03-02]: Idempotence tested via empty commit push (no workflow_dispatch trigger)

### Pending Todos

- Open service ports in Hostinger hPanel firewall for external access (3100, 3200, 3300, 3400, 4100-4500, 4600, 5000)
- User should regenerate GitHub PAT that was exposed in chat

### Blockers/Concerns

- [Phase 4]: `NEXT_PUBLIC_*` variable inventory is complete — Phase 4 must account for remapped ports (NEXT_PUBLIC_CONTEXT uses 4600, not 4000)
- [Phase 4]: NEXT_PUBLIC_JOURNEY_API in .env still uses default port 4400 (unchanged)
- [Hostinger]: Provider-level firewall requires explicit port rules in hPanel — service ports need to be opened before services are accessible externally

## Session Continuity

Last session: 2026-02-20
Stopped at: Completed Phase 3 — CI/CD Pipeline verified end-to-end, all 12 services deploying automatically on push to main
Resume file: None
