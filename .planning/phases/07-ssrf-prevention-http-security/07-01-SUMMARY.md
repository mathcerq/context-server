---
phase: 07-ssrf-prevention-http-security
plan: 01
subsystem: api
tags: [ssrf, security, ipaddr.js, dns-validation, express, capability-registry]

# Dependency graph
requires:
  - phase: 05-network-isolation
    provides: "Docker network isolation — internal services unreachable from host; port exposure minimized"
  - phase: 06-auth-authz
    provides: "JWT authentication on all API endpoints — validateSsrfUrl runs inside authenticated context"
provides:
  - "validateSsrfUrl async utility in backend/src/lib/ssrf-validator.js"
  - "validateSsrfUrl async utility in CapabilityRegistry/src/lib/ssrf-validator.js (identical copy)"
  - "SSRF guard on /api/test-connection — blocks private IPs, Docker hostnames, metadata endpoints"
  - "SSRF guard on /api/api-catalog/discover — same block list"
  - "SSRF guard on CapabilityRegistry /execute — blocks absolute URLs to private IPs; relative URLs allowed"
affects:
  - 07-02-http-security (helmet, cors, rate-limit plan — consumes same server.js)
  - 08-tool-data-security (tool handler input validation)

# Tech tracking
tech-stack:
  added:
    - "ipaddr.js ^2.3.0 (backend)"
    - "ipaddr.js ^2.3.0 (CapabilityRegistry)"
  patterns:
    - "SSRF prevention: ipaddr.js range check + dns.promises.lookup (fail closed)"
    - "IPv6 literal bracket stripping from URL.hostname before ipaddr.js parsing"
    - "Hostname blocklist pre-DNS for Docker service names (performance + defense-in-depth)"
    - "Error pattern: Object.assign(new Error(msg), { status: 400 }) for HTTP-aware errors"
    - "Relative URL bypass: /endpoint skips SSRF validation (resolves to EXECUTION_BASE_URL)"

key-files:
  created:
    - "backend/src/lib/ssrf-validator.js"
    - "CapabilityRegistry/src/lib/ssrf-validator.js"
  modified:
    - "backend/src/server.js (import + 2 validation call sites)"
    - "CapabilityRegistry/src/routes/index.js (import + 1 validation call site)"
    - "backend/package.json (ipaddr.js dependency)"
    - "CapabilityRegistry/package.json (ipaddr.js dependency)"

key-decisions:
  - "IPv6 literal bracket stripping: new URL().hostname returns [::1] with brackets; strip before ipaddr.parse()"
  - "Relative URL bypass in /execute: endpoints starting with / resolve to server-controlled EXECUTION_BASE_URL — safe to skip SSRF check"
  - "Fail closed on DNS error: if hostname cannot be resolved, block the request rather than allow it"
  - "Both services get identical ssrf-validator.js copies — no shared volume between Docker containers"
  - "ipaddr.js chosen over ip package due to CVE-2023-42282 (SSRF bypass via octal/hex encoding)"

patterns-established:
  - "SSRF guard pattern: validate before any outbound fetch, use ipaddr.js for IP range checks + dns.promises.lookup for hostname resolution"
  - "Error propagation: throw Object.assign(new Error(msg), { status: N }) in utility; catch in handler with e.status || 400"

# Metrics
duration: 8min
completed: 2026-03-02
---

# Phase 7 Plan 01: SSRF Prevention Summary

**SSRF URL validator using ipaddr.js + dns.promises.lookup guards three outbound-fetch endpoints against private IP, Docker hostname, and cloud metadata attacks**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-03-02T00:00:00Z
- **Completed:** 2026-03-02T00:08:00Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- Created `validateSsrfUrl()` utility in both services — blocks RFC1918 private ranges, loopback (127.x/::1), link-local (169.254.x), IPv6 loopback, all Docker container hostnames, non-HTTP protocols
- Applied SSRF guard to `/api/test-connection` and `/api/api-catalog/discover` in backend — both return 400 before any fetch attempt for blocked URLs
- Applied SSRF guard to CapabilityRegistry `/execute` for absolute endpoint URLs — relative paths (resolving to EXECUTION_BASE_URL) remain unvalidated (safe: server-controlled)

## Task Commits

Each task was committed atomically:

1. **Task 1: Create ssrf-validator.js and install ipaddr.js in both services** - `a805761` (feat)
2. **Task 2: Apply SSRF validation to /api/test-connection, /api/api-catalog/discover, and CapabilityRegistry /execute** - `cac18fa` (feat)

**Plan metadata:** (docs commit follows)

## Files Created/Modified

- `backend/src/lib/ssrf-validator.js` - validateSsrfUrl() async function; blocks private IPs, loopback, Docker hostnames, non-HTTP protocols
- `CapabilityRegistry/src/lib/ssrf-validator.js` - Identical copy; CapabilityRegistry is a separate Docker container with no shared volume
- `backend/src/server.js` - Added import; SSRF guard in /api/test-connection and /api/api-catalog/discover
- `CapabilityRegistry/src/routes/index.js` - Added import; SSRF guard in /execute for absolute endpoint URLs
- `backend/package.json` - Added ipaddr.js ^2.3.0 dependency
- `CapabilityRegistry/package.json` - Added ipaddr.js ^2.3.0 dependency

## Decisions Made

- **IPv6 literal brackets:** `new URL('http://[::1]').hostname` returns `[::1]` (with brackets) in Node.js. ipaddr.js cannot parse that directly. Solution: strip brackets with `rawHostname.startsWith('[') && rawHostname.endsWith(']')` before calling `ipaddr.isValid()`. Verified that `::1` is then correctly identified as `loopback` range.
- **Relative URL bypass in /execute:** Endpoints starting with `/` resolve to `EXECUTION_BASE_URL` (a server env var, e.g., `http://backend:4000`). These are not user-controlled — skipping SSRF validation for them is intentional and safe.
- **Fail closed on DNS error:** If `dns.promises.lookup` fails for any reason, the request is rejected with 400 "Cannot resolve hostname". Better to block an unresolvable hostname than to allow a potentially dangerous one.
- **ipaddr.js over ip package:** The `ip` npm package has CVE-2023-42282 — SSRF bypass via octal/hex IP encoding. ipaddr.js handles all alternative IP representations correctly.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed IPv6 literal bracket stripping**
- **Found during:** Task 1 verification (testing `http://[::1]`)
- **Issue:** `new URL('http://[::1]').hostname` returns `[::1]` (with brackets), but `ipaddr.isValid('[::1]')` returns false. The validator was falling through to DNS resolution and blocking via "Cannot resolve hostname" instead of the correct "Target IP is in a blocked range: loopback" message.
- **Fix:** Added bracket stripping: `rawHostname.startsWith('[') && rawHostname.endsWith(']') ? rawHostname.slice(1, -1) : rawHostname` before ipaddr.js calls
- **Files modified:** `backend/src/lib/ssrf-validator.js`, `CapabilityRegistry/src/lib/ssrf-validator.js`
- **Verification:** `http://[::1]` now blocks with "Target IP is in a blocked range: loopback" (correct path); all other test cases still pass
- **Committed in:** a805761 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 — Bug in IPv6 literal handling)
**Impact on plan:** Fix was necessary for correct security behavior — IPv6 loopback was technically blocked but via wrong code path with incorrect error message. No scope creep.

## Issues Encountered

None beyond the IPv6 bracket stripping bug documented above.

## User Setup Required

None — no external service configuration required. ipaddr.js is a pure npm package with no external dependencies.

## Next Phase Readiness

- SSRF-01, SSRF-02, SSRF-03 findings from security audit are fully remediated
- Ready for Phase 07-02: HTTP security headers (helmet), CORS allowlist, rate limiting, body size limits
- No blockers

---
*Phase: 07-ssrf-prevention-http-security*
*Completed: 2026-03-02*
