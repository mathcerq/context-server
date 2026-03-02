---
phase: 07-ssrf-prevention-http-security
plan: 02
subsystem: api
tags: [helmet, cors, express-rate-limit, security-headers, rate-limiting, body-size]

# Dependency graph
requires:
  - phase: 07-01
    provides: SSRF validator in place; backend server.js is the target for middleware additions
  - phase: 06-01
    provides: requireJwt middleware and SKIP_JWT_PREFIXES anchor point for middleware ordering
provides:
  - helmet() security headers on all HTTP responses (X-Content-Type-Options, X-Frame-Options, HSTS)
  - cors() with ALLOWED_ORIGINS allowlist replacing hand-rolled wildcard CORS code
  - express.json body size limits (100KB global, 2MB for knowledge-base upload)
  - authLimiter (5/min), llmLimiter (20/min), crudLimiter (100/min) rate limiters
  - ALLOWED_ORIGINS env var in docker-compose.yml
affects:
  - phase 08 (tool+data hardening): backend server.js security stack is now stable
  - VPS deploy: ALLOWED_ORIGINS must be set in /opt/context-server/.env with production origins

# Tech tracking
tech-stack:
  added:
    - helmet@8.1.0
    - cors@2.8.6
    - express-rate-limit@8.2.1
  patterns:
    - middleware-first security: helmet → cors → express.json → requireJwt → crudLimiter → routes
    - per-route rate limiter override: authLimiter/llmLimiter on specific routes, crudLimiter on /api/ prefix
    - ALLOWED_ORIGINS: comma-separated env var parsed at startup; empty = deny all browser Origins

key-files:
  created: []
  modified:
    - backend/src/server.js
    - backend/package.json
    - backend/package-lock.json
    - docker-compose.yml

key-decisions:
  - "cors() allowlist not wildcard: ALLOWED_ORIGINS env var controls permitted browser origins; absent = deny all"
  - "No trust proxy: backend has no reverse proxy in front; rate limiter counts by req.ip directly"
  - "helmet() defaults kept: CSP headers harmless on pure API server; no config overrides needed"
  - "crudLimiter on /api/ prefix: covers all CRUD without per-route annotation; llmLimiter takes precedence for message endpoint"
  - "2MB override for knowledge-base upload: express.json({ limit: '2mb' }) as per-route middleware before handler"

patterns-established:
  - "Security middleware order: helmet → cors → express.json (limit) → rate limiters → requireJwt → routes"
  - "Rate limiter instances defined at module scope, applied as per-route or path-prefix middleware"
  - "express-rate-limit v8 uses `limit` field (not deprecated `max`); standardHeaders: 'draft-7'"

# Metrics
duration: 3min
completed: 2026-03-02
---

# Phase 7 Plan 02: HTTP Security Headers, CORS, Rate Limiting, Body Limits Summary

**helmet + cors allowlist + express-rate-limit stack replacing hand-rolled wildcard CORS; 100KB body cap with 2MB override for uploads**

## Performance

- **Duration:** ~3 min
- **Started:** 2026-03-02T12:48:11Z
- **Completed:** 2026-03-02T12:50:40Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments

- All backend responses now include X-Content-Type-Options, X-Frame-Options, and HSTS headers via `helmet()`
- Hand-rolled wildcard CORS (`setCorsIfApiKey` function + `app.options('/api/v2/*', ...)`) removed; replaced with `cors()` using explicit ALLOWED_ORIGINS allowlist
- `/auth/login` rate-limited to 5 requests/min per IP; V2 message endpoint to 20/min; all `/api/` CRUD to 100/min
- Global `express.json({ limit: '100kb' })` caps request bodies; knowledge-base upload overrides to 2MB

## Task Commits

Each task was committed atomically:

1. **Task 1: Install dependencies, add helmet + CORS + body size limit middleware** - `a679e96` (feat)
2. **Task 2: Add per-endpoint rate limiters for auth, LLM, and CRUD routes** - `e26cc5e` (feat)

**Plan metadata:** committed after SUMMARY.md creation (docs)

## Files Created/Modified

- `backend/src/server.js` - Added helmet/cors/rate-limit imports and middleware stack; removed setCorsIfApiKey and OPTIONS handler; added per-route limiters
- `backend/package.json` - Added helmet, cors, express-rate-limit dependencies
- `backend/package-lock.json` - Lockfile updated after npm install
- `docker-compose.yml` - Added ALLOWED_ORIGINS env var to backend service environment

## Decisions Made

- **cors() allowlist, not wildcard:** ALLOWED_ORIGINS env var controls permitted browser Origins. When the variable is empty (not set), all browser-originated requests are denied — fails closed. VPS deployment requires ALLOWED_ORIGINS to be set in `/opt/context-server/.env` with production origins.
- **No `app.set('trust proxy', ...)`:** Backend is directly exposed with no reverse proxy in front of it. Rate limiter reads `req.ip` directly from the socket.
- **helmet() defaults kept:** Default config adds all relevant headers. CSP headers are harmless on a JSON API server. No directives were disabled.
- **crudLimiter on `/api/` prefix:** Applied as `app.use('/api/', crudLimiter)` after `requireJwt`. Covers all CRUD routes without per-route annotation. llmLimiter (20/min) on the message endpoint is more restrictive than crudLimiter (100/min) and triggers first.
- **express-rate-limit v8:** Uses `limit` (not deprecated `max`). `standardHeaders: 'draft-7'` sends `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`. `legacyHeaders: false` disables old `X-RateLimit-*` headers.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

**ALLOWED_ORIGINS must be set on VPS before redeploy.** Add to `/opt/context-server/.env`:

```
ALLOWED_ORIGINS=https://your-governance-domain.com,https://your-eoiw-domain.com
```

Without this value, `cors()` rejects ALL browser-originated requests (because the env var is empty → ALLOWED_ORIGINS array is empty → every Origin is rejected). The docker-compose.yml sets localhost values for local dev only. Production values must be in the VPS `.env`.

## Next Phase Readiness

- Phase 7 Plan 02 complete — HTTP security middleware stack is production-ready
- Phase 7 is fully complete (01: SSRF, 02: HTTP headers/CORS/rate limiting/body limits)
- Ready for Phase 8: Tool + Data hardening
- **Blocker for VPS deploy:** ALLOWED_ORIGINS env var must be added to `/opt/context-server/.env` with production origins before redeploying backend container

---
*Phase: 07-ssrf-prevention-http-security*
*Completed: 2026-03-02*
