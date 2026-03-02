---
phase: 05-network-isolation
plan: 01
subsystem: infra
tags: [docker, docker-compose, network-isolation, security, ports]

# Dependency graph
requires: []
provides:
  - docker-compose.yml with 8 internal services stripped of host port bindings
  - Only eng-multi-agent-mcp:3100, eoiw:3200, backend:4600 exposed to host
affects:
  - 06-auth-authz
  - 07-ssrf-http
  - 08-tool-data

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Network isolation: internal services reachable only via Docker DNS, not host"
    - "Public gateway pattern: 3 front-facing services proxy to internal mesh"

key-files:
  created: []
  modified:
    - docker-compose.yml

key-decisions:
  - "Removed ports: blocks from 8 internal services — resource-registry, ui-component-registry, journey-designer, orchestrator, capability-registry, ops-mock, bff, whisper"
  - "Retained host bindings for exactly 3 public-facing services: eng-multi-agent-mcp (3100), eoiw (3200), backend (4600)"
  - "All internal Docker DNS environment variables left unchanged — port removal does not affect container-to-container routing"

patterns-established:
  - "Network isolation: remove ports: from all internal services; only gateway services expose host bindings"

# Metrics
duration: 5min
completed: 2026-03-02
---

# Phase 5 Plan 01: Network Isolation Summary

**Removed host port bindings from 8 internal Docker services so only 3 public gateways (eng-multi-agent-mcp:3100, eoiw:3200, backend:4600) are reachable from host/internet**

## Performance

- **Duration:** ~5 min (including VPS verification)
- **Started:** 2026-03-02T01:23:25Z
- **Completed:** 2026-03-02T01:28:47Z
- **Tasks:** 1/1 code tasks complete + checkpoint approved
- **Files modified:** 1

## Accomplishments

- Stripped `ports:` blocks from all 8 internal services in docker-compose.yml
- Confirmed YAML validity with `docker compose config --quiet`
- Confirmed exactly 3 `ports:` blocks remain (3100, 4600, 3200)
- All internal Docker DNS env vars (e.g., `http://capability-registry:4200`) left intact
- VPS verified: `docker compose ps` shows no 0.0.0.0: bindings for internal services
- VPS verified: `curl localhost:4100-4500,4700-4800,5000` all return REFUSED
- VPS verified: backend:4600 returns `{"status":"ok"}`, eng-multi-agent-mcp:3100 and eoiw:3200 redirect (HTTP 307) as expected
- VPS verified: inter-service Docker DNS intact — backend reaches capability-registry:4200 and journey-designer:4400 successfully
- VPS verified: Governance Console loads at :3100 (redirects to login page)

## Task Commits

Each task was committed atomically:

1. **Task 1: Remove host port mappings from internal services** - `bd3e6cb` (feat)

**Plan metadata:** `6f58b6c` (docs: checkpoint), pending final docs commit

## Files Created/Modified

- `docker-compose.yml` - Removed `ports:` blocks from resource-registry (4500), ui-component-registry (4800), journey-designer (4400), orchestrator (4300), capability-registry (4200), ops-mock (4100), bff (5000), whisper (4700)

## Decisions Made

- No env var changes were needed — Docker DNS routing uses internal container names and ports, which are unaffected by host port mapping removal.
- `db` service has no `ports:` block — left untouched as planned.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

VPS deployment required stopping a conflicting PM2 `eoiw` process (legacy process on port 3200) before the Docker container could bind the port. Used `--force-recreate` on the eoiw container to make the new port binding take effect. This was a one-time VPS cleanup, not a code issue.

## User Setup Required

None - no external service configuration required. VPS deployment verification is handled by the human-verify checkpoint.

## Next Phase Readiness

- Phase 5 complete — network isolation live on VPS
- Phase 6 (Auth+Authz) can begin immediately
- Concern carried forward: server.js is ~6800 lines — global auth middleware must be added carefully. Route-by-route audit recommended before applying blanket middleware.
- Note: PM2 eoiw process on VPS should be permanently removed to avoid future port conflicts on redeploy

---
*Phase: 05-network-isolation*
*Completed: 2026-03-02*
