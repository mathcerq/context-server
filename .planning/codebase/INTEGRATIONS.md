# External Integrations

**Analysis Date:** 2026-02-20

## APIs & External Services

**Operational APIs (Mocked):**
- CRM Service - Customer information endpoint at `GET /crm/customers/:cpf`
  - SDK/Client: Native fetch (via ops-mock service)
  - Purpose: Retrieve customer profile and account details
  - Base URL configured via `OPS_BASE_URL` environment variable

- Ticketing Service - Support tickets endpoint at `GET /ticketing/customers/:cpf/tickets`
  - SDK/Client: Native fetch
  - Purpose: Retrieve customer support tickets and history
  - Base URL: `OPS_BASE_URL` (defaults to http://ops-mock:4100)

- Billing Service - Invoice management at `GET /billing/customers/:cpf/invoices`
  - SDK/Client: Native fetch
  - Purpose: Access customer billing history and invoice details
  - Base URL: `OPS_BASE_URL`

- Sales Service - Offer recommendations at `GET /sales/customers/:cpf/offers`
  - SDK/Client: Native fetch
  - Purpose: Retrieve personalized offers for customer
  - Base URL: `OPS_BASE_URL`

- CDP/Analytics Service - Event data at `GET /analytics/customers/:cpf/events`
  - SDK/Client: Native fetch
  - Purpose: Access customer behavioral and interaction events
  - Base URL: `OPS_BASE_URL`

**Internal Microservice APIs:**
- Context Server (Backend) - Customer context API at `http://backend:4000`
  - Purpose: Model canonical customer data with risk/lifecycle/NBA rules
  - Used by: BFF, Orchestrator, JourneyDesigner
  - Integration: Service-to-service HTTP via fetch

- Capability Registry - Capability catalog at `http://capability-registry:4200`
  - Purpose: Governance of capabilities, versions, execution, and auditoria
  - Used by: Orchestrator, JourneyDesigner, GovernanceInsight
  - Integration: RESTful API with role-based headers (`x-role`, `x-actor-id`)
  - API endpoints: POST /execute, GET /capabilities, GET /executions

- Resource Registry - Resource definitions at `http://resource-registry:4500`
  - Purpose: Manage resources, versions, bindings, resolution, and audit
  - Used by: GovernanceInsight console
  - Integration: HTTP REST API with role-based authorization
  - API path: `/api/resources`, `/api/bindings`, `/api/resolve`, `/api/audit`

- Orchestrator - Execution engine at `http://orchestrator:4300`
  - Purpose: Resolve intent, create execution plans, execute steps, persist state
  - Used by: OrchestratorWeb, GovernanceInsight
  - Integration: Service-to-service via fetch with role headers
  - API endpoints: POST /orchestrate, GET /plans, POST /plans/{id}/retry

- Journey Designer - Definition engine at `http://journey-designer:4400`
  - Purpose: Graph DSL for journeys, validate, publish, resolve, simulate
  - Used by: JourneyDesignerWeb, GovernanceInsight
  - Integration: HTTP REST with internal and external routing
  - API endpoints: POST /journeys, GET /journeys, POST /journeys/{id}/versions/{vid}/publish

## Data Storage

**Databases:**
- PostgreSQL 16 with pgvector extension
  - Connection: Via `pg` npm package (Node.js PostgreSQL driver)
  - Environment vars: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
  - Docker image: `pgvector/pgvector:pg16`
  - Services using connection:
    - BFF (`bff/src/db.js`) - Audit trail logging, session management
    - Orchestrator - Execution plan state, step history, events
    - CapabilityRegistry - Capability definitions, execution records, AI jobs
    - ResourceRegistry - Resource definitions, binding configurations
    - JourneyDesigner - Journey definitions, version history, validation state
  - Schema: `/db/init.sql` initializes tables:
    - `customers` - CPF, full_name, segment, lifetime_value, churn_score, risk_level
    - `product_instances` - Product ownership, status, contract terms, lifecycle stage
    - `interaction_events` - TICKET, CALL, PAYMENT, PURCHASE events with timestamps
    - `context_snapshots` - Generated customer context with alerts and recommendations
    - `audit_trail` - Actor role, action, CPF token (hashed), response status
  - Vector support: Available for similarity search on embeddings (not yet actively used)

**File Storage:**
- Local filesystem only - No external file storage service (S3, GCS, etc.)
- Configuration files and SQL scripts stored in Git

**Caching:**
- React Query (TanStack Query) - Client-side caching in web frontends
  - Installed in: GovernanceInsight (5.59.20)
  - Used for: API response caching, deduplication, background refetching
- No server-side cache layer (Redis, Memcached) currently deployed

## Authentication & Identity

**Auth Provider:**
- Custom in-app authentication (not external provider)
- Implementation approach:
  - Role-based headers: `x-role` (AGENT, SUPERVISOR, ADMIN) sent in HTTP requests
  - Optional actor identifier: `x-actor-id` header for request tracing
  - Basic user seeding: Initial user `admin@buddy.local` / `admin123` (credentials in GovernanceInsight app logic)
  - User management: RBAC profiles per application in GovernanceInsight admin interface (`/admin/users`)
- Data masking by role: BFF masks customer CPF for non-admin roles
- Audit trail: Every action logs actor role, action name, tokenized CPF (SHA256 hash), timestamp, response status
- No external OAuth/OIDC integration currently

## Monitoring & Observability

**Error Tracking:**
- None - No Sentry, Rollbar, or equivalent integration detected
- Local error logging to stdout via console.error

**Logs:**
- Approach: console.log/console.error to stdout
  - Captured by Docker: Accessible via `docker logs` and `docker compose logs`
  - No centralized logging service (ELK, Datadog, etc.)
  - Audit trail stored in PostgreSQL for compliance (`audit_trail` table)
- Structured logging not implemented

**Health Checks:**
- Docker Compose health check: PostgreSQL readiness via `pg_isready` command
- Service health endpoints:
  - Backend: `GET http://localhost:4000/health`
  - BFF: `GET http://localhost:5000/health`
  - Orchestrator: `GET http://localhost:4300/health`
  - CapabilityRegistry: `GET http://localhost:4200/health`
  - ResourceRegistry: `GET http://localhost:4500/health`
  - JourneyDesigner: `GET http://localhost:4400/health`
  - Ops Mock: `GET http://localhost:4100/health`
  - Web frontends: `GET http://localhost:3000` (next dev/start)

## CI/CD & Deployment

**Hosting:**
- Docker Compose (local/dev environment)
- Dockerfile per service for containerization
- No cloud platform integration (AWS, GCP, Azure) detected
- Orchestration ready for Kubernetes (standard Docker format)

**CI Pipeline:**
- None - No GitHub Actions, GitLab CI, or equivalent configuration files found
- Manual `make` commands trigger Makefile targets for testing, building, deployment

**Build Process:**
- Backend services: `npm install --omit=dev` + `npm start`
- Frontend services: `npm install` + `npm run build` + `npm start`
- Docker Compose: `docker compose up --build`

## Environment Configuration

**Required env vars (all services):**
- `PORT` - Service listen port
- `DB_HOST` - PostgreSQL hostname (services: bff, Orchestrator, CapabilityRegistry, ResourceRegistry, JourneyDesigner)
- `DB_PORT` - PostgreSQL port (default 5432)
- `DB_NAME` - Database name (buddy)
- `DB_USER` - Database user (buddy)
- `DB_PASSWORD` - Database password (buddy for local dev)
- `BACKEND_BASE_URL` - Context server URL (BFF)
- `CAPABILITY_REGISTRY_BASE_URL` - Capability registry URL (Orchestrator, JourneyDesigner)
- `CONTEXT_SERVER_BASE_URL` - Context server URL (Orchestrator, JourneyDesigner)
- `OPS_BASE_URL` - Operational APIs base URL (Backend)
- `NEXT_PUBLIC_*` - Frontend public API endpoints (GovernanceInsight, JourneyDesignerWeb, etc.)

**Secrets location:**
- Environment variables only (no .env file checked into Git)
- `.env.example` files provided:
  - `GovernanceInsight/.env.example` - Public API endpoints for console
  - `JourneyDesignerWeb/.env.example` - Journey API configuration
- Production: Should use secret management (AWS Secrets Manager, HashiCorp Vault, etc.) - not currently implemented

## Webhooks & Callbacks

**Incoming:**
- None - No external webhook receivers detected
- Journey Designer Web accepts POST from Orchestrator for plan execution callbacks

**Outgoing:**
- Operational API calls to mocked services (not webhooks, standard HTTP requests)
- Service-to-service communication within platform (not outbound webhooks)

## API Authentication & Headers

**Standard Headers Used:**
- `x-role` - Role-based authorization (AGENT, SUPERVISOR, ADMIN)
- `x-actor-id` - Actor identifier for audit logging
- `x-actor-type` - Actor type (service, user)
- `Content-Type: application/json` - Standard JSON APIs

**Request/Response Pattern:**
- All internal APIs return JSON with structure: `{ status, body }` or direct JSON
- Error responses: `{ message, error }` format
- Large request bodies limited to 2MB in Express middleware

---

*Integration audit: 2026-02-20*
