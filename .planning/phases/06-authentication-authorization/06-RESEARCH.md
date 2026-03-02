# Phase 6: Authentication & Authorization - Research

**Researched:** 2026-03-01
**Domain:** JWT authentication, Express.js middleware, Next.js middleware, inter-service authorization
**Confidence:** HIGH (based on direct codebase inspection + verified library docs)

---

## Summary

Phase 6 is primarily a **surgical retrofit** of authentication and authorization controls onto an existing ~6800-line Express.js backend, not a greenfield auth implementation. The JWT issuer, signing logic, token structure, refresh flow, and DB schema already exist and work correctly. The gap is that the JWT is only checked in a handful of routes (`requireAdmin`, inline in `/auth/me`), while the vast majority of the ~136 routes are completely unprotected.

The standard approach for retrofitting a large Express app is a single global `app.use()` middleware placed immediately after `express.json()`, with an explicit allowlist for public routes. The project already uses `jsonwebtoken@9.0.3` on the backend and `jose@6.1.3` on the Next.js side — no new JWT libraries are needed. The hardcoded `'x-role': 'admin'` strings in tool handlers (~30 occurrences) and the Next.js proxy allowing client-controlled `x-role` are the two AUTHZ issues that must be fixed alongside the AUTH middleware.

A critical security finding: **Next.js 14.2.15 is installed and is vulnerable to CVE-2025-29927** (middleware authorization bypass, CVSS 9.1). This phase should include upgrading to Next.js 14.2.25+.

**Primary recommendation:** Add one global Express middleware with a `PUBLIC_PATHS` allowlist. Simultaneously fix the `x-role` passthrough in the Next.js proxy and the hardcoded `x-role: admin` in tool handlers.

---

## Standard Stack

The project already has all required libraries. No new installations are needed.

### Core (Already Installed)
| Library | Installed Version | Purpose | Status |
|---------|-------------------|---------|--------|
| `jsonwebtoken` | 9.0.3 | JWT sign/verify in Express backend | Already used in `requireAdmin` and auth routes |
| `jose` | 6.1.3 | JWT verify in Next.js Edge runtime | Already used in `lib/auth/jwt.ts` |
| `bcryptjs` | 2.4.3 | Password hashing for seed/login | Already used in login route |
| `express` | 4.21.2 | HTTP framework | Routes registered on `app` object |

### What Is Missing (Must Add)
| Library | Version | Purpose | Note |
|---------|---------|---------|------|
| `express-jwt` | 8.5.1 | Global JWT middleware with `.unless()` exclusion | **Optional** — can hand-write equivalent; see patterns below |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `express-jwt` | Hand-written middleware | Hand-written is fine here; the pattern is simple and avoids adding a dependency to the 6800-line monolith |
| Cookie-based JWT in Next.js middleware | Custom session check | Project already uses `gi_session` cookie with `jose` — keep this pattern |

**Installation (if using express-jwt):**
```bash
cd backend && npm install express-jwt
```

---

## Architecture Patterns

### Current Auth Architecture (What Exists)

```
backend/src/server.js
├── JWT_SECRET = process.env.JWT_SECRET || 'buddy-eoiw-dev-secret-change-in-prod'  ← AUTH-02 violation
├── requireAdmin(req, res)  ← used only on /api/users/* (6 routes)
├── authenticateApiKey(req) ← returns null on missing key (AUTH-04 violation), used on 3 V2 routes
├── Auth routes (public — correct):
│   ├── POST /auth/login
│   ├── POST /auth/refresh
│   ├── POST /auth/logout
│   └── GET  /health
└── ~130 other routes — NO AUTH CHECK AT ALL
```

```
EngMultiAgentMCP/middleware.ts
├── Skips ALL /api/* routes  ← AUTH-06 violation
└── Only redirects page routes when no gi_session cookie

EngMultiAgentMCP/app/api/proxy/[service]/[...path]/route.ts
├── Reads JWT from cookie (correct)
├── BUT: sets x-role from client header first (AUTHZ-01 violation)
│   headers.set('x-role', request.headers.get('x-role') || userRole)
└── Does NOT block unauthenticated proxy requests

EngMultiAgentMCP/app/api/branding/route.ts  ← No session check (AUTH-05 violation)
EngMultiAgentMCP/app/api/domains/route.ts   ← No session check (AUTH-05 violation)
EngMultiAgentMCP/app/api/branding/upload/route.ts ← No session check (AUTH-05 violation)
```

```
backend/src/tools/handlers/*.js
├── advance_stage.js    → 'x-role': 'admin'  (AUTHZ-02 violation)
├── execute_capability.js → 'x-role': 'admin'  (AUTHZ-02 violation)
├── get_journey.js      → 'x-role': 'admin'  (AUTHZ-02 violation)
└── list_journeys.js    → 'x-role': 'admin'  (AUTHZ-02 violation)
```

### Pattern 1: Global Express JWT Middleware with Allowlist

**What:** Single `app.use()` placed right after `app.use(express.json())`. Extracts Bearer token from Authorization header, verifies it against `JWT_SECRET`, sets `req.user` with decoded payload.

**When to use:** Always — this is the fix for AUTH-01.

**Critical constraint:** Server.js is ~6800 lines. The middleware MUST be placed before the first route definition (line ~338), after `express.json()`. It must use a path-based allowlist (not regex) to avoid breaking the external proxy routes at lines 344-356.

```javascript
// Source: direct pattern from backend/src/server.js existing structure
// Place this block AFTER app.use(express.json()) at line 338,
// BEFORE the EXTERNAL_PREFIXES proxy at line 344

const PUBLIC_PATHS = new Set([
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/health',
]);

// Routes handled by authenticateApiKey (have their own auth)
const API_KEY_PREFIXES = [
  '/api/v2/mcp-apps/',  // V2 session and message endpoints
];

function requireJwt(req, res, next) {
  // Public routes — no token required
  if (PUBLIC_PATHS.has(req.path)) return next();

  // API-key-authenticated V2 endpoints — let through to their own handler
  if (API_KEY_PREFIXES.some(p => req.path.startsWith(p))) return next();

  // External proxy paths forwarded to ops-mock — internal only, skip JWT
  const EXTERNAL_PREFIXES = ['/api/crm/', '/api/billing/', '/api/customers/', '/api/contacts/', '/api/recovery/', '/api/fiber/'];
  if (EXTERNAL_PREFIXES.some(p => req.path.startsWith(p))) return next();

  // All other routes require Bearer JWT
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Authentication required' });

  try {
    req.user = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') return res.status(401).json({ message: 'Token expired' });
    return res.status(401).json({ message: 'Invalid token' });
  }

  next();
}

app.use(requireJwt);
```

### Pattern 2: JWT_SECRET Fail-Fast at Startup

**What:** Throw/exit before `app.listen()` if `JWT_SECRET` is not set.

**When to use:** AUTH-02 — remove the hardcoded fallback and guard startup.

```javascript
// Source: standard Node.js pattern, replace line 19 in server.js
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('FATAL: JWT_SECRET environment variable is not set. Server will not start.');
  process.exit(1);
}
```

### Pattern 3: Fix x-role Passthrough in Next.js Proxy (AUTHZ-01)

**What:** Never accept x-role from the client request. Always derive it from the verified JWT payload.

**Current broken code** (route.ts line 51):
```typescript
headers.set('x-role', request.headers.get('x-role') || userRole);  // BUG: client controls role
```

**Fixed code:**
```typescript
// Source: EngMultiAgentMCP/app/api/proxy/[service]/[...path]/route.ts
// Remove the request.headers.get('x-role') part — always use JWT-derived role
headers.set('x-role', userRole);  // userRole comes from JWT payload only
headers.set('x-actor-id', actorId);
headers.set('x-actor-type', 'service');
```

**Also:** If no valid JWT exists, the proxy should return 401 rather than silently proceeding with default 'operator' role.

### Pattern 4: Fix Tool Handler Role Propagation (AUTHZ-02)

**What:** Tool handlers currently hardcode `'x-role': 'admin'` when calling microservices. They should pass the actual user role from the tool context.

**Root cause:** The `toolContext` object (built at line 3899 in server.js) does not include the authenticated user's role. The request-scoped JWT payload is not threaded into the context.

**Fix approach:**
1. Extract `req.user` from the incoming request at the route handler level.
2. Add `userRole` and `userId` to the `toolContext` object.
3. Update each handler to use `context.userRole` instead of hardcoded `'admin'`.

```javascript
// In server.js at the toolContext construction (line ~3899):
const toolContext = {
  appId: mcpApp.id,
  sessionId: session.id,
  pool,
  services: INTERNAL_SERVICE_MAP,
  domainCode: mcpApp.default_domain_code || mcpApp.domain,
  channel: session.channel || 'web',
  productKey: session.context_json?._last_product_key || mcpApp.product_key || 'ALL',
  userRole: req.user?.studio_role || req.user?.role || 'operator',  // ADD
  userId: req.user?.sub || 'mcp-system',                             // ADD
};
```

```javascript
// In each tool handler (e.g., execute_capability.js), replace:
headers: { 'x-role': 'admin', 'x-actor-id': 'mcp-tool' }
// With:
headers: { 'x-role': context.userRole || 'operator', 'x-actor-id': context.userId || 'mcp-tool' }
```

### Pattern 5: EOIW Session Ownership (AUTHZ-03)

**What:** `GET /eoiw/sessions/:id` and related endpoints should verify the requesting user owns the session.

**DB structure:** `eoiw_service_sessions` has `agent_id UUID NOT NULL REFERENCES eoiw_users(id)`. The JWT payload includes `sub` = user UUID.

**Fix approach — add ownership check after loading session:**
```javascript
// In GET /eoiw/sessions/:id and PATCH /eoiw/sessions/:id handlers
const session = rows[0];

// Ownership check: agents can only access their own sessions; supervisors/admins see all
const requestingUserId = req.user?.sub;
const requestingRole = req.user?.role || req.user?.studio_role;
const isAdmin = requestingRole === 'ADMIN' || requestingRole === 'admin' || requestingRole === 'SUPERVISOR';

if (!isAdmin && session.agent_id !== requestingUserId) {
  return res.status(403).json({ message: 'Access denied: session belongs to another agent' });
}
```

**Affected routes** (from codebase scan):
- `GET /eoiw/sessions/:id` (line 5984)
- `PATCH /eoiw/sessions/:id` (line 6032)
- `GET /eoiw/sessions/:id/messages` (line 6063)
- `POST /eoiw/sessions/:id/messages` (line 6077)
- `GET /eoiw/sessions/:id/events` (line 6093)
- `GET /eoiw/sessions/:id/memory-view` (line 6170)
- `GET /eoiw/sessions/:id/timeline` (line 6234)
- `POST /eoiw/sessions/:id/notes` (line 6290)
- `GET /eoiw/sessions/:id/notes` (line 6341)
- `POST /eoiw/sessions/:id/mcp-link` (line 6443)

**Note on mcp_sessions:** The V2 endpoints (`/api/v2/mcp-apps/:appId/sessions/:sessionId/...`) already scope by `appId` in the DB query. They use API key auth from external callers and do not have a user concept. The AUTHZ-03 requirement primarily applies to EOIW agent sessions.

### Pattern 6: Next.js Middleware Fix for /api/proxy/* Routes (AUTH-06)

**What:** Current middleware.ts skips all `/api/*` routes. This means `/api/proxy/*` is accessible without a session cookie.

**Critical security note:** Next.js 14.2.15 is installed. CVE-2025-29927 means that middleware can be bypassed via `x-middleware-subrequest` header. **Do not rely solely on Next.js middleware for auth.** The real protection should be in the backend global middleware (Pattern 1). The Next.js middleware fix is defense-in-depth.

**Fix for middleware.ts:**
```typescript
// Replace the current skip condition:
if (pathname.startsWith('/_next') || pathname.startsWith('/favicon') || pathname.startsWith('/api')) {
  return NextResponse.next();
}

// With a more targeted skip — only skip truly public API routes:
const PUBLIC_API = ['/api/auth/login', '/api/auth/refresh', '/api/uploads/'];
if (
  pathname.startsWith('/_next') ||
  pathname.startsWith('/favicon') ||
  PUBLIC_API.some(p => pathname.startsWith(p))
) {
  return NextResponse.next();
}

// For /api/proxy/* and other /api/* routes — still check session cookie
// (This is defense-in-depth; real auth happens in backend middleware)
```

### Pattern 7: Next.js API Route Session Checks (AUTH-05)

**What:** `app/api/branding/route.ts`, `app/api/domains/route.ts`, and `app/api/branding/upload/route.ts` proxy to backend without checking the session cookie.

**Fix pattern (consistent with existing `/api/auth/me/route.ts` pattern):**
```typescript
import { getAccessTokenFromRequest, verifyAccessToken } from '@/lib/auth/jwt';

export async function GET(request: NextRequest) {
  const token = getAccessTokenFromRequest(request);
  if (!token || !(await verifyAccessToken(token))) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }
  // ... existing proxy logic
}
```

### Pattern 8: Seed User Guard (AUTH-03)

**What:** Seeds always run when `eoiw_users` is empty. On production, this creates `admin@eoiw.local / admin123` which is a known credential.

**Approaches (either is valid):**

Option A — env var guard (simpler):
```javascript
// Wrap seed logic in a production check
const DISABLE_SEED = process.env.NODE_ENV === 'production' || process.env.DISABLE_SEED_USERS === 'true';
if (Number(rows[0].c) === 0 && !DISABLE_SEED) {
  // ... seed users
}
```

Option B — force password change flag in DB:
```javascript
// Add `must_change_password BOOLEAN DEFAULT false` to eoiw_users
// Set true for seeded users, check on login
```

**Recommendation:** Option A (env var guard) — simpler, sufficient for AUTH-03 requirement.

### Pattern 9: authenticateApiKey Rejection Fix (AUTH-04)

**What:** `authenticateApiKey` returns `null` when no `x-api-key` is present, treating missing key as "internal request." Callers check `if (auth?.error)` — but `null` does not have `.error`, so missing key succeeds silently.

**Current logic:**
```javascript
async function authenticateApiKey(req) {
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return null; // BUG: null = "allow" on public endpoints
  // ...
}
```

**Context:** V2 endpoints (`/api/v2/mcp-apps/*`) accept EITHER an API key (external) OR a JWT (internal, via proxy). The `null` return is intentional for JWT-authenticated internal calls. The fix is: once global JWT middleware is in place (Pattern 1), V2 endpoints that receive no API key can check `req.user` instead of treating null as "allow."

**Fix for V2 endpoints:**
```javascript
const auth = await authenticateApiKey(req);
if (auth?.error) return res.status(auth.status).json({ message: auth.error });
// If no API key, must have JWT (set by global middleware)
if (!auth && !req.user) return res.status(401).json({ message: 'Authentication required' });
if (auth && auth.appId !== req.params.appId) return res.status(403).json({ message: 'API key not authorized for this app' });
```

### Anti-Patterns to Avoid

- **Don't place the middleware after existing route registrations.** Express routes are matched in registration order. Middleware placed after `app.get('/api/domains', ...)` will not protect that route.
- **Don't use `app.use('/api', requireJwt)` prefix matching.** The external proxy routes at `/api/crm/`, `/api/billing/` etc. exist on the same `/api` prefix and must remain unauthenticated (they are internal service routes called by capability-registry).
- **Don't rely solely on Next.js middleware for auth** due to CVE-2025-29927 (middleware bypass). Backend JWT check is the real gate.
- **Don't use `req.headers['x-role']` as the source of truth for authorization.** This is the core AUTHZ-01 failure — any client can send any role.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| JWT verification | Custom HMAC comparison | `jwt.verify(token, JWT_SECRET)` | Handles expiry, algorithm, signature atomically |
| Token expiry error typing | Manual date comparison | jsonwebtoken throws `TokenExpiredError` named error | Catch by `err.name` |
| Route exclusion list | Complex regex matching | Simple `Set.has(req.path)` or `Array.some(prefix)` | Paths are known at design time; regex adds risk |

**Key insight:** The heavy lifting (JWT crypto, bcrypt, DB schema) is already done. This phase is middleware wiring, not implementation.

---

## Common Pitfalls

### Pitfall 1: Middleware Placement in a 6800-Line File

**What goes wrong:** The global `app.use(requireJwt)` is placed after some routes are already registered, leaving those routes unprotected.
**Why it happens:** server.js is not modular — everything is in one file. It's easy to insert middleware in the wrong place.
**How to avoid:** Verify placement: `app.use(express.json())` is at line 338. The global auth middleware MUST be placed at approximately line 339, before any `app.get/post/put/patch/delete` call.
**Warning signs:** A route returns 200 without a token after the middleware is added.

### Pitfall 2: Breaking the External Proxy Routes

**What goes wrong:** The `EXTERNAL_PREFIXES` proxy (lines 344-356) forwards `/api/crm/`, `/api/billing/`, etc. to ops-mock. These are called by capability-registry (an internal service), not by browsers, so they do not send JWTs.
**Why it happens:** Global middleware sees these paths and returns 401, breaking capability execution.
**How to avoid:** Explicitly include these prefixes in the allowlist/skip logic inside `requireJwt`.
**Warning signs:** Capability execution returns 401; `execute_capability` tool calls fail.

### Pitfall 3: authenticateApiKey + Global JWT Overlap

**What goes wrong:** V2 endpoints have two auth paths: API key (external) or JWT (internal). Adding global JWT middleware means internal calls need a JWT, but external callers use API keys (not JWTs). The middleware would reject valid API key requests.
**Why it happens:** V2 routes were designed as a hybrid public/private API.
**How to avoid:** Add `API_KEY_PREFIXES` to the allowlist in `requireJwt`. Let the per-route handler manage its own auth decision for these specific routes.
**Warning signs:** External EOIW app can no longer create sessions via API key.

### Pitfall 4: JWT_SECRET Change Breaking Existing Sessions

**What goes wrong:** When removing the hardcoded fallback and setting a real `JWT_SECRET`, any existing JWTs signed with the old secret become invalid.
**Why it happens:** Dev environment probably uses the hardcoded `'buddy-eoiw-dev-secret-change-in-prod'`. Production .env already has a different value.
**How to avoid:** On production, check if JWT_SECRET is already set (it is, per MEMORY.md). Dev environments will need to re-login after the fallback is removed.
**Warning signs:** All users get 401 after deploy; fix by logging out and back in.

### Pitfall 5: EOIW Session Ownership Breaking Supervisor Workflows

**What goes wrong:** Supervisors legitimately need to access any agent's session. Adding a strict `agent_id === req.user.sub` check locks supervisors out.
**Why it happens:** The requirement says "403 if a different user" but doesn't define the role exception.
**How to avoid:** Always allow `ADMIN` and `SUPERVISOR` roles (and `studio_role: 'admin'`, `studio_role: 'ops_lead'`) to bypass the ownership check.
**Warning signs:** Supervisor dashboard shows empty or 403 errors for sessions belonging to agents.

### Pitfall 6: Next.js 14.2.15 CVE-2025-29927 Middleware Bypass

**What goes wrong:** An attacker sends `x-middleware-subrequest: middleware` header and bypasses the Next.js middleware entirely, accessing /api/proxy/* without a session cookie.
**Why it happens:** Next.js 14.x < 14.2.25 trusts this internal header from external requests.
**How to avoid:** Upgrade Next.js to 14.2.25+. This is the only true fix. Stripping the header at Nginx/load balancer level is a workaround.
**Warning signs:** No direct log evidence — it's a silent bypass. Can be tested with: `curl -H "x-middleware-subrequest: middleware" http://localhost:3100/api/proxy/context/api/users`.

### Pitfall 7: Seed Users on Production Database

**What goes wrong:** If the DB volume is wiped and recreated (e.g., after a data incident), the seed users (`admin@eoiw.local / admin123`) are created on production again.
**Why it happens:** The seed condition is `COUNT(*) === 0` — no env guard.
**How to avoid:** Add `NODE_ENV === 'production'` guard around the seed block.
**Warning signs:** `console.log('EOIW: seeded 3 default users')` in production logs after a restart.

---

## Code Examples

### Global JWT Middleware (Complete, Production-Ready)

```javascript
// Source: Derived from existing requireAdmin pattern in backend/src/server.js (line 6529)
// Place at line ~339, after app.use(express.json())

const PUBLIC_PATHS = new Set([
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/health',
]);

const SKIP_JWT_PREFIXES = [
  '/api/v2/mcp-apps/',        // API-key authenticated (external), handle their own auth
  '/api/crm/',                // Internal proxy to ops-mock
  '/api/billing/',
  '/api/customers/',
  '/api/contacts/',
  '/api/recovery/',
  '/api/fiber/',
];

function requireJwt(req, res, next) {
  if (PUBLIC_PATHS.has(req.path)) return next();
  if (SKIP_JWT_PREFIXES.some(p => req.path.startsWith(p))) return next();

  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Token expired' });
    }
    return res.status(401).json({ message: 'Invalid token' });
  }

  next();
}

app.use(requireJwt);
```

### Next.js Proxy Role Fix (AUTHZ-01)

```typescript
// Source: EngMultiAgentMCP/app/api/proxy/[service]/[...path]/route.ts
// Fix line 51: remove client header override

// BEFORE (broken):
headers.set('x-role', request.headers.get('x-role') || userRole);

// AFTER (fixed): always use JWT-derived role
if (!jwtToken) {
  return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
}
const payload = await verifyAccessToken(jwtToken);
if (!payload) {
  return NextResponse.json({ message: 'Invalid or expired session' }, { status: 401 });
}
const userRole = payload.studio_role || payload.role || 'operator';
const actorId = payload.sub || 'governance-console';

headers.set('x-role', userRole);                  // Never from client headers
headers.set('x-actor-id', actorId);
headers.set('x-actor-type', 'service');
```

### Tool Handler Role Pattern (AUTHZ-02)

```javascript
// Source: backend/src/tools/handlers/execute_capability.js line 112
// BEFORE:
const res = await fetch(`${services.registry}/execute`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-role': 'admin',          // WRONG
    'x-actor-id': 'mcp-tool'
  },

// AFTER (all 4 handlers):
const res = await fetch(`${services.registry}/execute`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-role': context.userRole || 'operator',   // from JWT via toolContext
    'x-actor-id': context.userId || 'mcp-tool'
  },
```

### JWT_SECRET Fail-Fast (AUTH-02)

```javascript
// Source: Pattern from backend/src/server.js line 19
// Replace:
const JWT_SECRET = process.env.JWT_SECRET || 'buddy-eoiw-dev-secret-change-in-prod';

// With:
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('[FATAL] JWT_SECRET environment variable is required. Set it in your .env file.');
  process.exit(1);
}
```

### Next.js API Route Session Guard (AUTH-05)

```typescript
// Source: Pattern from EngMultiAgentMCP/app/api/auth/me/route.ts (existing)
// Apply to branding/route.ts, domains/route.ts, branding/upload/route.ts

import { getAccessTokenFromRequest, verifyAccessToken } from '@/lib/auth/jwt';
import { NextRequest, NextResponse } from 'next/server';

async function requireSession(request: NextRequest) {
  const token = getAccessTokenFromRequest(request);
  if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  const payload = await verifyAccessToken(token);
  if (!payload) return NextResponse.json({ message: 'Invalid or expired session' }, { status: 401 });
  return null; // null = OK
}

export async function GET(request: NextRequest) {
  const authError = await requireSession(request);
  if (authError) return authError;
  // ... existing proxy logic
}
```

---

## State of the Art

| Old Approach | Current Approach | Relevance |
|--------------|------------------|-----------|
| Per-route auth checks | Single global middleware with allowlist | This is what the phase implements |
| `req.user` property | `req.auth` (express-jwt v8+) | If using express-jwt; hand-written middleware still uses `req.user` — both are valid |
| `jsonwebtoken` in Edge/middleware | `jose` (Web Crypto API) | Next.js Edge runtime cannot use Node.js crypto; `jose` is the correct choice (already used) |

**CVE-2025-29927 (critical, March 2025):**
- Affects: Next.js <14.2.25, <15.2.3, <13.5.9, <12.3.5
- Installed: Next.js 14.2.15 (VULNERABLE)
- Fix: Upgrade to `next@14.2.25` minimum
- Impact: Middleware-only auth checks can be bypassed with `x-middleware-subrequest` header
- Mitigation without upgrade: Strip `x-middleware-subrequest` header at Nginx/reverse proxy

---

## Open Questions

1. **Scope of session ownership check (AUTHZ-03)**
   - What we know: `eoiw_service_sessions` has `agent_id` FK to `eoiw_users`. JWT includes `sub` = user UUID.
   - What's unclear: Should `SUPERVISOR` role see all sessions, or only sessions in their team? No team concept exists in the DB schema.
   - Recommendation: Allow `ADMIN` and `SUPERVISOR` roles to bypass ownership check (coarse-grained). Team-scoped access is a deferred feature.

2. **MCP V2 Session Endpoints and AUTHZ-03**
   - What we know: `/api/v2/mcp-apps/:appId/sessions/:sessionId/*` uses API key auth for external callers and JWT for internal. No user-ownership concept (these are customer-facing sessions, not agent sessions).
   - What's unclear: The requirement says "sessions" — does it include mcp_sessions or only eoiw_service_sessions?
   - Recommendation: AUTHZ-03 applies only to `eoiw_service_sessions` (EOIW agent sessions). V2 MCP sessions are already scoped by `appId` in queries.

3. **AUTH-04 scope for `/api/v2/api-keys` endpoints**
   - What we know: `GET /api/v2/api-keys`, `POST /api/v2/api-keys`, `DELETE /api/v2/api-keys/:keyId` do not call `authenticateApiKey` — they have no auth at all.
   - What's unclear: These are studio management endpoints (not customer-facing). After global JWT middleware, they'll be JWT-protected, which is the right outcome.
   - Recommendation: Global middleware handles these; no per-route fix needed.

---

## Sources

### Primary (HIGH confidence)
- Direct codebase inspection:
  - `backend/src/server.js` (6780 lines) — full auth pattern analysis
  - `backend/src/tools/handlers/*.js` — all 6 handlers inspected
  - `EngMultiAgentMCP/middleware.ts` — current middleware implementation
  - `EngMultiAgentMCP/app/api/proxy/[service]/[...path]/route.ts` — proxy auth logic
  - `EngMultiAgentMCP/lib/auth/jwt.ts` — existing JWT library usage
  - `EngMultiAgentMCP/app/api/branding/route.ts`, `domains/route.ts`, `upload/route.ts` — unauthenticated routes
- `backend/node_modules/jsonwebtoken/package.json` — version 9.0.3 confirmed
- `EngMultiAgentMCP/node_modules/jose/package.json` — version 6.1.3 confirmed
- `EngMultiAgentMCP/node_modules/next/package.json` — version 14.2.15 confirmed (VULNERABLE)

### Secondary (MEDIUM confidence)
- express-jwt GitHub README — verified API, `.unless()` pattern, version 8.5.1
- CVE-2025-29927 confirmed via multiple sources: ProjectDiscovery, Vercel postmortem, NVD

### Tertiary (LOW confidence)
- WebSearch results on Express.js global middleware best practices — consistent with codebase patterns found

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all libraries inspected directly from installed node_modules
- Architecture patterns: HIGH — derived from direct codebase reading, not assumptions
- Pitfalls: HIGH — pitfalls 1-5 are from codebase analysis; pitfall 6 (CVE) is from verified official sources
- CVE-2025-29927: HIGH — confirmed by Vercel postmortem (official source) and NVD

**Research date:** 2026-03-01
**Valid until:** 2026-04-01 (stable domain; CVE status may change if Next.js releases another patch)

---

## Appendix: Complete Route Inventory by Auth Status

### Currently Protected (leave as-is or adjust)
- `POST /auth/login` — public, correct
- `POST /auth/refresh` — public, correct
- `POST /auth/logout` — public, correct
- `GET /health` — public, correct
- `GET/POST/PUT/DELETE /api/users/*` — requireAdmin (JWT + admin role), correct
- `GET /auth/me` — inline JWT check, correct
- `POST /api/v2/mcp-apps/:appId/sessions` — authenticateApiKey (hybrid)
- `POST /api/v2/mcp-apps/:appId/sessions/:sessionId/message` — authenticateApiKey (hybrid)
- `POST /api/v2/mcp-apps/:appId/sessions/:sessionId/actions/:actionKey` — authenticateApiKey (hybrid)

### Currently Unprotected (must be protected by global middleware)
~123 routes including (partial list):
- `GET /api/mcp/apps`, `POST /api/mcp/apps`, `PATCH /api/mcp/apps/:appId`, `DELETE /api/mcp/apps/:appId`
- `GET /api/mcp/apps/:appId/sessions`, `GET /api/mcp/apps/:appId/sessions/:sessionId`
- `POST /api/mcp/apps/:appId/process`, `POST /api/mcp/apps/:appId/sessions/:sessionId/action`
- `GET /api/domains`, `POST /api/domains`, `PATCH /api/domains/:id`, `DELETE /api/domains/:id`
- `GET /api/branding`, `PATCH /api/branding`
- `GET /api/assistants`, `POST /api/assistants`, `PUT /api/assistants/:id`
- `GET /api/knowledge-bases`, `POST /api/knowledge-bases`, etc.
- `GET /api/api-catalog/services`, `POST /api/api-catalog/services`, etc.
- `GET /eoiw/sessions`, `POST /eoiw/sessions`, `GET /eoiw/sessions/:id`, etc.
- `GET /api/v2/api-keys`, `POST /api/v2/api-keys`, `DELETE /api/v2/api-keys/:keyId`
- `GET /api/v2/mcp-apps/:appId/sessions/:sessionId/state` (no auth check at all currently)
- `GET /api/transcriptions`, `POST /api/transcriptions`
- `POST /api/capabilities/generate`, `POST /api/capabilities/chat`
- `POST /api/journeys/generate`
- `POST /api/ui-components/simulate`, `POST /api/ui-components/generate`
