# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-01)

**Core value:** Sistema seguro — endpoints autenticados, serviços isolados, inputs validados, dados protegidos.
**Current focus:** Milestone v1.1 Security Hardening — ALL PHASES COMPLETE.

## Current Position

Phase: 8 of 8 (Tool+Data hardening) — COMPLETE
Plan: 02 of 02 in current phase — COMPLETE
Status: Milestone v1.1 COMPLETE — all 8 phases executed
Last activity: 2026-03-02 — Completed 08-02-PLAN.md (SHA-256 refresh token hashing, safeError production error sanitization, secure cookie flags, PII redaction)

Progress: [██████████] 100%

## Performance Metrics

**Velocity:**
- v1.0 plans: 8 completed
- v1.1 plans: 7 completed (05-01, 06-01, 06-02, 07-01, 07-02, 08-01, 08-02)
- Total plans: 15
- v1.1 total execution time: ~25 min across 4 phases

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [v1.0 decisions preserved — see MILESTONES.md for full v1.0 context]
- [v1.1-init]: Full security hardening (all 7 categories) in this milestone — not incremental
- [v1.1-init]: Skip research — security audit already provides complete findings
- [v1.1-roadmap]: 4 phases (5-8): Network Isolation → Auth+Authz → SSRF+HTTP → Tool+Data
- [v1.1-roadmap]: Phase 6 groups all auth and authz together — role enforcement depends on JWT being established first
- [05-01]: Removed ports: from 8 internal services (4100-4500, 4700-4800, 5000); only 3100, 3200, 4600 exposed to host
- [05-01]: Docker DNS env vars (http://service:port) unaffected by host port removal — no env changes needed
- [06-01]: JWT_SECRET has no fallback — process.exit(1) forces explicit configuration in every environment
- [06-01]: SKIP_JWT_PREFIXES includes /api/v2/mcp-apps/ — V2 handlers do own hybrid auth (API key OR Bearer JWT)
- [06-01]: External proxy prefixes (/api/crm/, etc.) bypass JWT — called by capability-registry without user context
- [06-01]: EOIW ownership uses req.user.sub vs session.agent_id; ADMIN/SUPERVISOR/ops_lead bypass the check
- [06-01]: toolContext gains userRole/userId from req.user for downstream role enforcement
- [06-02]: JWT_SECRET_RAW -> JWT_SECRET: string narrowing pattern for TS strict mode compatibility
- [06-02]: requireSession() helper inlined in each API route file (not shared module -- 5 lines, 4 files)
- [06-02]: Middleware returns 401 JSON (not redirect) for unauthenticated /api/* requests
- [06-02]: fetchJourney(url, headers) -- headers injected via parameter to fix module-scope hardcoding in get_journey.js
- [07-01]: ipaddr.js chosen over ip package due to CVE-2023-42282 (SSRF bypass via octal/hex encoding)
- [07-01]: new URL().hostname returns [::1] with brackets for IPv6 literals -- must strip before ipaddr.parse()
- [07-01]: Relative URLs (starting with /) bypass SSRF validation in /execute -- resolve to server-controlled EXECUTION_BASE_URL
- [07-01]: SSRF validator fails closed on DNS error -- unresolvable hostnames return 400, not 200
- [07-02]: cors() allowlist not wildcard -- ALLOWED_ORIGINS env var; absent = deny all browser Origins (fails closed)
- [07-02]: No trust proxy -- backend has no reverse proxy; rate limiter counts by req.ip directly from socket
- [07-02]: helmet() defaults kept -- CSP headers harmless on pure JSON API server; no config overrides needed
- [07-02]: crudLimiter on /api/ prefix via app.use('/api/', crudLimiter) after requireJwt; llmLimiter (20/min) takes precedence over crudLimiter (100/min) on message endpoint
- [07-02]: express-rate-limit v8 uses `limit` field; standardHeaders: 'draft-7' for RateLimit-* headers
- [08-01]: UUID pattern uses [0-9a-fA-F] (case-insensitive) — RFC 4122 allows both cases; Postgres generates lowercase but some clients may send uppercase
- [08-01]: Domain filter in fuzzy match is conditional (only applied when domainCode non-null) — NULL comparison in SQL would match zero rows
- [08-01]: Fuzzy match score threshold = 3 — requires >=1 key-term match (2pts) + 1 display-name match (1pt), preventing single-term accidental redirects
- [08-01]: SAFETY_GUARDRAILS uses ID:b7f3a1c2 tag — prevents social-engineering of the separator by operators with malicious system_prompt
- [08-02]: Existing plaintext sessions invalidated on deploy — forces re-login, acceptable for a security fix
- [08-02]: safeError() uses NODE_ENV=production gate — Docker must set this env var; defaults to development behavior if absent (does NOT fail closed)
- [08-02]: redactSensitive() duplicated in server.js and execute_capability.js — avoids import complexity in monolithic server.js
- [08-02]: NODE_ENV=production must be added to /opt/context-server/.env on VPS for safeError() protection to take effect

### Key Artifacts from v1.0

- `backend/src/tools/loop.js` — agenticLoop + sanitizeToolResult
- `backend/src/tools/registry.js` — 6 tool schemas
- `backend/src/tools/executor.js` — AJV validation + dispatch
- `backend/src/tools/prompt-builder.js` — dynamic system prompt
- `backend/src/tools/handlers/*.js` — 6 tool handler implementations
- `backend/src/server.js` — V2 handler with USE_TOOL_LOOP flag (~6800 lines)
- `backend/test/*.test.js` — regression tests (node:test)

### Pending Todos

None.

### Blockers/Concerns

- [VPS-deploy]: Backend will refuse to start unless JWT_SECRET is set in /opt/context-server/.env on VPS
- [VPS-deploy]: Next.js (eng-multi-agent-mcp) also requires JWT_SECRET in /opt/context-server/.env on VPS (added by 06-02)
- [VPS-deploy]: ALLOWED_ORIGINS must be set in /opt/context-server/.env on VPS with production origins (added by 07-02); without it, cors() denies ALL browser requests and both UIs break
- [VPS-deploy]: NODE_ENV=production must be set in /opt/context-server/.env on VPS (added by 08-02); without it, safeError() will leak error.message in production responses
- [VPS-cleanup]: PM2 eoiw process still running on VPS (port 3200) — conflicts with Docker container on redeploy; should be permanently removed
- [Next.js-CVE]: CVE-2025-29927 (x-middleware-subrequest bypass) still present on Next.js 14.2.15 -- middleware is defense-in-depth only; real gate is backend requireJwt; upgrade to 14.2.25+ deferred

## Session Continuity

Last session: 2026-03-02T13:50:13Z
Stopped at: Completed 08-02-PLAN.md — SHA-256 refresh token hashing (DATA-01), safeError production error sanitization (DATA-02), secure cookie flags (DATA-03), PII redaction (DATA-04)
Resume file: None
