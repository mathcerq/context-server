---
phase: "06"
plan: "02"
subsystem: "auth-frontend"
tags: ["nextjs", "middleware", "jwt", "proxy", "role-enforcement", "authz"]

dependency-graph:
  requires: ["06-01"]
  provides:
    - "JWT_SECRET fail-fast in Next.js (no hardcoded fallback)"
    - "Middleware session enforcement on /api/proxy/*, /api/branding/*, /api/domains/*"
    - "Proxy route JWT-only role derivation (AUTHZ-01)"
    - "Direct API route session guards (AUTH-05)"
    - "Tool handlers dynamic role from context.userRole (AUTHZ-02)"
  affects: ["07-ssrf-http", "08-tool-data"]

tech-stack:
  added: []
  patterns:
    - "requireSession() helper pattern -- inline in each API route file (5-line guard)"
    - "JWT_SECRET_RAW narrowing pattern -- guard-then-assign to typed string"
    - "fetchJourney(url, headers) -- headers injected via parameter not module-level hardcode"

key-files:
  created: []
  modified:
    - "EngMultiAgentMCP/lib/auth/jwt.ts"
    - "EngMultiAgentMCP/middleware.ts"
    - "EngMultiAgentMCP/app/api/proxy/[service]/[...path]/route.ts"
    - "EngMultiAgentMCP/app/api/branding/route.ts"
    - "EngMultiAgentMCP/app/api/branding/upload/route.ts"
    - "EngMultiAgentMCP/app/api/domains/route.ts"
    - "EngMultiAgentMCP/app/api/domains/[domainId]/route.ts"
    - "backend/src/tools/handlers/execute_capability.js"
    - "backend/src/tools/handlers/get_journey.js"
    - "backend/src/tools/handlers/list_journeys.js"
    - "backend/src/tools/handlers/advance_stage.js"

decisions:
  - id: "JWT_SECRET_RAW"
    choice: "Use JWT_SECRET_RAW -> JWT_SECRET: string narrowing pattern"
    rationale: "TypeScript can't narrow string | undefined after a throw at module level without explicit reassignment; this avoids any-cast and preserves strict mode"
  - id: "requireSession-inline"
    choice: "Inline requireSession() helper in each API route file (not a shared module)"
    rationale: "Only 5 lines, 4 files -- shared module adds complexity without benefit at this scale"
  - id: "middleware-401-not-redirect"
    choice: "Return 401 JSON for unauthenticated /api/* requests instead of redirecting"
    rationale: "API callers expect JSON responses; redirect (302) to /login breaks fetch-based clients"
  - id: "fetchJourney-headers-param"
    choice: "Pass headers as parameter to fetchJourney() instead of module-level hardcode"
    rationale: "context is only in scope inside getJourney(); module-level function can't access it -- parameter injection is the clean solution"

metrics:
  duration: "~10 min"
  completed: "2026-03-02"
  tasks-completed: 2
  tasks-total: 2
  commits: 2
---

# Phase 6 Plan 02: Next.js Auth Hardening + Tool Handler AUTHZ-02 Fix Summary

**One-liner:** Next.js middleware enforces session cookies on proxy/branding/domains routes, proxy derives role from JWT only, and all 4 tool handlers use context.userRole instead of hardcoded 'admin'.

## What Was Built

This plan completed the second half of Phase 6 auth/authz hardening:

**Next.js layer (AUTH-02 frontend, AUTH-05, AUTH-06, AUTHZ-01):**
- Removed hardcoded `JWT_SECRET` fallback from `lib/auth/jwt.ts` -- throws `[FATAL]` if env var missing
- Fixed `middleware.ts` to stop blanket-skipping all `/api/*` routes; only `/api/auth/*` and `/api/uploads/*` are public
- Middleware returns 401 JSON (not redirect) for unauthenticated API requests
- Fixed proxy route to require valid JWT cookie; client-supplied `x-role`/`x-actor-id` headers are now completely ignored
- Added `requireSession()` guard to 4 API route files: branding GET/PATCH, branding/upload POST, domains GET/POST, domains/[domainId] PATCH/DELETE

**Backend tool handlers (AUTHZ-02):**
- All 4 handlers now use `context.userRole || 'operator'` instead of hardcoded `'admin'`
- All 4 handlers use `context.userId || 'mcp-tool'` instead of hardcoded `'mcp-tool'`
- Fixed `get_journey.js` scoping issue: `fetchJourney()` now accepts `headers` parameter; `getJourney()` builds headers from context and passes to all 3 fetch calls

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | jwt.ts fallback removal + middleware AUTH-06 + proxy AUTHZ-01 + API route session guards AUTH-05 | da17292 | 7 files (middleware.ts, jwt.ts, proxy route.ts, branding/route.ts, branding/upload/route.ts, domains/route.ts, domains/[domainId]/route.ts) |
| 2 | Tool handler AUTHZ-02 fix -- replace hardcoded x-role admin with context.userRole | db03b0a | 4 files (execute_capability.js, get_journey.js, list_journeys.js, advance_stage.js) |

## Verification Results

All checks passed:

1. `AUTH-02 frontend`: No `buddy-eoiw-dev-secret` in jwt.ts -- PASS
2. `AUTH-05`: All 4 API route files import and call verifyAccessToken -- PASS (4/4)
3. `AUTH-06`: Middleware does not blanket-skip `/api` routes -- PASS
4. `AUTHZ-01`: Proxy does not read x-role from client request headers -- PASS
5. `AUTHZ-02`: Zero occurrences of `'x-role': 'admin'` in tool handlers -- PASS
6. `get_journey.js scoping`: fetchJourney accepts headers param at all 3 call sites -- PASS
7. `Backend tests`: 21 tests, 21 pass, 0 fail -- PASS

## Decisions Made

| Decision | Choice | Rationale |
|----------|--------|-----------|
| JWT_SECRET TypeScript narrowing | `JWT_SECRET_RAW` then `JWT_SECRET: string` reassignment | Throw at module level doesn't narrow the type in TS strict mode without explicit typed reassignment |
| requireSession placement | Inline in each file (not shared module) | 5-line helper, 4 files -- shared module adds import complexity without benefit |
| Middleware 401 vs redirect | Return 401 JSON for `/api/*` unauthenticated requests | Fetch-based API callers break if they get a 302 redirect to /login |
| fetchJourney headers | Parameter injection | `context` is only in `getJourney()` scope; module-private helper can't access it; parameter is clean |

## Deviations from Plan

None -- plan executed exactly as written.

## Next Phase Readiness

Phase 6 is now complete. All auth/authz requirements satisfied:
- AUTH-02: JWT_SECRET fail-fast in both backend (Plan 01) and Next.js (Plan 02)
- AUTH-05: Next.js API routes guard branding/domains/upload with session verification
- AUTH-06: Middleware enforces session on proxy/branding/domains (not just pages)
- AUTHZ-01: Proxy role derived from JWT only (client header override eliminated)
- AUTHZ-02: Tool handlers propagate real user role (no more hardcoded 'admin')

Phase 7 (SSRF + HTTP hardening) can proceed. No blockers.
