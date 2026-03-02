---
phase: 07-ssrf-prevention-http-security
verified: 2026-03-02T00:00:00Z
status: passed
score: 10/10 must-haves verified
human_verification:
  - test: "Submit http://10.0.0.1 to /api/test-connection in the running app"
    expected: "HTTP 400 response with message 'Target IP is in a blocked range: private' — no outbound connection attempt"
    why_human: "Structural wiring verified in code; runtime behavior with Docker DNS cannot be confirmed statically"
  - test: "Make 6 POST /auth/login requests from the same IP within 60 seconds"
    expected: "The 6th request returns HTTP 429 with 'Too many login attempts, please try again in 1 minute'"
    why_human: "Rate limiter instantiation verified in code; actual in-process window counting requires a live server"
  - test: "Confirm ALLOWED_ORIGINS is set to production domains in /opt/context-server/.env on the VPS before redeploying"
    expected: "ALLOWED_ORIGINS contains the production governance and EOIW origins (not localhost values)"
    why_human: "docker-compose.yml hardcodes localhost origins for dev; production value must be in VPS .env — this file is not in the repo and cannot be verified statically"
---

# Phase 7: SSRF Prevention & HTTP Security — Verification Report

**Phase Goal:** Internal microservices are unreachable from the host and the public internet. The server cannot be weaponized to probe internal infrastructure, and all HTTP responses carry security headers with sane defaults for body size, CORS, and rate limits.
**Verified:** 2026-03-02
**Status:** PASSED
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| #  | Truth                                                                                                  | Status     | Evidence                                                                                                    |
|----|--------------------------------------------------------------------------------------------------------|------------|-------------------------------------------------------------------------------------------------------------|
| 1  | Submitting a private IP to /api/test-connection returns a validation error, not a connection attempt   | VERIFIED   | validateSsrfUrl called at server.js:2696 before any fetch; ipaddr.js blocks 'private' range                 |
| 2  | Same URL validation applies to /api/api-catalog/discover                                               | VERIFIED   | validateSsrfUrl called at server.js:5872 before any fetch; identical guard pattern                          |
| 3  | CapabilityRegistry /execute validates absolute endpoint URLs against SSRF                              | VERIFIED   | validateSsrfUrl called at routes/index.js:556 for non-relative endpoints; relative paths explicitly exempted |
| 4  | Every backend response includes X-Content-Type-Options, X-Frame-Options, HSTS headers                 | VERIFIED   | helmet() applied at server.js:350; defaults include all three headers; package.json has helmet@8.1.0        |
| 5  | CORS on /api/v2/message and other endpoints uses an origin allowlist, not wildcard *                  | VERIFIED   | cors() at server.js:359 with function-based allowlist; ALLOWED_ORIGINS env var; no wildcard * in code       |
| 6  | 6th login attempt in one minute from same IP returns 429                                               | VERIFIED   | authLimiter (limit:5, windowMs:60000) applied inline at app.post('/auth/login', authLimiter, ...) line 6827; express-rate-limit v8 defaults to 429 |
| 7  | No hand-rolled CORS code (setCorsIfApiKey) remains in server.js                                        | VERIFIED   | Grep for setCorsIfApiKey, Access-Control-Allow-Origin *, res.header.*Access-Control — zero matches          |
| 8  | Global body size cap at 100KB; knowledge-base upload allows 2MB                                        | VERIFIED   | express.json({limit:'100kb'}) at line 372; per-route express.json({limit:'2mb'}) at line 5433               |
| 9  | LLM message endpoint has separate 20/min limiter                                                       | VERIFIED   | llmLimiter at server.js:3966 on /api/v2/mcp-apps/:appId/sessions/:sessionId/message                        |
| 10 | ALLOWED_ORIGINS env var set in docker-compose.yml for backend service                                  | VERIFIED   | docker-compose.yml line 169: ALLOWED_ORIGINS: "http://localhost:3100,http://localhost:3200"                 |

**Score: 10/10 truths verified**

---

## Required Artifacts

| Artifact                                            | Expected                          | Status     | Details                                                         |
|-----------------------------------------------------|-----------------------------------|------------|-----------------------------------------------------------------|
| `backend/src/lib/ssrf-validator.js`                 | Exports validateSsrfUrl           | VERIFIED   | 160 lines; ipaddr.js + dns.promises.lookup; full BLOCKED_RANGES and BLOCKED_HOSTNAMES sets |
| `CapabilityRegistry/src/lib/ssrf-validator.js`      | Exports validateSsrfUrl (copy)    | VERIFIED   | 160 lines; identical implementation; separate Docker container justified the copy |
| `backend/src/server.js` — helmet middleware         | app.use(helmet()) before routes   | VERIFIED   | Line 350; imported at line 7; helmet@8.1.0 in package.json     |
| `backend/src/server.js` — cors middleware           | cors() with allowlist function    | VERIFIED   | Lines 359-369; function-based origin check against ALLOWED_ORIGINS array |
| `backend/src/server.js` — authLimiter               | 5/min on /auth/login              | VERIFIED   | Lines 375-381; limit:5, windowMs:60000; applied at line 6827   |
| `backend/src/server.js` — llmLimiter               | 20/min on V2 message              | VERIFIED   | Lines 383-389; limit:20; applied at line 3966                  |
| `backend/src/server.js` — crudLimiter              | 100/min on /api/ prefix           | VERIFIED   | Lines 391-397; limit:100; app.use('/api/', crudLimiter) at line 440 |
| `backend/src/server.js` — body limit 100KB          | Global express.json limit         | VERIFIED   | Line 372: express.json({ limit: '100kb' })                     |
| `backend/src/server.js` — body limit 2MB override   | Per-route for knowledge-base docs | VERIFIED   | Line 5433: express.json({ limit: '2mb' }) as inline middleware |
| `docker-compose.yml` — ALLOWED_ORIGINS env var      | Set in backend service env block  | VERIFIED   | Line 169; value contains localhost origins for dev             |

---

## Key Link Verification

| From                                         | To                         | Via                                       | Status    | Details                                                                   |
|----------------------------------------------|----------------------------|-------------------------------------------|-----------|---------------------------------------------------------------------------|
| `server.js:/api/test-connection`             | `lib/ssrf-validator.js`    | `await validateSsrfUrl(url)` line 2696    | WIRED     | Throws 400 before any fetch; error.status propagated to res.status()      |
| `server.js:/api/api-catalog/discover`        | `lib/ssrf-validator.js`    | `await validateSsrfUrl(url)` line 5872    | WIRED     | Same pattern; blocks before outbound request                              |
| `CapabilityRegistry/routes/index.js:/execute`| `lib/ssrf-validator.js`    | `await validateSsrfUrl(endpoint)` line 556 | WIRED     | Conditional on `!endpoint.startsWith('/')` — relative paths allowed (safe)|
| `server.js` — helmet                         | HTTP response headers      | `app.use(helmet())` line 350              | WIRED     | Runs before all routes; sets X-Content-Type-Options, X-Frame-Options, HSTS|
| `server.js` — cors                           | Browser origin validation  | `app.use(cors({origin: fn}))` lines 359-369 | WIRED   | ALLOWED_ORIGINS from env var; denies unrecognized origins                 |
| `server.js` — authLimiter                    | `/auth/login` handler      | Inline middleware at app.post() line 6827 | WIRED     | Runs before handler body; /auth/login is in PUBLIC_PATHS so requireJwt skips it |
| `server.js` — llmLimiter                     | V2 message handler         | Inline middleware at app.post() line 3966 | WIRED     | More restrictive (20/min) than crudLimiter (100/min); takes precedence    |
| `server.js` — crudLimiter                    | All `/api/` routes         | `app.use('/api/', crudLimiter)` line 440  | WIRED     | Covers all CRUD; applied after requireJwt                                 |

---

## Requirements Coverage

| Requirement  | Status    | Evidence                                                                                     |
|--------------|-----------|----------------------------------------------------------------------------------------------|
| SSRF-01      | SATISFIED | /api/test-connection: validateSsrfUrl at line 2696; blocks private IPs, Docker hostnames     |
| SSRF-02      | SATISFIED | /api/api-catalog/discover: validateSsrfUrl at line 5872; same block list                    |
| SSRF-03      | SATISFIED | CapabilityRegistry /execute: validateSsrfUrl at line 556 for absolute URLs                   |
| HTTP-01      | SATISFIED | helmet() at line 350; X-Content-Type-Options, X-Frame-Options, HSTS set by default           |
| HTTP-02      | SATISFIED | cors() with ALLOWED_ORIGINS function-based allowlist; no wildcard * anywhere in server.js    |
| HTTP-03      | SATISFIED | authLimiter(5/min), llmLimiter(20/min), crudLimiter(100/min) — all wired to their routes     |
| HTTP-04      | SATISFIED | express.json({limit:'100kb'}) global; express.json({limit:'2mb'}) on knowledge-base endpoint |

---

## Anti-Patterns Found

| File                                       | Line  | Pattern                        | Severity | Impact                  |
|--------------------------------------------|-------|--------------------------------|----------|-------------------------|
| None found in phase-modified files         | —     | —                              | —        | —                       |

Scanned all phase-modified files for: TODO/FIXME, placeholder content, empty returns, console.log-only implementations, stub handlers. No blockers or warnings found.

---

## Human Verification Required

### 1. SSRF block at runtime

**Test:** Start the stack locally or on VPS. POST to `/api/test-connection` with body `{"url": "http://10.0.0.1"}`.
**Expected:** HTTP 400 JSON response `{"message": "Target IP is in a blocked range: private"}`. No outbound connection is attempted.
**Why human:** Code wiring is confirmed. The DNS resolution path (for hostnames, not literal IPs) involves an actual `dns.promises.lookup` call that behaves differently in Docker networks vs. local dev. Structural analysis cannot substitute for a live smoke test.

### 2. Rate limiter 429 on login

**Test:** From a single IP, send 6 POST requests to `/auth/login` within 60 seconds (any body — even invalid credentials).
**Expected:** Requests 1-5 return 400 or 401 (depending on credentials). Request 6 returns HTTP 429 with `{"message": "Too many login attempts, please try again in 1 minute"}`.
**Why human:** express-rate-limit v8 defaults to 429 status — this is well-documented library behavior. However, confirming it works in the running container (not misconfigured, not behind a proxy that strips IP) requires a live test.

### 3. Production ALLOWED_ORIGINS on VPS

**Test:** SSH to VPS, check `/opt/context-server/.env` for `ALLOWED_ORIGINS`. Confirm it contains production origins (e.g., `https://governance.yourdomain.com,https://eoiw.yourdomain.com`).
**Expected:** Non-localhost production origins are present. Without this, `cors()` rejects all browser requests from production frontends (fails closed — secure but broken).
**Why human:** The docker-compose.yml only sets `http://localhost:3100,http://localhost:3200` (dev values). The SUMMARY explicitly documents that production origins must be set in the VPS `.env`. This file is not tracked in git and cannot be verified statically. The code mechanism is correct — only the operator configuration requires human confirmation.

---

## Summary

Phase 7 achieves its goal. All 10 must-haves are verified against the actual codebase:

**SSRF Prevention (SSRF-01, SSRF-02, SSRF-03):** Both `backend/src/lib/ssrf-validator.js` and `CapabilityRegistry/src/lib/ssrf-validator.js` are substantive 160-line implementations using `ipaddr.js` for RFC1918/loopback/link-local range checks and `dns.promises.lookup` for hostname-to-IP resolution. Both exports of `validateSsrfUrl` are imported and called in their respective services before any outbound fetch. The CapabilityRegistry `/execute` handler correctly exempts relative paths (which resolve to the server-controlled `EXECUTION_BASE_URL`) and validates all absolute endpoints.

**HTTP Security (HTTP-01 through HTTP-04):** `helmet()` is the first middleware registered (line 350), before CORS and routes, ensuring security headers are sent on every response. The `cors()` middleware uses a function-based allowlist driven by the `ALLOWED_ORIGINS` env var — no wildcard `*` exists anywhere in `server.js`. Three rate limiter instances (authLimiter, llmLimiter, crudLimiter) are each wired to their correct routes. Body size is capped globally at 100KB with a per-route 2MB override for knowledge-base document uploads.

**One operational item requires human confirmation:** The `ALLOWED_ORIGINS` env var in `docker-compose.yml` contains localhost values for local dev. Production VPS requires this to be set to real domain origins in `/opt/context-server/.env`. The code mechanism is correct and fails closed (empty env var = deny all browser origins), but the production value cannot be verified from the repository.

---

_Verified: 2026-03-02_
_Verifier: Claude (gsd-verifier)_
