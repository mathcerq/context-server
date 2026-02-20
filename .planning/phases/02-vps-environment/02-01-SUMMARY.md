---
phase: 02-vps-environment
plan: 01
subsystem: infra
tags: [docker-compose, docker, postgres, env-vars, restart-policy, production]

# Dependency graph
requires:
  - phase: 01-ssh-foundation
    provides: VPS SSH access and deploy user for running docker compose on the server
provides:
  - Production-ready docker-compose.yml with restart policies on all 12 services
  - Variable substitution for all DB credentials via ${DB_PASSWORD}, ${DB_USER:-buddy}, ${DB_NAME:-buddy}
  - Variable substitution for all NEXT_PUBLIC_* frontend environment vars with localhost defaults
  - No hardcoded secrets in any committed file
affects:
  - 02-02 (VPS deployment plan needs this file to deploy with correct .env)
  - 04-production-hardening (NEXT_PUBLIC_* vars already wired for Phase 4 domain changes)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Docker Compose variable substitution with ${VAR} for required vars (no default = fail visibly)"
    - "${VAR:-default} pattern for optional vars with sensible local defaults"
    - "restart: unless-stopped on all services for VPS reboot survivability"

key-files:
  created: []
  modified:
    - docker-compose.yml

key-decisions:
  - "DB_PASSWORD has NO default value — intentional, docker compose config warns visibly without .env"
  - "DB_NAME and DB_USER have :-buddy defaults — safe for local dev, overridable in production"
  - "NEXT_PUBLIC_* vars use localhost defaults — Phase 4 will override with VPS domain values via .env"
  - "Plan stated 11 services but docker-compose.yml has 12 — plan counting error, all 12 services received restart: unless-stopped"

patterns-established:
  - "Required secrets: ${VAR} — no default, fails explicitly if unset"
  - "Optional config: ${VAR:-default} — safe default for local dev"

# Metrics
duration: 2min
completed: 2026-02-20
---

# Phase 2 Plan 1: Docker Compose Hardening Summary

**docker-compose.yml hardened with restart: unless-stopped on all 12 services and ${VAR} substitution eliminating all hardcoded DB credentials and NEXT_PUBLIC_* values**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-20T23:39:46Z
- **Completed:** 2026-02-20T23:41:23Z
- **Tasks:** 1
- **Files modified:** 1

## Accomplishments
- Added `restart: unless-stopped` to all 12 services — containers survive VPS reboots without manual intervention
- Replaced 6 hardcoded `DB_PASSWORD: buddy` values with `${DB_PASSWORD}` (no default — fails visibly without .env)
- Replaced `DB_NAME`/`DB_USER` with `${DB_NAME:-buddy}` / `${DB_USER:-buddy}` across all DB-using services
- Replaced 7 hardcoded `NEXT_PUBLIC_*` values with `${VAR:-localhost-default}` substitution for Phase 4 readiness
- `docker compose config` with no .env produces visible warnings (not silent blank), with .env resolves cleanly

## Task Commits

Each task was committed atomically:

1. **Task 1: Add restart policies and variable substitution to docker-compose.yml** - `4fab786` (feat)

**Plan metadata:** (docs commit follows)

## Files Created/Modified
- `docker-compose.yml` - All 12 services hardened: restart policies, credential substitution, NEXT_PUBLIC_* substitution

## Decisions Made
- **DB_PASSWORD intentionally has no default:** This ensures `docker compose config` without a `.env` file emits visible warnings rather than silently using a blank password, which would cause silent auth failures.
- **DB_NAME and DB_USER get `:-buddy` defaults:** Safe for local development without a `.env` file; production overrides via `.env` on VPS.
- **NEXT_PUBLIC_* use `:-localhost` defaults:** Correct for local dev; Phase 4 will set real VPS domain values in the production `.env`.
- **Plan listed 11 services but file has 12:** The plan's count was incorrect. All 12 services (resource-registry, governance-insight, journey-designer-web, buddy-agent-web, orchestrator-web, journey-designer, orchestrator, capability-registry, ops-mock, db, backend, bff) received restart policies.

## Deviations from Plan

None in terms of implementation. One plan inconsistency noted:

The plan's must_haves stated "All 11 services" and verification check 1 expected count 11, but `docker-compose.yml` has always had 12 services. The plan's task description also listed 12 services by name. All 12 services received `restart: unless-stopped`. Verification result was 12 (correct), not 11 (plan's expected value from a counting error).

Similarly, verification check 4 expected 6 lines matching `DB_PASSWORD.*\${`, but the `db` service uses `POSTGRES_PASSWORD: ${DB_PASSWORD}` — that line's key is `POSTGRES_PASSWORD`, so it produces 5 matches for `DB_PASSWORD.*\${` plus 1 for `POSTGRES_PASSWORD.*\${`. All 6 DB-using services have their password substituted correctly.

## Issues Encountered
None.

## User Setup Required
Production `.env` file must be created on the VPS with at minimum:
```
DB_PASSWORD=<strong-random-password>
DB_NAME=buddy
DB_USER=buddy
```
This is handled in Plan 02-02 (VPS deployment).

## Next Phase Readiness
- `docker-compose.yml` is production-ready; no hardcoded secrets remain
- Plan 02-02 (VPS deployment) can proceed — it depends on this file being committed to main
- Phase 4 can override NEXT_PUBLIC_* vars via `.env` without any code changes needed

---
*Phase: 02-vps-environment*
*Completed: 2026-02-20*
