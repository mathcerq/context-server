---
phase: 08-tool-hardening-data-protection
verified: 2026-03-02T13:53:18Z
status: passed
score: 7/7 must-haves verified
gaps: []
---

# Phase 8: Tool Hardening & Data Protection Verification Report

**Phase Goal:** Agentic tool inputs are constrained by format patterns, custom prompts cannot override safety guardrails, and sensitive data is hashed, redacted, and kept out of error responses
**Verified:** 2026-03-02T13:53:18Z
**Status:** passed
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|---------|
| 1 | Fuzzy-matching a capability key with score below 3, wrong domain, or DRAFT status returns no match | VERIFIED | `execute_capability.js:56` — `WHERE status = 'ACTIVE' ${domainFilter}`; `execute_capability.js:80` — `if (bestMatch && bestScore >= 3)` |
| 2 | Passing a malformed UUID as journey_id or session_id to a tool is rejected by AJV before handler runs | VERIFIED | `registry.js:56` — UUID pattern on `journey_id`; `executor.js:91-97` — AJV compile+validate before dispatch |
| 3 | A custom system_prompt cannot override safety guardrails — SAFETY_GUARDRAILS always appended | VERIFIED | `prompt-builder.js:47-49` — custom branch returns `mcpApp.system_prompt + SAFETY_GUARDRAILS`; line 110 — generated branch appends same constant |
| 4 | Refresh tokens stored in database are SHA-256 hashes, not plaintext UUIDs | VERIFIED | `server.js:6888-6893` — `hashRefreshToken(refreshToken)` used in INSERT; `server.js:2809-2811` — function uses `createHash('sha256')` |
| 5 | A 500 error response in production returns a generic message — error.message is not visible | VERIFIED | `server.js:53-56` — `safeError` returns `{}` when `NODE_ENV === 'production'`; spread into every 500 response |
| 6 | Cookies gi_session and gi_refresh include secure: true flag | VERIFIED | `login/route.ts:25,33` — both ACCESS_COOKIE and REFRESH_COOKIE set with `secure: true`; `logout/route.ts:20,21` and `refresh/route.ts:22,23,30` also confirmed |
| 7 | Tool call logs redact CPF, password, token, and other sensitive fields | VERIFIED | `execute_capability.js:10,16-27` — `SENSITIVE_FIELDS` array + `redactSensitive` function; `execute_capability.js:134` — applied before `console.log`; `server.js:4166` — applied in V2 agentic loop |

**Score:** 7/7 truths verified

---

## Required Artifacts

### Wave 1 Artifacts (08-01)

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `backend/src/tools/registry.js` | UUID pattern on journey_id, kebab-case pattern on capability_key | VERIFIED | 138 lines; `journey_id` pattern `^[0-9a-fA-F]{8}-...$` at line 56; `capability_key` pattern `^[a-z0-9][a-z0-9-]*[a-z0-9]$` at line 78 |
| `backend/src/tools/handlers/execute_capability.js` | ACTIVE-only filter, domain filter, score >= 3 threshold | VERIFIED | 168 lines; SQL filter `WHERE status = 'ACTIVE'` + conditional `${domainFilter}` at lines 55-58; `bestScore >= 3` check at line 80; `redactSensitive` at line 134 |
| `backend/src/tools/prompt-builder.js` | SAFETY_GUARDRAILS appended to all system prompts | VERIFIED | 111 lines; `SAFETY_GUARDRAILS` constant defined at lines 17-23; appended in custom-prompt branch (line 48) and generated-prompt branch (line 110) |
| `backend/src/tools/executor.js` | AJV validation wired between registry schemas and handler dispatch | VERIFIED | AJV imported at line 19; `_getValidator()` compiles schema at line 42; validation called at lines 91-97 before handler dispatch |

### Wave 2 Artifacts (08-02)

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `backend/src/server.js` | SHA-256 refresh token hashing, safeError helper, redactSensitive helper | VERIFIED | `createHash` imported at line 3; `safeError` at line 53; `redactSensitive` at line 63; `hashRefreshToken` at line 2809; used in login (6889), refresh (6943), logout (6982) |
| `backend/src/tools/handlers/execute_capability.js` | Redacted PII in tool execution log | VERIFIED | `SENSITIVE_FIELDS` at line 10; `redactSensitive` defined at lines 16-27; applied to `console.log` at line 134 |
| `EngMultiAgentMCP/app/api/auth/login/route.ts` | Secure cookie flag on gi_session and gi_refresh | VERIFIED | 43 lines; `secure: true` on ACCESS_COOKIE (line 25) and REFRESH_COOKIE (line 33) |
| `EngMultiAgentMCP/app/api/auth/refresh/route.ts` | Secure cookie flag on gi_session | VERIFIED | 40 lines; `secure: true` on ACCESS_COOKIE renewal (line 30) and on failure-path cookie clear (lines 22-23) |
| `EngMultiAgentMCP/app/api/auth/logout/route.ts` | Secure cookie flag on cookie deletion | VERIFIED | 23 lines; `secure: true` on both cookie deletions (lines 20-21) |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `executor.js` | `registry.js` | `getToolByName()` + AJV compile | WIRED | Schema retrieved at line 78, AJV validator compiled at line 42 using `schema.function.parameters` |
| `executor.js` | `handlers/execute_capability.js` | handler dispatch map | WIRED | Handler map entry at line 56; validated args passed to `executeCapability(args, context)` at line 101 |
| `execute_capability.js` | DB `capabilities` table | `pool.query` with `status='ACTIVE'` | WIRED | Pool query at line 55 with ACTIVE filter; domain filter applied conditionally |
| `server.js` login | `eoiw_sessions` INSERT | `hashRefreshToken()` before INSERT | WIRED | Line 6889 hashes token, line 6892 inserts hash via `$2` parameter |
| `server.js` refresh | `eoiw_sessions` SELECT | `hashRefreshToken()` before query | WIRED | Line 6943 hashes incoming token, line 6948 matches against stored hash |
| `prompt-builder.js` | SAFETY_GUARDRAILS | string concatenation on both paths | WIRED | Custom path: `+ SAFETY_GUARDRAILS` at line 48; generated path: `+ SAFETY_GUARDRAILS` at line 110 |
| `login/route.ts` | backend `/auth/login` | `fetch` + cookie set | WIRED | Upstream call at line 10; cookies set with `secure: true` at lines 23-37 |

---

## Requirements Coverage

| Requirement | Status | Evidence |
|-------------|--------|---------|
| TOOL-01: Fuzzy matching with score min, domain filter, ACTIVE-only | SATISFIED | `execute_capability.js:53-85` — all three constraints present and wired |
| TOOL-02: AJV UUID/key pattern constraints | SATISFIED | `registry.js:56,78` + `executor.js:91-97` — patterns defined and validated |
| TOOL-03: Custom system_prompt safety guardrails | SATISFIED | `prompt-builder.js:17-23,47-49,110` — guardrails constant + both code paths |
| DATA-01: SHA-256 refresh token hashing | SATISFIED | `server.js:2809-2811,6887-6893` — hash function defined and used in all auth operations |
| DATA-02: Production error sanitization | SATISFIED | `server.js:53-56` — `safeError` returns `{}` in production; spread into all 500 handlers |
| DATA-03: Secure cookie flags | SATISFIED | All three auth routes confirmed: login, refresh, logout |
| DATA-04: PII log redaction | SATISFIED | `execute_capability.js:10,16-27,134` + `server.js:4166` — redaction in handler and agentic loop |

---

## Anti-Patterns Found

| File | Pattern | Severity | Impact |
|------|---------|----------|--------|
| `server.js:53-56` | `safeError` only blocks when `NODE_ENV === 'production'` — requires env var to be set correctly in Docker | Warning | If `NODE_ENV` is missing or wrong in `.env`/docker-compose, error messages leak in production. This is a deployment concern, not a code defect. Comment at lines 50-52 documents this requirement. |

No blocker anti-patterns found. No TODO/placeholder stubs, no empty handlers.

---

## Human Verification Required

None. All requirements for this phase can be verified structurally. The `safeError` production dependency on `NODE_ENV` is a deployment config concern already documented in the code comment (lines 50-52 of server.js).

---

## Summary

Phase 8 achieved its goal in full. All seven observable truths are verified against the actual codebase:

**Wave 1 (Tool Hardening):**
- AJV validates tool args against JSON Schema patterns before any handler runs. The UUID pattern on `journey_id` (`^[0-9a-fA-F]{8}-...$`) and kebab-case pattern on `capability_key` (`^[a-z0-9][a-z0-9-]*[a-z0-9]$`) are compiled by `executor.js` via `_getValidator()` and enforced before dispatch.
- Fuzzy matching is restricted to ACTIVE-only capabilities, domain-scoped (conditional SQL clause), and only substitutes when `bestScore >= 3`. A match scoring below threshold is logged but the original key is kept — no wrong capability silently executes.
- `SAFETY_GUARDRAILS` is a module-level constant in `prompt-builder.js` appended on both code paths (custom operator prompt and auto-generated prompt). There is no path that builds a system prompt without this block.

**Wave 2 (Data Protection):**
- Refresh tokens are hashed via `createHash('sha256')` before INSERT and before every SELECT/DELETE in all three auth endpoints (`/auth/login`, `/auth/refresh`, `/auth/logout`). The plaintext token only travels over the network; the database stores only the hash.
- `safeError` returns an empty object when `NODE_ENV === 'production'`, preventing `error.message` from appearing in 500 responses. It is spread into every error handler across the entire server.
- All three Next.js auth routes (`login`, `refresh`, `logout`) set `secure: true` on both session cookies.
- `redactSensitive` in `execute_capability.js` masks CPF, password, token, card, CVV, and related fields before `console.log`. The same function is applied in the V2 agentic loop at `server.js:4166`.

---

_Verified: 2026-03-02T13:53:18Z_
_Verifier: Claude (gsd-verifier)_
