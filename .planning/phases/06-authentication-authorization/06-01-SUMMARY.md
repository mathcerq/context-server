---
phase: 06-authentication-authorization
plan: 01
subsystem: auth
tags: [jwt, express, middleware, bcrypt, authorization, rbac]

# Dependency graph
requires:
  - phase: 05-network-isolation
    provides: Docker network isolation ensuring only backend:4000 is the auth entry point
provides:
  - requireJwt global middleware enforcing JWT on all ~130 CRUD routes
  - JWT_SECRET fail-fast (process.exit on missing env var)
  - DISABLE_SEED guard for production environments
  - V2 hybrid auth (API key OR Bearer JWT) for all 3 MCP endpoint handlers
  - checkSessionOwnership EOIW session isolation (403 on agent mismatch)
  - toolContext.userRole and toolContext.userId threaded from req.user
affects:
  - 06-02+ (role enforcement depends on req.user being set by requireJwt)
  - 07-ssrf-http (HTTP handlers can now trust req.user identity)
  - 08-tool-data (toolContext.userRole enables per-role capability gates)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Global Express middleware registered after express.json() to gate all non-public routes"
    - "PUBLIC_PATHS Set + SKIP_JWT_PREFIXES array for allowlist-based bypass"
    - "Hybrid auth: API key takes precedence; Bearer JWT fallback for internal callers"
    - "Privilege-based ownership bypass: ADMIN, admin, SUPERVISOR, ops_lead skip agent_id check"

key-files:
  created: []
  modified:
    - backend/src/server.js

key-decisions:
  - "JWT_SECRET has no fallback - process.exit(1) on startup if unset (AUTH-02)"
  - "SKIP_JWT_PREFIXES includes /api/v2/mcp-apps/ so V2 handlers do their own hybrid auth (AUTH-04)"
  - "External proxy routes (/api/crm/, etc.) bypass JWT — they are called by capability-registry without user context"
  - "EOIW ownership check uses req.user.sub vs session.agent_id (UUID match)"
  - "Privileged roles (ADMIN, admin, SUPERVISOR, ops_lead) bypass ownership for supervisor oversight"
  - "toolContext gains userRole/userId from req.user for downstream AUTHZ-02 capability gating"

patterns-established:
  - "requireJwt: global middleware pattern for Express JWT enforcement"
  - "checkSessionOwnership: reusable helper for resource ownership verification"
  - "req.user set by requireJwt, available throughout all protected route handlers"

# Metrics
duration: 8min
completed: 2026-03-02
---

# Phase 6 Plan 1: Auth Foundation Summary

**Global JWT enforcement via requireJwt middleware, JWT_SECRET fail-fast, V2 hybrid API-key-or-Bearer auth, and EOIW session ownership isolation with role-based bypass**

## Performance

- **Duration:** 8 min
- **Started:** 2026-03-02T10:12:51Z
- **Completed:** 2026-03-02T10:20:33Z
- **Tasks:** 2
- **Files modified:** 1

## Accomplishments
- All ~130 CRUD routes now require a valid Bearer JWT (PUBLIC_PATHS and SKIP_JWT_PREFIXES allowlists preserved)
- Backend refuses to start without JWT_SECRET — eliminates hardcoded fallback secret
- V2 MCP endpoints accept API key OR Bearer JWT; reject requests with neither (AUTH-04)
- All 10 EOIW session-by-id routes enforce ownership — non-privileged agents cannot access other agents' sessions
- toolContext now carries userRole and userId from the JWT payload for future role enforcement

## Task Commits

Each task was committed atomically:

1. **Task 1: JWT_SECRET fail-fast + global requireJwt middleware + seed user guard** - `a20cebd` (feat)
2. **Task 2: V2 endpoint AUTH-04 fix + EOIW session ownership AUTHZ-03 + toolContext user identity** - `899a32e` (feat)

**Plan metadata:** (see docs commit below)

## Files Created/Modified
- `backend/src/server.js` - Global requireJwt middleware, JWT_SECRET fail-fast, DISABLE_SEED guard, V2 hybrid auth fix, checkSessionOwnership helper, toolContext user identity

## Decisions Made
- JWT_SECRET has no fallback — process.exit(1) forces explicit configuration in every environment
- SKIP_JWT_PREFIXES includes /api/v2/mcp-apps/ so V2 handlers perform their own auth logic (API key or Bearer)
- External proxy prefixes (/api/crm/, /api/billing/, etc.) bypass JWT because these endpoints are called internally by capability-registry without user context
- Ownership check uses req.user.sub (JWT subject) compared against session.agent_id (UUID)
- Privileged roles checked against a static list: ADMIN, admin, SUPERVISOR, ops_lead — allows supervisor oversight of any session
- toolContext.userRole and toolContext.userId added as prep for AUTHZ-02 capability-level role enforcement in subsequent plans

## Deviations from Plan

None — plan executed exactly as written. All 6 sub-items (AUTH-01, AUTH-02, AUTH-03, AUTH-04, AUTHZ-02 prep, AUTHZ-03) implemented per specification. Minor SQL column additions (agent_id inclusion in SELECT queries for routes that previously omitted it) were inherent to the ownership check implementation, not true deviations.

## Issues Encountered
- None. All 21 existing backend tests passed after changes.

## User Setup Required
None — no external service configuration required. Deployments must set `JWT_SECRET` in `.env` before starting the backend (enforced by fail-fast).

## Next Phase Readiness
- Auth foundation is in place: every request to a protected route carries `req.user` with role and sub
- Ready for Phase 6 Plan 02+ (role enforcement, per-route RBAC using toolContext.userRole)
- VPS deploy will require `JWT_SECRET` to be set in `/opt/context-server/.env` before the backend restarts

---
*Phase: 06-authentication-authorization*
*Completed: 2026-03-02*
