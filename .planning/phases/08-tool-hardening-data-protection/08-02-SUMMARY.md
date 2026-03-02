---
phase: 08-tool-hardening-data-protection
plan: 02
subsystem: auth
tags: [sha256, hashing, refresh-tokens, cookies, pii-redaction, error-sanitization, security]

# Dependency graph
requires:
  - phase: 08-01
    provides: AJV validation, fuzzy match hardening, safety guardrails already in place
  - phase: 06-01
    provides: eoiw_sessions table, JWT auth endpoints, bcrypt password hashing
provides:
  - SHA-256 refresh token hashing before database storage (DATA-01)
  - Production error sanitization via safeError() helper (DATA-02)
  - Secure flag on all auth cookies preventing HTTP transmission (DATA-03)
  - PII redaction in tool call logs via redactSensitive() helper (DATA-04)
affects: [deploy, ops, future-auth-phases]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "hashRefreshToken() — plaintext UUID to client once; SHA-256 hash stored in DB"
    - "safeError(error) — spread pattern in 500 catch blocks; omits error.message in production"
    - "redactSensitive(obj) — recursive field-name matching against SENSITIVE_FIELDS list"
    - "secure: true on all httpOnly cookies — HTTPS-only transmission"

key-files:
  created: []
  modified:
    - backend/src/server.js
    - backend/src/tools/handlers/execute_capability.js
    - EngMultiAgentMCP/app/api/auth/login/route.ts
    - EngMultiAgentMCP/app/api/auth/refresh/route.ts
    - EngMultiAgentMCP/app/api/auth/logout/route.ts

key-decisions:
  - "Existing plaintext sessions invalidated on deploy — forces re-login, acceptable for a security fix"
  - "NODE_ENV=production gate for safeError — Docker must set this env var for protection to take effect"
  - "redactSensitive duplicated between server.js and execute_capability.js — avoids import complexity in monolithic server.js"
  - "statusText in /api/validate-url catch block also sanitized via NODE_ENV check (not safeError — different response shape)"

patterns-established:
  - "safeError spread pattern: res.status(500).json({ message: 'Static message', ...safeError(error) })"
  - "redactSensitive wraps any JSON.stringify of user-supplied args before logging"
  - "hashRefreshToken used consistently at store (login) + lookup (refresh) + delete (logout/refresh-expired)"

# Metrics
duration: 4min
completed: 2026-03-02
---

# Phase 8 Plan 02: Data Protection Summary

**SHA-256 refresh token hashing, safeError() production error sanitization across ~90 catch blocks, secure cookie flags on 7 auth cookie calls, and redactSensitive() PII redaction in tool call logs**

## Performance

- **Duration:** ~4 min
- **Started:** 2026-03-02T13:46:23Z
- **Completed:** 2026-03-02T13:50:13Z
- **Tasks:** 2 of 2
- **Files modified:** 5

## Accomplishments

- Refresh tokens stored as SHA-256 hashes in eoiw_sessions — database dump cannot be used to forge sessions
- All ~90 500-response catch blocks in server.js now use `...safeError(error)` spread — error.message hidden in production
- All 7 `cookies.set()` calls across login, refresh, and logout routes now include `secure: true` — cookies HTTPS-only
- Tool call logs redact CPF, password, token, card, CVV, PIN, CNPJ via `redactSensitive()` in both execute_capability.js and server.js

## Task Commits

Each task was committed atomically:

1. **Task 1: Hash refresh tokens, safeError helper, redactSensitive PII redaction** - `068292c` (feat)
2. **Task 2: Add secure flag to all auth cookies** - `4163574` (feat)

**Plan metadata:** (docs commit follows)

## Files Created/Modified

- `backend/src/server.js` — Added `hashRefreshToken()`, `safeError()`, `redactSensitive()` helpers; updated login/refresh/logout auth endpoints; replaced ~90 `error: error.message` leaks with `...safeError(error)` spread; applied `redactSensitive()` to V2 tool-driven log line
- `backend/src/tools/handlers/execute_capability.js` — Added `redactSensitive()` helper and SENSITIVE_FIELDS constant; applied to execute log line
- `EngMultiAgentMCP/app/api/auth/login/route.ts` — Added `secure: true` to ACCESS_COOKIE and REFRESH_COOKIE set calls; removed error.message leak from 500 response
- `EngMultiAgentMCP/app/api/auth/refresh/route.ts` — Added `secure: true` to ACCESS_COOKIE success set and both error-clear calls; removed error.message leak from 500 response
- `EngMultiAgentMCP/app/api/auth/logout/route.ts` — Added `secure: true` to both cookie clear calls

## Decisions Made

- **Existing sessions invalidated on deploy:** After switching to SHA-256 hashing, all existing plaintext tokens in eoiw_sessions will fail lookup — users must re-login. This is acceptable for a security fix; no migration script needed since a forced re-login is the safe outcome.
- **NODE_ENV=production gate:** The `safeError()` helper uses `process.env.NODE_ENV === 'production'` as the gate. Docker Compose must set `NODE_ENV=production` in the backend service environment for this protection to activate in production. This is documented in a code comment near the helper.
- **redactSensitive duplicated:** The function is ~10 lines and duplicated between server.js and execute_capability.js instead of a shared module, avoiding import complexity in the monolithic server.js.
- **statusText special case:** The `/api/validate-url` catch block uses `statusText: error.message` (not the standard `error:` field) — sanitized inline with a direct `NODE_ENV` check since `safeError()` spread wouldn't apply to the `statusText` key.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Sanitized error.message leaks in Next.js auth route 500 responses**

- **Found during:** Task 2 (secure cookie flags)
- **Issue:** While editing login/route.ts and refresh/route.ts to add `secure: true`, noticed both files had `error: error.message` leaks in their catch blocks — identical problem to what was being fixed in server.js
- **Fix:** Changed `catch (error: any)` to `catch` and removed `error: error.message` from both 500 responses
- **Files modified:** EngMultiAgentMCP/app/api/auth/login/route.ts, EngMultiAgentMCP/app/api/auth/refresh/route.ts
- **Verification:** No error.message in catch responses; only static message returned
- **Committed in:** 4163574 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 2 — missing critical security fix)
**Impact on plan:** Fix was necessary for consistency — Next.js auth routes would have leaked error.message even after server.js was hardened. No scope creep.

## Issues Encountered

None — plan executed cleanly.

## User Setup Required

**VPS deployment note:** For `safeError()` protection to take effect in production, the backend Docker container must have `NODE_ENV=production` set. Add to `/opt/context-server/.env` on VPS:

```
NODE_ENV=production
```

Without this, error.message will still appear in 500 responses (development behavior). The system does NOT fail closed on this — it defaults to development behavior if `NODE_ENV` is absent.

## Next Phase Readiness

Phase 8 is now complete. Milestone v1.1 Security Hardening is fully complete:
- Phase 5: Network isolation (port exposure reduced)
- Phase 6: Auth + authz (JWT, session management, role enforcement)
- Phase 7: SSRF + HTTP hardening (CORS, rate limiting, helmet)
- Phase 8: Tool + data hardening (AJV validation, fuzzy match, PII redaction, token hashing)

**VPS deploy blockers** (from STATE.md) still apply before production deployment:
- `JWT_SECRET` must be set in /opt/context-server/.env
- `ALLOWED_ORIGINS` must be set with production origins
- `NODE_ENV=production` must be set (added this phase)
- PM2 eoiw process on VPS must be stopped before Docker redeploy

---
*Phase: 08-tool-hardening-data-protection*
*Completed: 2026-03-02*
