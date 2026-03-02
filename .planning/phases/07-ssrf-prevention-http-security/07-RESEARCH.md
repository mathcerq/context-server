# Phase 7: SSRF Prevention & HTTP Security - Research

**Researched:** 2026-03-02
**Domain:** Express.js HTTP security hardening — SSRF prevention, security headers, CORS, rate limiting, body size limits
**Confidence:** HIGH (primary libraries verified via official docs and GitHub; codebase inspected directly)

---

## Summary

This phase hardens the Express backend (backend/src/server.js, ~6800 lines) and the CapabilityRegistry microservice (CapabilityRegistry/src/server.js) against two distinct attack classes: server-side request forgery (SSRF) and inadequate HTTP security defaults. Neither service currently has helmet, cors package, or express-rate-limit installed — all must be added. The backend's CORS is hand-rolled with wildcard `Access-Control-Allow-Origin: *` inline in multiple places. There is no rate limiting anywhere. The express.json() call has no body size limit. The CapabilityRegistry /execute endpoint makes outbound HTTP calls to URLs stored in `execution_config_json.endpoint` with no URL validation.

The standard approach for each problem is a well-known npm package. For SSRF, there is no single production-ready npm package to recommend — the approach is a custom validator function using `ipaddr.js` (for CIDR/range matching) combined with `dns.promises.lookup` (to resolve hostnames before blocking). This pattern is recommended by OWASP and verified by multiple sources. For HTTP headers, `helmet@8.1.0` is the standard. For CORS, the existing `cors` npm package (2.8.5) should be installed and configured with an explicit origin allowlist. For rate limiting, `express-rate-limit@8.2.1` is the standard.

**Primary recommendation:** Install four packages (helmet, cors, express-rate-limit, ipaddr.js), write one shared SSRF validator utility, apply middleware in server.js setup block and CapabilityRegistry server.js, and replace the hand-rolled wildcard CORS with a proper origin function.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| helmet | 8.1.0 | Sets 13 security headers in one call | De facto Express security middleware; 2M+ weekly downloads; official Express recommendation |
| cors | 2.8.5 | CORS middleware with allowlist function | Official Express middleware; handles preflight, credentials, and origin validation correctly |
| express-rate-limit | 8.2.1 | Per-endpoint rate limiting by IP | Standard rate-limiter for Express; no external store needed for this workload |
| ipaddr.js | 2.x | IP address parsing and CIDR range matching | Handles IPv4, IPv6, IPv4-mapped IPv6, and named ranges; safer than the `ip` package (CVE-2023-42282) |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| dns (built-in Node.js) | built-in | Resolve hostnames to IPs before SSRF check | Required to catch SSRF via hostname (e.g., `http://backend:4000`); use `dns.promises.lookup` |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| ipaddr.js | `ip` package | `ip` has CVE-2023-42282 (SSRF bypass via alternate IP encoding); ipaddr.js is safer |
| ipaddr.js | ssrf-req-filter | ssrf-req-filter works with node-fetch agents, not native fetch; backend uses native fetch |
| ipaddr.js | nossrf | nossrf only checks DNS Comment field — misses IPs resolving to 127.0.0.1 (verified bypass) |
| express-rate-limit in-memory | Redis store | In-memory is fine for single-instance Docker; add Redis store only if running multiple replicas |
| cors package | hand-rolled headers | Hand-rolled misses preflight cases, credential handling, and varies response per-call; cors handles all |

**Installation — backend:**
```bash
npm install helmet cors express-rate-limit ipaddr.js
```

**Installation — CapabilityRegistry:**
```bash
npm install ipaddr.js
```
(CapabilityRegistry needs only the SSRF validator — no helmet/rate-limit/cors needed as it's an internal service not exposed on host ports)

---

## Architecture Patterns

### Recommended Project Structure

The changes touch existing files, not new directories:

```
backend/
├── src/
│   ├── lib/
│   │   └── ssrf-validator.js   # NEW: shared URL validation utility
│   └── server.js               # MODIFIED: add helmet, cors, rate-limit, body limit
CapabilityRegistry/
└── src/
    ├── lib/
    │   └── ssrf-validator.js   # NEW: copy/symlink of same utility
    └── routes/index.js         # MODIFIED: validate endpoint before fetch in /execute
```

The SSRF validator is a plain module, not middleware. Import it where outbound fetch calls happen.

### Pattern 1: Helmet Middleware Setup

**What:** Apply helmet() early in the middleware stack, before route handlers.
**When to use:** Unconditionally on every Express app.

```javascript
// Source: https://helmetjs.github.io/
import helmet from 'helmet';

// Default config sets 13 headers including:
// X-Content-Type-Options: nosniff
// X-Frame-Options: SAMEORIGIN
// Strict-Transport-Security: max-age=31536000; includeSubDomains
// Cross-Origin-Resource-Policy: same-origin
// Referrer-Policy: no-referrer
// Content-Security-Policy: (default policy)
app.use(helmet());

// If CSP breaks the Next.js frontend proxying through this backend:
// Disable only CSP, keep everything else
app.use(helmet({
  contentSecurityPolicy: false,  // Only if CSP causes breakage in this API-only service
}));
```

**Note on this codebase:** backend/src/server.js is a pure API — no HTML served. CSP default directives are designed for browsers. Keeping the default is safe; the CSP headers will be ignored by API clients. Only disable if a browser-based UI makes requests directly and CSP blocks it.

### Pattern 2: CORS with Origin Allowlist

**What:** Replace the current hand-rolled `Access-Control-Allow-Origin: *` with a proper allowlist.
**When to use:** All endpoints accessed from browsers.

```javascript
// Source: https://expressjs.com/en/resources/middleware/cors.html
import cors from 'cors';

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

const corsOptions = {
  origin: function (origin, callback) {
    // Allow same-origin requests (no Origin header — server-to-server, curl, health checks)
    if (!origin) return callback(null, true);
    if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
};

app.use(cors(corsOptions));

// Remove the existing hand-rolled OPTIONS handlers and setCorsIfApiKey() calls
// after cors() middleware is in place
```

**Env var format:** `ALLOWED_ORIGINS=http://localhost:3100,https://console.example.com`

The v2 API endpoints (accessed via API keys from external domains like EOIW) need the `x-api-key` header allowed. The current hand-rolled code already allows it — preserve that in `allowedHeaders`.

### Pattern 3: Rate Limiting per Endpoint Group

**What:** Apply different rate limits to different endpoint categories.
**When to use:** Any Express app with authentication or LLM endpoints.

```javascript
// Source: https://express-rate-limit.mintlify.app/reference/configuration
import { rateLimit } from 'express-rate-limit';

// Auth endpoints: 5 requests per minute per IP
const authLimiter = rateLimit({
  windowMs: 60 * 1000,        // 1 minute
  limit: 5,                   // max 5 per window
  standardHeaders: 'draft-7', // Modern RateLimit headers
  legacyHeaders: false,
  message: { message: 'Too many login attempts, please try again in 1 minute' },
});

// LLM/message endpoints: 20 requests per minute per IP
const llmLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Rate limit exceeded for message endpoint' },
});

// General CRUD endpoints: 100 requests per minute per IP
const crudLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

// Apply per endpoint
app.post('/auth/login', authLimiter, authHandler);
app.post('/api/v2/message', llmLimiter, messageHandler);
// For many CRUD routes: apply crudLimiter globally after auth middleware
```

**Trust proxy configuration (CRITICAL for Docker):** The backend is behind no reverse proxy according to docker-compose.yml (port 4600:4000 exposed directly). Do NOT set `app.set('trust proxy', 1)` unless a reverse proxy (nginx) sits in front. Without trust proxy, express-rate-limit uses `req.socket.remoteAddress` — correct behavior in this setup. If a proxy is added later, this setting must be revisited.

### Pattern 4: Body Size Limits

**What:** Add explicit limit to express.json() to prevent oversized request bodies.
**When to use:** All Express apps.

```javascript
// Replace current: app.use(express.json());
// With:
app.use(express.json({ limit: '100kb' }));

// For the knowledge-base upload endpoint only, override locally:
app.post('/api/knowledge-bases/:kbId/documents',
  express.json({ limit: '2mb' }),
  kbHandler
);
```

**Current state:** `app.use(express.json())` has no limit (defaults to Node.js stream limit, effectively unlimited). The CapabilityRegistry already has `express.json({ limit: '2mb' })` which is higher than needed for most of its endpoints but acceptable.

### Pattern 5: SSRF Validator Utility

**What:** A function that validates a user-provided URL before the server makes an outbound fetch.
**When to use:** Any endpoint that accepts a URL and fetches it (`/api/test-connection`, `/api/api-catalog/discover`, CapabilityRegistry `/execute`).

```javascript
// Source: OWASP SSRF Prevention, ipaddr.js docs, multiple verified sources
// File: backend/src/lib/ssrf-validator.js

import ipaddr from 'ipaddr.js';
import dns from 'dns';
const { lookup } = dns.promises;

// Private/reserved IP ranges — blocked ranges from ipaddr.js range() API
const BLOCKED_RANGES = new Set([
  'private',
  'loopback',
  'linkLocal',
  'uniqueLocal',  // IPv6 unique local (fc00::/7)
  'ipv4Mapped',   // IPv6-mapped IPv4 that resolves to private — checked after unwrapping
  'unspecified',
  'multicast',
  'reserved',
  'broadcast',
]);

// Known Docker internal hostnames (services in this compose network)
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'backend',
  'bff',
  'orchestrator',
  'capability-registry',
  'resource-registry',
  'journey-designer',
  'ui-component-registry',
  'ops-mock',
  'whisper',
  'db',
  'buddy-backend',
  'buddy-bff',
  'buddy-orchestrator',
  'buddy-capability-registry',
  'buddy-resource-registry',
  'buddy-journey-designer',
  'buddy-ui-component-registry',
  'buddy-ops-mock',
  'buddy-whisper',
  'buddy-db',
]);

export async function validateSsrfUrl(rawUrl) {
  // 1. Parse and validate URL structure
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error('Invalid URL format'), { status: 400 });
  }

  // 2. Protocol allowlist — only http and https
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw Object.assign(
      new Error(`Protocol not allowed: ${parsed.protocol}`),
      { status: 400 }
    );
  }

  const hostname = parsed.hostname.toLowerCase();

  // 3. Block known internal Docker hostnames before DNS resolution
  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw Object.assign(
      new Error(`Internal hostname not allowed: ${hostname}`),
      { status: 400 }
    );
  }

  // 4. If hostname is a literal IP, validate it directly (no DNS needed)
  try {
    const addr = ipaddr.parse(hostname);
    checkIpRange(addr);
  } catch (e) {
    if (e.status) throw e; // Re-throw our own validation errors
    // Not a literal IP — proceed to DNS resolution
  }

  // 5. DNS resolution — check what the hostname resolves to
  // This catches: custom domains that resolve to 127.0.0.1, localtest.me, etc.
  try {
    const { address } = await lookup(hostname);
    const resolved = ipaddr.parse(address);

    // Handle IPv4-mapped IPv6 (::ffff:192.168.1.1)
    const normalized = resolved.kind() === 'ipv6' && resolved.isIPv4MappedAddress()
      ? resolved.toIPv4Address()
      : resolved;

    checkIpRange(normalized);
  } catch (e) {
    if (e.status) throw e;
    // DNS failure — block the request (fail closed)
    throw Object.assign(
      new Error(`Cannot resolve hostname: ${hostname}`),
      { status: 400 }
    );
  }

  return parsed; // Return parsed URL for callers to use the normalized form
}

function checkIpRange(addr) {
  const range = addr.range();
  if (BLOCKED_RANGES.has(range)) {
    throw Object.assign(
      new Error(`Target IP is in a blocked range: ${range}`),
      { status: 400 }
    );
  }

  // Extra check: AWS/GCP metadata endpoint (169.254.169.254)
  const ipStr = addr.toString();
  if (ipStr === '169.254.169.254') {
    throw Object.assign(
      new Error('Cloud metadata endpoint not allowed'),
      { status: 400 }
    );
  }
}
```

**How to integrate in /api/test-connection:**
```javascript
app.post('/api/test-connection', async (req, res) => {
  const { url, method = 'GET', authType, authRef, resourceType, connection } = req.body;
  if (!url) return res.status(400).json({ message: 'url is required' });

  // NEW: SSRF validation before any fetch
  try {
    await validateSsrfUrl(url);
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }

  // ... existing fetch logic unchanged ...
});
```

**How to integrate in CapabilityRegistry /execute:**
```javascript
// In CapabilityRegistry/src/routes/index.js, inside the HTTP execution block:
if (row.execution_type.toUpperCase() === 'HTTP') {
  let endpoint = row.execution_config_json?.endpoint;
  if (!endpoint) throw new Error('execution_config_json.endpoint is required');

  // NEW: validate before fetch — blocks private IPs in capability configs
  await validateSsrfUrl(endpoint);

  // ... existing interpolation and fetch logic ...
}
```

### Anti-Patterns to Avoid

- **Regex-only IP validation:** Regex cannot safely parse all IP representations (hex, octal, IPv6-mapped IPv4, URL-encoded). Always use ipaddr.js + DNS resolution.
- **Wildcard CORS (`*`):** The current `setCorsIfApiKey()` sets `*` for API-key requests. This is intentional for EOIW client access — keep EOIW's origin in the allowlist instead.
- **Global rate limiter only:** Applying one rate limiter to all endpoints is too permissive for login and too restrictive for CRUD. Use per-endpoint limiters.
- **Trust proxy without proxy:** Setting `app.set('trust proxy', true)` when there's no reverse proxy allows `X-Forwarded-For` spoofing — attackers can bypass per-IP rate limits.
- **Body limit on json() global but not on large-payload routes:** The pattern is: tight global limit (100kb), explicit higher limit on specific routes that need it (knowledge-base upload: 2mb).

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Security headers | Custom `res.setHeader()` calls for each header | `helmet` | Helmet handles 13 headers, correct values, interop with future Express versions |
| CORS preflight | Manual OPTIONS handlers | `cors` npm package | Handles all cases: preflight, credentials, Vary headers, per-origin responses |
| Rate limiting | In-memory counter per IP with setInterval cleanup | `express-rate-limit` | Memory leak risk, no sliding window, no standard headers (RateLimit-*), no built-in skip/skip logic |
| SSRF IP check via regex | `/^10\./` type checks | `ipaddr.js` + `dns.promises.lookup` | Regex misses octal (0177.0.0.1), hex (0x7f000001), IPv6-mapped IPv4 (::ffff:10.0.0.1) |

**Key insight:** The SSRF domain is where hand-rolling is most dangerous. Real SSRF bypasses exploit URL encoding, alternate IP notations, and DNS rebinding — all of which a simple regex misses but ipaddr.js + DNS resolution catches.

---

## Common Pitfalls

### Pitfall 1: DNS Rebinding Attack Window

**What goes wrong:** The SSRF validator resolves the hostname, checks the IP, then the actual fetch call does another DNS lookup. Between validation and fetch, a DNS rebinding attack can change the resolution from a safe IP to `127.0.0.1`.
**Why it happens:** Two separate network calls = two separate DNS lookups.
**How to avoid:** Accept the race condition risk (DNS rebinding requires attacker control of a DNS server with very short TTL). For this codebase, the Docker network topology means internal services use fixed Docker DNS — the real risk is external services resolving to private IPs, not rebinding. Mitigation: short connect timeouts (already present) and the Docker network isolation itself.
**Warning signs:** If requirements escalate to "no DNS rebinding tolerance," the solution is a custom HTTPS agent that validates the connected socket IP post-connection.

### Pitfall 2: CORS Wildcard for API-Key Endpoints Breaking EOIW

**What goes wrong:** The current code sets `Access-Control-Allow-Origin: *` for requests with API keys in `setCorsIfApiKey()`. If helmet or cors() middleware is added and overrides these headers, the EOIW frontend (running at port 3200) will get CORS errors.
**Why it happens:** Middleware ordering — cors() applied globally before per-endpoint setCorsIfApiKey() would override the wildcard. Also, helmet sets `Cross-Origin-Resource-Policy: same-origin` which conflicts with wildcard CORS.
**How to avoid:**
1. Add the EOIW origin (e.g., `http://localhost:3200`, production URL) to the ALLOWED_ORIGINS allowlist.
2. Remove the hand-rolled `setCorsIfApiKey()` calls — the cors() middleware handles all cases correctly.
3. For helmet, configure `crossOriginResourcePolicy: { policy: 'cross-origin' }` if the EOIW frontend loads resources from this backend directly.
**Warning signs:** Browser console shows `CORS policy: No 'Access-Control-Allow-Origin'` for EOIW after adding cors() middleware.

### Pitfall 3: Rate Limiter IP Spoofing Without Trust Proxy

**What goes wrong:** If `app.set('trust proxy', 1)` is set without an actual reverse proxy, attackers can send `X-Forwarded-For: 1.2.3.4` to appear as a different IP and bypass per-IP rate limits.
**Why it happens:** Express uses X-Forwarded-For when trust proxy is set.
**How to avoid:** Do NOT set trust proxy. The backend is exposed directly (docker port 4600:4000) with no nginx in front. express-rate-limit v8 throws a validation error if X-Forwarded-For is present without trust proxy — this is the correct behavior, not a bug.
**Warning signs:** `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` in logs — means a proxy was added without updating trust proxy config.

### Pitfall 4: Helmet CSP Blocking API Responses in Browser Context

**What goes wrong:** Helmet's default Content-Security-Policy includes `default-src 'self'`. If the Governance Console frontend (port 3100) makes direct API calls to the backend (port 4600), the CSP on backend responses won't affect the console — CSP is a browser instruction on which resources the page can load, not on API responses. This is a non-issue for a pure API server.
**Why it happens:** Confusion between "CSP on API response" vs "CSP on HTML page."
**How to avoid:** Keep the default CSP — it has no effect on API clients. Only disable if debugging shows it causes issues.
**Warning signs:** None expected. CSP on JSON API responses is irrelevant.

### Pitfall 5: IPv6 Literal URL Bypass

**What goes wrong:** A user submits `http://[::1]/admin` (IPv6 loopback) and the validator only checks for `127.0.0.1`.
**Why it happens:** URL spec allows IPv6 literals in brackets. `hostname` from `new URL(...)` strips the brackets and returns `::1`.
**How to avoid:** `ipaddr.parse('::1').range()` returns `'loopback'` — the validator catches it if `loopback` is in BLOCKED_RANGES.
**Warning signs:** None if using ipaddr.js correctly.

### Pitfall 6: Internal Docker Hostnames Bypassing IP Check

**What goes wrong:** `http://backend:4000/internal-admin` passes the IP check because `backend` resolves via Docker DNS to a container IP in the `172.x.x.x` range — which IS in the private range and IS blocked by the validator. However, this adds latency. The more efficient path is the hostname blocklist check before DNS resolution.
**Why it happens:** Docker container IPs are in `172.16.0.0/12` (private) which ipaddr.js identifies as `private` range.
**How to avoid:** The BLOCKED_HOSTNAMES set in the validator is the first-pass check. Both checks (hostname + IP range) provide defense in depth.
**Warning signs:** If Docker network is changed to a custom bridge with different subnet, verify private range still covers it.

---

## Code Examples

### Applying All Middleware in server.js (Recommended Order)

```javascript
// Source: helmetjs.github.io, expressjs.com/en/resources/middleware/cors.html
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';

// 1. Security headers — first
app.use(helmet());

// 2. CORS — second (needs to come before routes)
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',').map(o => o.trim()).filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
}));

// 3. Body size limit — before JSON parsing
app.use(express.json({ limit: '100kb' }));

// 4. Rate limiters — applied per route, not globally
// (see Pattern 3 above)
```

### express-rate-limit with Message Object

```javascript
// Source: https://github.com/express-rate-limit/express-rate-limit
const authLimiter = rateLimit({
  windowMs: 60 * 1000,  // 1 minute
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Return JSON (not string) to match the backend's response format
  message: { message: 'Too many login attempts, please try again in 1 minute' },
});

app.post('/auth/login', authLimiter, async (req, res) => { /* ... */ });
```

### Using ipaddr.js for Range Check

```javascript
// Source: https://github.com/whitequark/ipaddr.js
import ipaddr from 'ipaddr.js';

const addr = ipaddr.parse('192.168.1.1');
addr.range(); // returns 'private'

const loopback = ipaddr.parse('127.0.0.1');
loopback.range(); // returns 'loopback'

const linkLocal = ipaddr.parse('169.254.0.1');
linkLocal.range(); // returns 'linkLocal'

// IPv6 mapped IPv4
const mapped = ipaddr.parse('::ffff:10.0.0.1');
mapped.isIPv4MappedAddress(); // true
mapped.toIPv4Address().range(); // 'private'
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `ip` package for SSRF checks | `ipaddr.js` (safer) | CVE-2023-42282 disclosed 2023 | `ip` package has bypass via octal/hex encoding; ipaddr.js does not |
| helmet v7 (180-day HSTS) | helmet v8 (365-day HSTS, Node 18+) | 2024-09-28 | HSTS maxAge increased; Node 16/17 dropped |
| express-rate-limit `max` option | `limit` option (v7+) | express-rate-limit v7 | `max` is deprecated; use `limit` |
| CORS `whitelist` terminology | `allowlist` terminology | Industry-wide 2021+ | Semantic change only; API unchanged |

**Deprecated/outdated:**
- `express-rate-limit` option `max`: Replaced by `limit` in v7. The v8 docs only show `limit`.
- `ip` npm package for IP range checking: Has known CVE. Do not use for SSRF validation.
- Hand-rolled CORS headers: Current pattern in this codebase (`res.setHeader('Access-Control-Allow-Origin', '*')`) must be replaced.

---

## Open Questions

1. **ALLOWED_ORIGINS value for production**
   - What we know: The Governance Console runs at port 3100 (eng-multi-agent-mcp), EOIW at port 3200. Production domain is unknown.
   - What's unclear: The exact production URLs — are they behind a domain or accessed via VPS IP and ports directly?
   - Recommendation: Configure via env var `ALLOWED_ORIGINS`. Planner should include a task to document required origins in .env.example. Default empty string means the cors() function will allow no origins — this WILL break the UI in production if not set.

2. **CapabilityRegistry ALLOWED_ORIGINS**
   - What we know: CapabilityRegistry has no port exposed on the host (no ports: mapping in docker-compose.yml). It's internal only — no browser CORS needed.
   - What's unclear: Nothing — this is confirmed: CapabilityRegistry does NOT need cors() middleware. Only SSRF validation in /execute is required.
   - Recommendation: Do not add helmet or cors to CapabilityRegistry. Only add ipaddr.js + SSRF validator.

3. **DNS rebinding mitigation depth**
   - What we know: The DNS resolution approach has a race condition window (validate-then-fetch).
   - What's unclear: Whether this is acceptable risk given the requirements (SSRF-01, SSRF-02, SSRF-03 only specify validation, not DNS rebinding).
   - Recommendation: The validator with ipaddr.js + dns.promises.lookup satisfies the stated requirements. DNS rebinding is an advanced attack; document the limitation in code comments.

---

## Sources

### Primary (HIGH confidence)
- helmetjs.github.io — Official Helmet.js docs; 13 default headers confirmed
- github.com/helmetjs/helmet CHANGELOG.md — v8.1.0 confirmed as latest (March 2025)
- expressjs.com/en/resources/middleware/cors.html — Official cors middleware docs; origin function pattern confirmed
- github.com/express-rate-limit/express-rate-limit — v8.2.1 confirmed; `limit`, `windowMs`, `standardHeaders` options confirmed
- github.com/whitequark/ipaddr.js — `range()` return values confirmed via TypeScript types; IPv4-mapped IPv6 API confirmed
- owasp.org SSRF Prevention in Node.js — 6-step prevention approach confirmed; bypass techniques documented
- cheatsheetseries.owasp.org SSRF Cheat Sheet — Private IP ranges for blocklist confirmed (RFC1918, loopback, link-local, metadata)
- Codebase inspection of backend/src/server.js — Current CORS pattern (wildcard), express.json() (no limit), no rate limiting, no helmet confirmed
- Codebase inspection of CapabilityRegistry/src/routes/index.js — /execute endpoint makes fetch to user-controlled URL without validation confirmed

### Secondary (MEDIUM confidence)
- WebSearch: express-rate-limit v8.2.1 confirmed; `limit` option (not `max`) confirmed by multiple sources
- WebSearch: ipaddr.js safer than `ip` package for SSRF due to CVE-2023-42282; confirmed by multiple sources
- WebSearch: Docker service names resolve via Docker DNS to private IPs — attack vector confirmed by OWASP SSRF cheat sheet

### Tertiary (LOW confidence)
- nodejs-security.com/blog/bypassing-ssrf-protection-nossrf — Specific nossrf bypass technique (not verifiable against official source); confirms custom validators can have blind spots

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — All four packages verified via official GitHub/changelog; versions confirmed
- Architecture: HIGH — SSRF validator pattern verified against OWASP guidance; middleware order verified against Express docs
- Pitfalls: HIGH — DNS rebinding risk, trust proxy interaction, and CORS/helmet conflicts are all documented in official sources

**Research date:** 2026-03-02
**Valid until:** 2026-04-02 (stable libraries; 30-day validity)
