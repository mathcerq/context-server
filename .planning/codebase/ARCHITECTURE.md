# Architecture

**Analysis Date:** 2026-02-20

## Pattern Overview

**Overall:** Microservices with Service-Oriented Architecture (SOA) for the Buddy Platform - a multi-solution AI-enabled call center platform with decoupled services communicating via REST APIs.

**Key Characteristics:**
- Multiple independent services with separate databases following database-per-service pattern
- Request/response communication via Express.js HTTP/REST APIs
- Centralized BFF (Backend-For-Frontend) layer for RBAC and data masking
- Frontend multi-app architecture (Next.js) with separate apps for different user personas
- Event-driven execution tracking and audit trails persisted to PostgreSQL
- Schema versioning for capabilities, resources, and journeys

## Layers

**Frontend Layer (Client):**
- Purpose: User-facing applications with distinct personas and responsibilities
- Location: `GovernanceInsight/`, `JourneyDesignerWeb/`, `OrchestratorWeb/`, `BuddyAgentWeb/`
- Contains: Next.js apps with server components, client components, API routes
- Depends on: BFF, Governance Proxy, API routes
- Used by: End users (agents, supervisors, admins, operators)

**API Gateway / BFF Layer:**
- Purpose: Request routing, authentication, authorization (RBAC), data masking, and audit trail recording
- Location: `bff/src/server.js`
- Contains: MCP facade endpoints with role-based access control
- Depends on: Backend, database (audit trail persistence)
- Used by: Frontend applications

**Context Server (Backend):**
- Purpose: Customer context aggregation and enrichment - fetches operational data from multiple systems and builds canonical customer snapshots
- Location: `backend/src/server.js`
- Contains: REST endpoints for customer context, lifecycle calculation, risk scoring, recommendations
- Depends on: Ops Mock APIs (CRM, Ticketing, Billing, Sales, Analytics)
- Used by: Orchestrator, BFF

**Orchestration Engine:**
- Purpose: Intent resolution and execution plan generation - orchestrates capability execution flows
- Location: `Orchestrator/src/server.js`
- Contains: Orchestration logic, plan/step generation, execution tracking, event persistence
- Depends on: Capability Registry, Context Server, database
- Used by: BFF, Journey executions

**Capability Registry:**
- Purpose: Governed catalog of reusable capabilities with versioning, publishing, and execution audit
- Location: `CapabilityRegistry/src/`
- Contains: CRUD operations for capabilities, version management, publish workflow, execution logging
- Depends on: Database, authorization helpers
- Used by: Orchestrator, Journey Designer, Governance Insight

**Journey Definition Engine:**
- Purpose: Graph-based journey definition, validation, and simulation
- Location: `JourneyDesigner/src/`
- Contains: Journey CRUD, versioning, validation rules, JSONPath evaluation, journey resolve/simulate endpoints
- Depends on: Database, validation library (rules.js, jsonpath.js)
- Used by: Journey Designer Web, Orchestrator

**Resource Registry:**
- Purpose: Governance of shared resources with versioning, pinning, and binding management
- Location: `ResourceRegistry/src/`
- Contains: Resource CRUD, version lifecycle, binding resolution, authorization checks
- Depends on: Database, authorization library (authz.js), validation library
- Used by: Orchestrator, Governance Insight

**Operational Mock APIs:**
- Purpose: Simulated external system endpoints for testing (CRM, Ticketing, Billing, Sales, Analytics)
- Location: `ops-mock/src/`
- Contains: Mock data endpoints for customer data, events, invoices, offers, tickets
- Depends on: None (mock implementation)
- Used by: Backend context server

**Database Layer:**
- Purpose: Persistence for execution plans, events, audit trails, journeys, capabilities, resources
- Location: `db/init.sql`
- Contains: PostgreSQL schemas with migrations
- Used by: All backend services that persist data

## Data Flow

**Customer Service Flow (Primary):**

1. BuddyAgentWeb (UI) → BFF (`/mcp/getCustomerContext`)
2. BFF calls Backend (`/api/customers/:cpf/context`)
3. Backend aggregates operational data from 5 Ops APIs in parallel
4. Backend calculates risk, builds timeline, generates alerts and recommendations
5. BFF masks sensitive data based on actor role (x-role header: AGENT/SUPERVISOR/ADMIN)
6. BFF logs action to audit trail in database with tokenized CPF
7. Response returned to UI with sanitized snapshot

**Capability Governance Flow:**

1. Admin → Governance Insight UI
2. Admin creates capability via Capability Registry API (`POST /capabilities`)
3. Admin creates version and publishes it
4. Execution test recorded with audit logs
5. Governance Insight displays capability catalog with execution history

**Intent Orchestration Flow:**

1. BFF receives MCP request with intent
2. Orchestrator called to prepare/orchestrate request
3. Orchestrator loads customer context from Backend
4. Orchestrator resolves which capabilities apply
5. Orchestrator generates execution plan with steps
6. Steps executed sequentially or in parallel
7. Events recorded to `execution_plan_events` table
8. Plan status updated (completed/failed/running)
9. Response with plan ID and step status returned

**Resource Resolution Flow:**

1. Journey Designer or Orchestrator needs a resource
2. Resource Registry API called with resource key
3. Registry returns active or pinned versions of resource
4. Runtime configuration applied from bindings
5. Resource resolved with version metadata
6. Audit log created for access

**State Management:**

- Execution state: Stored in `execution_plans` and `execution_plan_events` tables
- User session: HTTP cookies with session tokens (gi_session)
- Customer context: Transient, built on-demand from operational APIs
- Capability/Resource versions: Database-persisted with active/pinned status
- Audit trail: Every MCP call logged with actor role, action, CPF token, status

## Key Abstractions

**Execution Plan:**
- Purpose: Represents a workflow orchestration with steps to execute
- Examples: `Orchestrator/src/server.js` (lines 43-50 for event insertion)
- Pattern: Document-oriented with plan_id, steps array, status, and event log

**Capability:**
- Purpose: Reusable, versioned, governed service that can be invoked
- Examples: `CapabilityRegistry/src/server.js`
- Pattern: Versioned entity with lifecycle (draft → published → archived)

**Resource:**
- Purpose: Governance unit for shared assets (APIs, configs, templates)
- Examples: `ResourceRegistry/src/`
- Pattern: Bindings connect resources to capability versions with runtime config

**Journey:**
- Purpose: Graph-based flow definition for customer interactions
- Examples: `JourneyDesigner/src/server.js`
- Pattern: Directed acyclic graph (DAG) validated and evaluated at runtime

**Customer Context (Snapshot):**
- Purpose: Canonical, enriched view of customer state
- Examples: `backend/src/server.js` (buildSnapshot function, lines 140-166)
- Pattern: Aggregated immutable snapshot with alerts, timeline, recommendations, risk score

## Entry Points

**Frontend Entry Points:**

**Governance Insight (3100):**
- Location: `GovernanceInsight/app/layout.tsx`, middleware at `GovernanceInsight/middleware.ts`
- Triggers: HTTP GET requests to `/`, `/dashboard`, `/capabilities/*`, `/execution/*`, `/admin/*`, etc.
- Responsibilities: Executive/operational console for governance, auditing, resource management, RBAC

**Journey Designer Web (3000):**
- Location: `JourneyDesignerWeb/app/journeys/page.tsx` (presumed)
- Triggers: HTTP GET requests to `/journeys`, `/designer`, `/simulate`
- Responsibilities: Visual journey design, validation, simulation

**Orchestrator Web (3200):**
- Location: `OrchestratorWeb/app/plans/page.tsx` (presumed)
- Triggers: HTTP GET requests to `/plans`, `/plans/:id`, `/run`
- Responsibilities: Operator monitoring of execution plans and step status

**Buddy Agent Web (3300):**
- Location: `BuddyAgentWeb/app/call/page.tsx` (presumed)
- Triggers: HTTP GET request to `/call`
- Responsibilities: Agent interface during customer calls, context display, recommended actions

**Backend Service Entry Points:**

**BFF (5000):**
- Location: `bff/src/server.js` (lines 82-167)
- Triggers: POST requests to `/mcp/*` endpoints with x-role header
- Responsibilities: MCP facade with RBAC, masking, audit logging
- Routes: `/mcp/getCustomerContext`, `/mcp/getLifecycleStage`, `/mcp/getRiskScore`, `/mcp/recommendNextBestAction`

**Backend (4000):**
- Location: `backend/src/server.js` (lines 168-238)
- Triggers: GET requests to `/api/customers/:cpf/*` or `/context/:id`
- Responsibilities: Customer context enrichment
- Routes: `/api/customers/:cpf/context`, `/api/customers/:cpf/lifecycle`, `/api/customers/:cpf/risk`, `/api/customers/:cpf/next-best-action`

**Orchestrator (4300):**
- Location: `Orchestrator/src/server.js`
- Triggers: POST requests to `/orchestrate`, GET to `/plans/:id`
- Responsibilities: Intent orchestration and plan execution
- Routes: `/orchestrate`, `/plans`, `/plans/:id`, `/plans/:id/steps`, `/plans/:id/retry`

**Journey Designer (4400):**
- Location: `JourneyDesigner/src/server.js` (lines 1-40)
- Triggers: API routes via `routes/api.js`
- Responsibilities: Journey CRUD, validation, publishing
- Routes: `/api/journeys*`, `/api/journey/resolve`, `/api/journey/simulate`

**Capability Registry (4200):**
- Location: `CapabilityRegistry/src/server.js`
- Triggers: REST API endpoints
- Responsibilities: Capability governance and execution
- Routes: `/capabilities*`, `/execute`, `/executions`, `/audit`, `/ai/jobs`

**Resource Registry (4500):**
- Location: `ResourceRegistry/src/server.js`
- Triggers: REST API endpoints with authorization checks
- Responsibilities: Resource governance and resolution
- Routes: `/api/resources*`, `/api/bindings*`, `/api/resolve`, `/api/audit`

**Governance Proxy Route (within GovernanceInsight, 3100):**
- Location: `GovernanceInsight/app/api/proxy/[service]/[...path]/route.ts`
- Triggers: GET/POST to `/api/proxy/:service/*`
- Responsibilities: Forward requests to backend services while recording to audit

## Error Handling

**Strategy:** Synchronous error catching with HTTP status codes; errors logged and returned as JSON with message and error detail.

**Patterns:**

- Try-catch blocks wrapping async operations in route handlers
- Status codes: 400 (bad request), 403 (forbidden), 404 (not found), 500 (server error)
- Error response format: `{ message: "...", error: "error detail" }` or `{ message: "..." }`
- Health check pattern: Test dependency and return error if down (e.g., BFF checks database, Backend checks ops-mock)
- Database errors caught but logged to console, audit still attempted

Example from `backend/src/server.js` (lines 180-188):
```javascript
app.get('/api/customers/:cpf/context', async (req, res) => {
  try {
    const data = await fetchOperationalData(req.params.cpf);
    if (data.notFound) return res.status(404).json({ message: 'Customer not found' });
    return res.json(buildSnapshot(data));
  } catch (error) {
    return res.status(500).json({ message: 'Unable to build context snapshot', error: error.message });
  }
});
```

## Cross-Cutting Concerns

**Logging:**
- Console.log for startup messages and errors
- No structured logging framework in core services
- Example: `Orchestrator/src/server.js` uses console.error for migration failures

**Validation:**
- Frontend: Form validation in Next.js page components
- Backend: Parameter validation (CPF existence check), response validation (status check)
- Journey/Resource: Explicit validation endpoints (`POST /validate`) return detailed errors
- Example: `bff/src/server.js` (lines 84-87) validates CPF presence in request body

**Authentication:**
- BFF validates role from x-role header
- Allowed roles: AGENT, SUPERVISOR, ADMIN (defined in `bff/src/server.js` line 29)
- Frontend: Session cookie (gi_session) checked in middleware, redirects to /login if missing
- Example: `GovernanceInsight/middleware.ts` (lines 13-28) enforces session requirement

**Authorization:**
- BFF applies role-based data masking (agents see masked CPF, admins see full CPF)
- Resource Registry has authz.js for fine-grained permission checks
- Capability Registry accepts x-role and x-actor-id headers for audit context
- Example: `bff/src/server.js` (lines 59-71) sanitizeSnapshotForRole filters customer data

**Audit Trail:**
- BFF records every MCP call to `audit_trail` table with actor role, action name, CPF token, status
- Resource Registry and Capability Registry log governance actions
- Journey execution events logged to `execution_plan_events` with plan_id, step_id, event_type, data
- CPF tokenized with SHA-256 before storage to prevent plaintext exposure
- Example: `bff/src/server.js` (lines 39-51) audit function

---

*Architecture analysis: 2026-02-20*
