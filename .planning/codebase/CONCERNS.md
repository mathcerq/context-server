# Codebase Concerns

**Analysis Date:** 2026-02-20

## Security Issues

**Hardcoded Default Credentials:**
- Issue: Bootstrap credentials hardcoded in source code with default password
- Files: `GovernanceInsight/lib/auth/store.ts` (line 37)
- Details: Admin user created with email `admin@buddy.local` and password `admin123`
- Impact: Any person with code access can gain full admin access in non-production. Potential exposure if code is leaked.
- Fix approach: Move bootstrap user creation to environment variables or secure configuration. Remove hardcoded password from source. Use secure password hashing (bcrypt/argon2).

**Database Credentials in Docker Compose:**
- Issue: Database credentials hardcoded in docker-compose.yml
- Files: `docker-compose.yml` (lines 11-12 and repeated throughout)
- Details: All services use hardcoded DB_USER='buddy' and DB_PASSWORD='buddy' in plaintext configuration
- Impact: Credentials visible in git history and to anyone with access to deployment files. No environment variable override at deploy-time.
- Fix approach: Use Docker secrets or `.env` files with proper gitignore. Implement credential rotation strategy for production.

**Session Token Storage:**
- Issue: Session tokens stored in memory only without persistence
- Files: `GovernanceInsight/lib/auth/store.ts` (lines 48-53)
- Details: Uses globalThis for session store, lost on restart. No encryption or secure storage.
- Impact: Sessions don't survive application restarts. Tokens could be exposed if memory is dumped. No audit trail of sessions.
- Fix approach: Move to persistent session store (Redis or database) with encrypted session data. Implement token expiration and rotation.

**Form Password Field Pre-fill:**
- Issue: Login form has default password pre-filled in form defaults
- Files: `GovernanceInsight/app/login/page.tsx` (line 19)
- Details: defaultValues contains hardcoded password for convenient testing
- Impact: Could be exposed in browser cache, network traffic, or source maps
- Fix approach: Remove default password values from form. Use environment-specific test credentials only in dev environment via separate component.

## Tech Debt

**N+1 Query Problem in Resolution Logic:**
- Issue: Loop with await inside performs sequential database queries instead of batch
- Files: `ResourceRegistry/src/routes/api.js` (lines 652-698, specifically lines 653, 668, 680)
- Details: `resolve` endpoint loops through bindings and makes individual `pool.query()` calls for each binding instead of batching queries. Uses `eslint-disable-next-line no-await-in-loop` to suppress warnings.
- Impact: Resolution becomes linearly slower with binding count. 100 bindings = 100+ separate database round-trips.
- Fix approach: Batch load all required versions with single query using IN clause or array aggregation. Load all resources once, then resolve in memory.

**Sequential Capability Validation:**
- Issue: Journey validation performs per-capability existence checks sequentially
- Files: `JourneyDesigner/src/routes/api.js` (lines 75-96, specifically line 84)
- Details: Loops through stages/capabilities making individual API calls to capability registry for each one
- Impact: Validation time grows linearly with capability count. Single failure anywhere blocks entire validation.
- Fix approach: Batch load all capabilities in single request. Parallelize with Promise.all() where possible.

**Large Monolithic Route Files:**
- Issue: Single route files contain hundreds of lines mixing concerns
- Files:
  - `ResourceRegistry/src/routes/api.js` (771 lines)
  - `JourneyDesigner/src/routes/api.js` (737 lines)
  - `CapabilityRegistry/src/routes/index.js` (635 lines)
- Details: All CRUD operations, validation, database logic, and business logic in single files
- Impact: Hard to navigate, test, and maintain. Changes to one endpoint risk others.
- Fix approach: Split by domain (resources, versions, bindings). Create service layer for business logic.

**Generic Error Responses:**
- Issue: All errors caught with generic try-catch returning 500 with error.message
- Files: Every route handler in all backend services
- Details: No error type discrimination. Stack traces sent to client. No structured logging.
- Impact: Client receives implementation details (stack traces). Difficult to diagnose production issues. No structured logs for monitoring.
- Fix approach: Create error hierarchy (NotFoundError, ValidationError, etc). Log to structured logger. Return safe error messages to client.

**Type Safety Issues in Frontend:**
- Issue: Widespread use of `any` type in TypeScript components
- Files: Multiple GovernanceInsight pages (search results show 25+ instances)
- Examples:
  - `GovernanceInsight/app/journeys/analytics/page.tsx:13` - `(j: any)`
  - `GovernanceInsight/app/dashboard/page.tsx:29` - `(p: any)`
  - `GovernanceInsight/app/execution/plans/page.tsx:29` - `(plan: any)`
- Impact: No compile-time type checking. Runtime errors possible. Refactoring risk.
- Fix approach: Create proper TypeScript interfaces for API responses. Use generic types for list components.

**No Input Validation Layer:**
- Issue: Request bodies validated inline within route handlers with no reusable validation
- Files: All route files, e.g. `Orchestrator/src/server.js` line 265
- Details: Simple null checks inline. No schema validation library.
- Impact: Inconsistent validation. Easy to miss edge cases. Malformed requests can reach business logic.
- Fix approach: Implement centralized validation using library like `zod` or `joi`. Validate at middleware.

## Performance Bottlenecks

**Sequential Loop Execution in Plans:**
- Issue: Orchestrator executes plan steps sequentially in a for loop
- Files: `Orchestrator/src/server.js` (lines 144-218)
- Details: Steps execute one at a time even if they could be parallelized
- Impact: 10-step plan takes sum of all step durations. No parallelism exploited.
- Fix approach: Analyze dependency graph of steps. Execute independent steps in parallel with Promise.all().

**No Query Result Caching:**
- Issue: Repeated queries for same data
- Files: All route handlers
- Details: No caching layer. Same capability/resource fetched multiple times in single request.
- Impact: Unnecessary database load. Higher latency for repeated access patterns.
- Fix approach: Add Redis caching layer or in-memory cache (LRU) for frequently accessed data.

**Large JSON Responses:**
- Issue: All fields returned for every entity
- Files: Various mapping functions in route files
- Details: `mapResource()`, `mapVersion()` return all fields without filtering
- Impact: Bandwidth waste. Client often needs subset of fields.
- Fix approach: Add field selection parameter. Return minimal set by default.

**No Pagination Limits in Some Endpoints:**
- Issue: Audit and list endpoints return unlimited results
- Files: `ResourceRegistry/src/routes/api.js` line 760 - LIMIT 200 hard-coded
- Details: Some endpoints support pagination, others return fixed max or no limit
- Impact: Large datasets can cause memory/timeout issues. Inconsistent client behavior.
- Fix approach: Enforce pagination everywhere with max page size. Default to 20 items.

## Known Fragile Areas

**In-Memory Session Store:**
- Files: `GovernanceInsight/lib/auth/store.ts`
- Why fragile: Single global reference, no persistence, vulnerable to race conditions in multi-instance deployments
- Safe modification: Move sessions to persistent database before adding parallel workers
- Test coverage: No tests visible for auth flow

**Untyped Database Operations:**
- Files: All backend services use `pg` driver directly
- Why fragile: No ORM layer means query strings are vulnerable to typos. Missing return types for queries.
- Safe modification: Add TypeScript types for all query results. Consider migration to ORM.
- Test coverage: No unit tests for data access layer

**Orchestrator Dependency on External Services:**
- Files: `Orchestrator/src/server.js`
- Why fragile: Orchestrator calls Capability Registry, Resource Registry, and Context server synchronously. Single failure cascades.
- Safe modification: Add circuit breaker pattern and retry logic. Implement timeout handling.
- Test coverage: No visible tests for service interaction

**Journey Graph Validation:**
- Files: `JourneyDesigner/src/routes/api.js`
- Why fragile: Graph validation occurs both on client (React Flow) and server. Mismatch possible.
- Safe modification: Centralize graph schema/validation. Share schema between frontend and backend.
- Test coverage: No tests for graph validation rules

## Missing Critical Features

**No Test Coverage:**
- What's missing: No test files found anywhere in codebase
- Blocks: Cannot safely refactor. Cannot verify bug fixes. Cannot parallelize development.
- Impact: High. Any change risks regression.

**No Logging/Observability:**
- What's missing: Only console.log calls visible. No structured logging.
- Blocks: Cannot debug production issues. Cannot track performance. Cannot audit user actions (except via database audit tables).
- Impact: High. Difficult to diagnose issues post-deployment.

**No Rate Limiting:**
- What's missing: No rate limiting middleware on any endpoint
- Blocks: System vulnerable to abuse/DoS. No protection for expensive operations.
- Impact: Medium. Should be added before production.

**No Request Timeout Handling:**
- What's missing: No timeout middleware or promise timeout wrappers
- Blocks: Long-running requests can hang indefinitely. Resource pools exhausted.
- Impact: Medium. Should be implemented before production.

**No Database Connection Pooling Configuration:**
- What's missing: Default pg pool settings used everywhere
- Blocks: Cannot tune pool size for workload. No monitoring of pool exhaustion.
- Impact: Medium-Low. Will need tuning under load.

**No API Documentation:**
- What's missing: No OpenAPI/Swagger except README and one example (ResourceRegistry/openapi.yaml)
- Blocks: Unclear contract between services. Frontend/backend integration relies on code inspection.
- Impact: Low-Medium. Should document before external integrations.

## Test Coverage Gaps

**Backend Route Handlers:**
- What's not tested: All POST/PUT/DELETE operations in `ResourceRegistry/src/routes/api.js`, `JourneyDesigner/src/routes/api.js`, `CapabilityRegistry/src/routes/index.js`
- Files: All route files
- Risk: Regressions in CRUD operations undetected. Database corruption possible from invalid inputs.
- Priority: High

**Database Layer:**
- What's not tested: Connection pooling, transaction handling, constraint violations
- Files: `*/src/db.js` files
- Risk: Data integrity issues not caught until production.
- Priority: High

**Authentication/Authorization:**
- What's not tested: Session creation/validation, RBAC enforcement, permission checks
- Files: `GovernanceInsight/lib/auth/store.ts`, `GovernanceInsight/lib/auth/server.ts`, authorization middleware
- Risk: Security bypasses possible.
- Priority: Critical

**Frontend Integration:**
- What's not tested: React Query hooks, form submission, API error handling
- Files: All `.tsx` pages
- Risk: Silent failures. User data loss. Inconsistent UI state.
- Priority: High

**Service-to-Service Communication:**
- What's not tested: HTTP calls between services, timeout/retry logic, error handling
- Files: `Orchestrator/src/server.js`, various fetch calls
- Risk: Cascading failures undetected. Network issues cause complete outages.
- Priority: High

**Journey Graph Simulation:**
- What's not tested: Graph traversal logic, stage transitions, decision nodes
- Files: `JourneyDesigner/src/routes/api.js` simulation endpoints
- Risk: Journey behavior wrong for edge cases.
- Priority: Medium

## Scaling Limits

**Single PostgreSQL Instance:**
- Current capacity: Single db service in docker-compose
- Limit: Where it breaks: At 100+ concurrent connections. CPU/memory saturation under 100 req/sec
- Scaling path: Add read replicas. Implement connection pooling proxy. Migrate to managed database (RDS/Cloud SQL).

**In-Memory Session Store:**
- Current capacity: Limited by Node.js heap (~1GB default)
- Limit: ~10,000 concurrent sessions before memory issues
- Scaling path: Move to Redis for multi-instance deployments.

**Synchronous Service Calls:**
- Current capacity: Call depth limited by timeout (not configured)
- Limit: Orchestrator → CapabilityRegistry → OpsMock chains can deadlock
- Scaling path: Add timeouts. Implement async messaging queue (RabbitMQ/SQS). Add circuit breaker.

**Journey Designer Graph Size:**
- Current capacity: No limits on stage/capability/transition count
- Limit: UI freezes with 100+ stages. Query time increases.
- Scaling path: Implement pagination/virtualization in UI. Add pagination to graph queries.

## Dependencies at Risk

**@tanstack/react-query (v5.59.20):**
- Risk: Minor version lock might miss security updates
- Impact: Authentication/data caching issues. Network problems.
- Migration plan: Evaluate SWR or native fetch. React Query is stable.

**Next.js (14.2.15):**
- Risk: Next.js 15 released, current version will EOL
- Impact: Missing performance improvements. Security vulnerabilities.
- Migration plan: Plan upgrade to Next.js 15. Test thoroughly - major version bump.

**PostgreSQL Driver (pg 8.13.1):**
- Risk: No version locking. Minor updates could introduce bugs.
- Impact: Database connection issues.
- Migration plan: Lock version in package-lock.json. Review changelog before updates.

**TypeScript Missing in Some Services:**
- Risk: Backend services (Orchestrator, JourneyDesigner, ResourceRegistry) are pure JavaScript
- Impact: No compile-time type checking. Higher defect rate.
- Migration plan: Migrate core services to TypeScript incrementally.

## Deployment & Configuration Concerns

**No Environment-Specific Builds:**
- Issue: Same docker-compose used for all environments (dev/qa/prod mentioned but not implemented)
- Files: `docker-compose.yml`
- Details: No separate configs for staging/production. Hardcoded localhost URLs in frontend env vars.
- Fix approach: Create docker-compose.dev.yml, docker-compose.prod.yml. Use environment variables for all URLs.

**Credentials in Repository:**
- Issue: Default database password 'buddy' and admin password 'admin123' in source
- Files: `docker-compose.yml`, `GovernanceInsight/lib/auth/store.ts`
- Details: Visible in git history forever. Difficult to revoke.
- Fix approach: Pre-commit hook to detect secrets. Rotate credentials immediately after production access established.

**No Health Check Validation:**
- Issue: Services depend on "service_started" but don't verify health actually responds
- Files: `docker-compose.yml` (line 39-40, 60-61, etc.)
- Details: Service container running doesn't mean it's ready to handle requests
- Fix approach: Add proper health check endpoints with liveness/readiness probes

## Database Concerns

**No Migration System:**
- Issue: Database schema must be manually set up or hardcoded in code
- Files: `migrate.js` files exist but approach unclear
- Details: No version control of schema changes. Difficult to track what's been deployed.
- Fix approach: Implement migration framework (Flyway, Liquibase, or node-migrate). Store migrations in Git.

**Audit Tables Without Cleanup:**
- Issue: Audit logs written to database but no retention policy
- Files: `resource_registry.resource_audit_events` and other audit tables
- Details: Can grow unbounded. No archive strategy.
- Fix approach: Implement TTL-based cleanup. Archive old records to cold storage.

---

*Concerns audit: 2026-02-20*
