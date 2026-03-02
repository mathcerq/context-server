---
phase: 06-authentication-authorization
verified: 2026-03-02T10:40:00Z
status: passed
score: 17/17 must-haves verified
gaps: []
---

# Phase 6: Authentication & Authorization Verification Report

**Phase Goal:** Every CRUD endpoint on the backend requires a valid JWT, roles are derived from the token (not client headers), and sessions are verified to belong to the requesting user
**Verified:** 2026-03-02T10:40:00Z
**Status:** PASSED
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Calling any CRUD endpoint without a JWT returns 401 | VERIFIED | `requireJwt` at line 365-385 checks Bearer token; returns 401 JSON if missing |
| 2 | Calling any CRUD endpoint with an invalid/expired JWT returns 401 | VERIFIED | `jwt.verify()` in requireJwt; TokenExpiredError and generic catch both return 401 |
| 3 | Starting backend without JWT_SECRET env var causes process.exit(1) before listening | VERIFIED | Lines 19-23: `const JWT_SECRET = process.env.JWT_SECRET; if (!JWT_SECRET) { ... process.exit(1) }` |
| 4 | Seed users are NOT created when NODE_ENV=production or DISABLE_SEED_USERS=true | VERIFIED | Lines 190-224: `DISABLE_SEED` guard on both `NODE_ENV === 'production'` and `DISABLE_SEED_USERS === 'true'` |
| 5 | V2 mcp-apps endpoints without API key AND without JWT return 401 | VERIFIED | All 3 V2 endpoints have `if (!auth)` inline JWT fallback (lines 3856-3864, 3934-3942, 4980-4989) |
| 6 | EOIW session GET/PATCH by a different agent_id returns 403 | VERIFIED | `checkSessionOwnership` (line 5999) called in all 10 `:id` session routes; returns 403 on mismatch |
| 7 | ADMIN and SUPERVISOR roles can access any EOIW session (ownership bypass) | VERIFIED | `checkSessionOwnership` checks `isPrivileged` list: ADMIN, admin, SUPERVISOR, ops_lead |
| 8 | External proxy routes (/api/crm/, /api/billing/, etc.) still work without JWT | VERIFIED | `SKIP_JWT_PREFIXES` at lines 355-363 contains all 6 external proxy prefixes |
| 9 | Public routes (/auth/login, /auth/refresh, /auth/logout, /health) still work without JWT | VERIFIED | `PUBLIC_PATHS` Set at lines 348-353 contains all 4 public routes |
| 10 | API-key-authenticated V2 routes still work with API key (no JWT required) | VERIFIED | `authenticateApiKey()` check precedes the `if (!auth)` JWT fallback; API key path returns early |
| 11 | Next.js middleware checks session cookie on /api/proxy/* routes (not skipping all /api/*) | VERIFIED | middleware.ts PUBLIC_API_PREFIXES only skips `/api/auth/` and `/api/uploads/`; all other /api/* hit session check |
| 12 | Proxy route uses JWT-derived role only — sending x-role header from client has no effect | VERIFIED | route.ts lines 49-52: `headers.set('x-role', userRole)` with no client header read; comment confirms intent |
| 13 | Proxy route returns 401 if no valid JWT cookie exists | VERIFIED | route.ts lines 35-41: hard 401 if no cookie or invalid payload |
| 14 | Branding, domains, and upload API routes return 401 without a valid session cookie | VERIFIED | All 4 routes import and call `requireSession()` / `verifyAccessToken` before any proxy logic |
| 15 | Tool handlers forward context.userRole (from JWT) instead of hardcoded 'admin' | VERIFIED | All 4 handlers use `context.userRole \|\| 'operator'`; grep for `'x-role': 'admin'` returns nothing |
| 16 | Tool handlers forward context.userId instead of hardcoded 'mcp-tool' | VERIFIED | All 4 handlers use `context.userId \|\| 'mcp-tool'`; toolContext in server.js sets `userId: req.user?.sub \|\| 'mcp-system'` |
| 17 | Next.js jwt.ts has NO hardcoded JWT_SECRET fallback | VERIFIED | jwt.ts lines 6-10: throws `[FATAL]` if `process.env.JWT_SECRET` unset; no `\|\|` fallback |

**Score:** 17/17 truths verified

---

## Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `backend/src/server.js` | requireJwt, JWT_SECRET fail-fast, seed guard, V2 auth fix, EOIW ownership, toolContext.userRole/userId | VERIFIED | 65 lines of auth infrastructure; all patterns confirmed at correct placement |
| `EngMultiAgentMCP/middleware.ts` | Session check on /api/proxy/* (not skipping all /api/*) | VERIFIED | 51 lines; PUBLIC_API_PREFIXES only exempts /api/auth/ and /api/uploads/ |
| `EngMultiAgentMCP/lib/auth/jwt.ts` | No hardcoded fallback; throws if JWT_SECRET missing | VERIFIED | 51 lines; JWT_SECRET_RAW narrowing pattern; `throw new Error('[FATAL]...')` at module level |
| `EngMultiAgentMCP/app/api/proxy/[service]/[...path]/route.ts` | JWT-only role derivation; 401 on missing JWT | VERIFIED | 103 lines; hard JWT cookie check; no client x-role read; Bearer token forwarded to backend |
| `EngMultiAgentMCP/app/api/branding/route.ts` | Session verification on GET/PATCH | VERIFIED | 44 lines; `requireSession()` helper called in both handlers |
| `EngMultiAgentMCP/app/api/branding/upload/route.ts` | Session verification on POST | VERIFIED | 44 lines; `requireSession()` helper called before upload logic |
| `EngMultiAgentMCP/app/api/domains/route.ts` | Session verification on GET/POST | VERIFIED | 46 lines; `requireSession()` helper called in both handlers |
| `EngMultiAgentMCP/app/api/domains/[domainId]/route.ts` | Session verification on PATCH/DELETE | VERIFIED | 44 lines; `requireSession()` helper called in both handlers |
| `backend/src/tools/handlers/execute_capability.js` | context.userRole instead of hardcoded 'admin' | VERIFIED | Line 116-117: `context.userRole \|\| 'operator'`, `context.userId \|\| 'mcp-tool'` |
| `backend/src/tools/handlers/get_journey.js` | context.userRole; fetchJourney(url, headers) signature | VERIFIED | `fetchJourney` accepts headers param (line 20); headers built from context (lines 51-54); passed to all 3 calls |
| `backend/src/tools/handlers/list_journeys.js` | context.userRole instead of hardcoded 'admin' | VERIFIED | Lines 27-30: `context.userRole \|\| 'operator'` |
| `backend/src/tools/handlers/advance_stage.js` | context.userRole instead of hardcoded 'admin' | VERIFIED | Lines 50-53: `context.userRole \|\| 'operator'` |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `requireJwt` middleware | `jwt.verify(token, JWT_SECRET)` | `app.use(requireJwt)` at line 387, after express.json() (line 345), before all routes (first route at line 562) | WIRED | Placement confirmed: middleware line 387, first route line 562 |
| `req.user` (set by requireJwt) | `toolContext.userRole / toolContext.userId` | `server.js` lines 3980-3981: `userRole: req.user?.studio_role \|\| req.user?.role \|\| 'operator'` | WIRED | toolContext built from req.user in V2 message handler |
| EOIW session routes | `req.user.sub vs session.agent_id` | `checkSessionOwnership()` helper called in all 10 `:id` routes (lines 6089, 6138, 6174, 6193, 6214, 6301, 6364, 6422, 6475, 6579) | WIRED | 10 call sites confirmed; 1 function definition = 11 total occurrences |
| `middleware.ts` | `gi_session` cookie | Session cookie check for any non-public /api/* route (lines 34-44) | WIRED | `request.cookies.get(SESSION_COOKIE)?.value` checked before proceeding |
| `proxy route.ts` | `verifyAccessToken` | JWT cookie check at lines 35-44; returns 401 if no cookie or invalid | WIRED | `jwtToken` checked; `verifyAccessToken(jwtToken)` called; role set from payload |
| tool handlers | `context.userRole` | x-role header set from `context.userRole \|\| 'operator'` in all 4 handlers | WIRED | Confirmed in execute_capability.js, get_journey.js, list_journeys.js, advance_stage.js |
| `get_journey.fetchJourney` | `headers` parameter | Signature at line 20: `async function fetchJourney(url, headers)` | WIRED | All 3 call sites pass headers; no module-level hardcoded headers |

---

## Requirements Coverage

| Requirement | Status | Notes |
|-------------|--------|-------|
| AUTH-01 | SATISFIED | Global `requireJwt` middleware registered after express.json(), before all routes |
| AUTH-02 | SATISFIED | Both backend (process.exit) and Next.js (throw Error) fail fast without JWT_SECRET |
| AUTH-03 | SATISFIED | `DISABLE_SEED` guard checks `NODE_ENV === 'production'` and `DISABLE_SEED_USERS === 'true'` |
| AUTH-04 | SATISFIED | All 3 V2 endpoints have hybrid auth: API key OR Bearer JWT, reject if neither |
| AUTH-05 | SATISFIED | branding, branding/upload, domains, domains/[domainId] all call requireSession() |
| AUTH-06 | SATISFIED | middleware.ts no longer blanket-skips /api/*; only /api/auth/ and /api/uploads/ are public |
| AUTHZ-01 | SATISFIED | Proxy route ignores client x-role/x-actor-id; derives role exclusively from JWT payload |
| AUTHZ-02 | SATISFIED | All 4 tool handlers use context.userRole (threaded from req.user in toolContext) |
| AUTHZ-03 | SATISFIED | checkSessionOwnership called in all 10 EOIW session-by-id routes; 403 on agent mismatch |

---

## Anti-Patterns Found

| File | Pattern | Severity | Impact |
|------|---------|----------|--------|
| None | No stubs, TODOs, or placeholder patterns found in auth-related code | — | — |

Checks performed:
- `grep -E "TODO|FIXME|placeholder|not implemented"` on all modified auth files: no matches
- `grep "JWT_SECRET.*||"` on backend/src/server.js: no matches (no fallback)
- `grep "buddy-eoiw-dev-secret"` on both server.js and jwt.ts: no matches
- `grep "'x-role': 'admin'"` on all tool handlers: no matches
- `grep "request.headers.get('x-role')"` on proxy route.ts: no matches

---

## Human Verification Required

The following items cannot be verified programmatically and require a human to validate against a running instance:

### 1. End-to-End 401 Without JWT

**Test:** Send `curl -X GET http://localhost:4000/api/domains` without an Authorization header
**Expected:** HTTP 401 `{"message":"Authentication required"}`
**Why human:** Cannot run backend server in this verification context

### 2. JWT_SECRET Fail-Fast on Startup

**Test:** Start backend with `JWT_SECRET` unset in environment; observe process exit
**Expected:** `[FATAL] JWT_SECRET environment variable is required. Set it in your .env file.` logged and process exits code 1
**Why human:** Cannot start the Express server to observe startup behavior

### 3. EOIW Session Ownership — Cross-Agent 403

**Test:** Authenticate as user A; create an EOIW session as user A; then authenticate as user B (non-privileged); attempt `GET /eoiw/sessions/{session_id_from_A}`
**Expected:** HTTP 403 `{"message":"Access denied: session belongs to another agent"}`
**Why human:** Requires two live authenticated users and an active DB

### 4. Role Elevation Prevention (x-role header bypass)

**Test:** Authenticate with a valid JWT for a non-admin user; send `GET /api/proxy/journey/api/journeys` with an additional `x-role: admin` header
**Expected:** The forwarded request uses the JWT-derived role, NOT the client-supplied `admin` value
**Why human:** Requires verifying upstream service receives the correct role header

### 5. Next.js Middleware 401 on Unauthenticated API Call

**Test:** Send `curl -X GET http://localhost:3100/api/proxy/context/api/domains` without the `gi_session` cookie
**Expected:** HTTP 401 `{"message":"Unauthorized"}`
**Why human:** Requires running Next.js app

---

## Summary

Phase 6 goal is fully achieved. All 17 must-haves across both plans are verified in the codebase:

**Backend (Plan 06-01):**
- `requireJwt` global middleware is correctly placed at line 387, between `app.use(express.json())` (line 345) and the first route definition (line 562). All ~130 CRUD routes are protected.
- JWT_SECRET fail-fast uses `process.exit(1)` with no fallback — lines 19-23.
- Seed guard checks both `NODE_ENV === 'production'` and `DISABLE_SEED_USERS === 'true'` — lines 190-224.
- All 3 V2 endpoints have hybrid auth (API key OR Bearer JWT) with explicit 401 if neither is provided.
- `checkSessionOwnership` function (line 5999) is called in all 10 EOIW session-by-id routes — 11 total occurrences confirmed.
- `toolContext.userRole` and `toolContext.userId` are wired from `req.user` at lines 3980-3981.

**Next.js (Plan 06-02):**
- `jwt.ts` uses the `JWT_SECRET_RAW` narrowing pattern with `throw new Error('[FATAL]...')` — no `||` fallback.
- `middleware.ts` only exempts `/api/auth/` and `/api/uploads/` from session checks — all proxy/branding/domains routes are covered.
- Proxy route derives role exclusively from JWT payload; client `x-role` override eliminated.
- All 4 API route files (branding, branding/upload, domains, domains/[domainId]) call `requireSession()` before any proxy logic.

**Tool handlers (Plan 06-02):**
- All 4 handlers (`execute_capability`, `get_journey`, `list_journeys`, `advance_stage`) use `context.userRole || 'operator'` — zero occurrences of hardcoded `'x-role': 'admin'`.
- `fetchJourney` in `get_journey.js` correctly accepts a `headers` parameter; no scoping issue.

---

_Verified: 2026-03-02T10:40:00Z_
_Verifier: Claude (gsd-verifier)_
