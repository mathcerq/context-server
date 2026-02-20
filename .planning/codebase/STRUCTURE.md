# Codebase Structure

**Analysis Date:** 2026-02-20

## Directory Layout

```
context-server/
├── .planning/                  # Planning and documentation
├── BuddyPlatform/              # Platform blueprints and architecture docs
├── BuddyAgentWeb/              # Next.js app - Agent UI for real-time calls (port 3300)
├── GovernanceInsight/          # Next.js app - Executive/operational console (port 3100)
├── JourneyDesignerWeb/         # Next.js app - Journey design UI (port 3000)
├── OrchestratorWeb/            # Next.js app - Execution plan monitoring (port 3200)
├── backend/                    # Node.js service - Context API (port 4000)
├── bff/                        # Node.js service - BFF with RBAC/masking (port 5000)
├── CapabilityRegistry/         # Node.js service - Capability governance (port 4200)
├── JourneyDesigner/            # Node.js service - Journey definition engine (port 4400)
├── Orchestrator/               # Node.js service - Execution orchestration (port 4300)
├── ResourceRegistry/           # Node.js service - Resource governance (port 4500)
├── ops-mock/                   # Node.js service - Mock operational APIs (port 4100)
├── db/                         # PostgreSQL initialization
├── scripts/                    # Utility scripts
├── docker-compose.yml          # Container orchestration
├── Makefile                    # Quick commands
└── README.md                   # Platform overview
```

## Directory Purposes

**BuddyAgentWeb:**
- Purpose: Real-time agent interface for customer calls with context, actions, and communication tools
- Contains: Next.js 14+ server/client components, API routes, hooks, utilities
- Key files: `app/call/page.tsx` (main call interface), `components/` (UI components), `lib/` (API clients)

**GovernanceInsight:**
- Purpose: Executive and operational console for platform governance, auditing, RBAC, resource management
- Contains: Next.js 14+ server/client components with app-router, middleware, authentication, API routes
- Key files: `app/dashboard/`, `app/admin/`, `app/execution/`, `app/governance/`, `app/capabilities/`, `app/journeys/`, `components/` (common UI)

**JourneyDesignerWeb:**
- Purpose: Visual interface for designing customer journeys with graph editing, validation, and simulation
- Contains: Next.js components for journey builder
- Key files: `app/journeys/`, `components/`

**OrchestratorWeb:**
- Purpose: Monitoring interface for execution plans and step status
- Contains: Next.js components for plan visualization
- Key files: `app/plans/`, `components/`

**backend:**
- Purpose: Context API service - aggregates customer data and calculates risk, lifecycle, recommendations
- Contains: Single Express.js entry point
- Key files: `src/server.js` (main service with context endpoints)

**bff:**
- Purpose: Backend-For-Frontend with MCP facade, RBAC, data masking, audit trail
- Contains: Express.js service with middleware and database integration
- Key files: `src/server.js` (MCP endpoints), `src/db.js` (PostgreSQL connection), `sql/` (migration scripts)

**CapabilityRegistry:**
- Purpose: Governed catalog of capabilities with versioning, publishing, and execution audit
- Contains: Express.js service with route handlers
- Key files: `src/server.js`, `src/routes/index.js`, `src/helpers.js`, `src/db.js`, `sql/` (schema)

**JourneyDesigner:**
- Purpose: Journey definition engine with graph validation and simulation
- Contains: Express.js service with business logic
- Key files: `src/server.js`, `src/routes/api.js`, `src/lib/rules.js`, `src/lib/jsonpath.js`, `src/db.js`, `sql/` (schema)

**Orchestrator:**
- Purpose: Execution Brain - resolves intents, creates plans, executes steps, persists events
- Contains: Express.js service with orchestration logic
- Key files: `src/server.js`, `src/db.js`, `src/migrate.js`, `sql/` (schema)

**ResourceRegistry:**
- Purpose: Governance of shared resources with versioning and binding management
- Contains: Express.js service with authorization and validation
- Key files: `src/server.js`, `src/routes/api.js`, `src/lib/authz.js`, `src/lib/validation.js`, `src/db.js`, `sql/` (schema)

**ops-mock:**
- Purpose: Mock operational APIs simulating external systems (CRM, Ticketing, Billing, Sales, Analytics)
- Contains: Express.js service with mock data endpoints
- Key files: `src/server.js`

**db:**
- Purpose: PostgreSQL database initialization and schema
- Contains: SQL initialization script
- Key files: `init.sql` (creates all tables for all services)

**scripts:**
- Purpose: Utility and automation scripts
- Contains: Shell scripts for testing, setup, cleanup

**BuddyPlatform:**
- Purpose: Platform-level documentation and architecture blueprints
- Contains: Architecture diagrams, integration matrix, runbooks
- Key files: `README.md`, `blueprint.v2.json`, `architecture.mmd`, `integration-matrix.md`

## Key File Locations

**Entry Points:**

- **BFF Service:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/bff/src/server.js` - MCP endpoints with RBAC
- **Backend Service:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/backend/src/server.js` - Context aggregation
- **Orchestrator Service:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/Orchestrator/src/server.js` - Execution orchestration
- **Journey Designer Service:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/JourneyDesigner/src/server.js` - Journey definition
- **Capability Registry Service:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/CapabilityRegistry/src/server.js` - Capability governance
- **Resource Registry Service:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/ResourceRegistry/src/server.js` - Resource governance
- **Governance Insight Frontend:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/GovernanceInsight/app/layout.tsx` with middleware at `GovernanceInsight/middleware.ts`
- **Buddy Agent Web Frontend:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/BuddyAgentWeb/app/` (Next.js app router)

**Configuration:**

- **Governance Insight Auth:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/GovernanceInsight/middleware.ts` (session checking)
- **Governance Insight API Clients:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/GovernanceInsight/lib/api.ts` (fetch wrappers)
- **Governance Insight Auth Library:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/GovernanceInsight/lib/auth/` (authentication utilities)
- **Docker Compose:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/docker-compose.yml` (all service definitions)
- **Makefile:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/Makefile` (quick commands)

**Core Logic:**

- **Context Building:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/backend/src/server.js` (buildSnapshot, calculateRisk, buildTimeline, buildAlerts, buildRecommendedActions functions)
- **RBAC & Masking:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/bff/src/server.js` (sanitizeSnapshotForRole, roleFromHeader, maskCpf functions)
- **Audit Trail:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/bff/src/server.js` (audit function, integration with BFF endpoints)
- **Journey Validation:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/JourneyDesigner/src/lib/rules.js` (validation rules)
- **JSONPath Evaluation:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/JourneyDesigner/src/lib/jsonpath.js` (journey node path resolution)
- **Resource Authorization:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/ResourceRegistry/src/lib/authz.js` (permission checks)

**Testing:**

- **API Tests:** Makefile targets run integration test scripts for each service
- **Test Scripts:** `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/scripts/` directory
- **No unit tests detected in core services** - smoke tests via Makefile

## Naming Conventions

**Files:**

- Backend services: `src/server.js` (main entry), `src/db.js` (database connection), `src/routes/` (route handlers), `src/lib/` (utilities), `src/migrate.js` (schema migrations)
- Frontend: App-router pattern with `app/[feature]/page.tsx` for pages, `components/` for reusable UI, `lib/` for utilities and API clients, `hooks/` for custom React hooks
- Database files: `sql/` directory for migration scripts
- Configuration: `.env.example` for environment template, `tsconfig.json` for TypeScript, `next.config.mjs` for Next.js

**Directories:**

- Lowercase plural for resource collections: `routes/`, `components/`, `sql/`, `scripts/`
- Kebab-case for multi-word service names: `BuddyAgentWeb`, `JourneyDesigner`, `CapabilityRegistry`, `ResourceRegistry`, `OrchestratorWeb`, `JourneyDesignerWeb`, `GovernanceInsight`
- PascalCase for service class-style naming
- Bracket notation for dynamic routes in Next.js: `[paramName]/`, `[...slug]`

## Where to Add New Code

**New REST Endpoint (Backend Service):**
- Implementation: Add handler in `service/src/server.js` or create route file in `service/src/routes/`
- Database migrations: Add to `service/sql/` with sequential numbering
- Pattern: Use Express.js with async/await, error handling with try-catch, return JSON with status codes
- Example: Backend services define endpoints directly in server.js or via imported route modules

**New Frontend Page (Governance Insight):**
- Implementation: Create `GovernanceInsight/app/[feature]/[optional-dynamic]/page.tsx`
- Styling: Use Tailwind CSS classes from `tailwind.config.ts`
- Components: Import from `GovernanceInsight/components/`
- API calls: Use functions from `GovernanceInsight/lib/api.ts`
- Auth: Wrap with session check from middleware
- Example: `GovernanceInsight/app/dashboard/page.tsx` shows pattern for data fetching and layout

**New Component (Frontend):**
- Implementation: Create `[App]/components/ComponentName.tsx` (or `/components/ComponentName/index.tsx` for complex)
- Pattern: Export default component, use TypeScript with explicit types
- Styling: Classnames from Tailwind, use tailwind.config.ts for theme colors
- Example: `GovernanceInsight/components/sidebar.tsx`, `status-badge.tsx`

**New Database Table:**
- Creation: Add to `db/init.sql` with CREATE TABLE IF NOT EXISTS
- Service-specific: Each service may add tables in its own migration script (e.g., `Orchestrator/sql/`, `JourneyDesigner/sql/`)
- Pattern: Include id, created_at, updated_at for audit; use JSONB for flexible data

**New Utility/Helper:**
- Shared backend utilities: Create in `service/src/lib/[utility].js`
- Frontend utilities: Create in `[App]/lib/[utility].ts`
- Pattern: Export named functions, document parameters and return types
- Example: `bff/src/server.js` defines utility functions (maskCpf, roleFromHeader, audit) inline or separately

**New Service (New Microservice):**
1. Create directory `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/[ServiceName]/`
2. Add `package.json` with Express dependency
3. Add `src/server.js` with app initialization and routes
4. Add `Dockerfile` with Node.js base image
5. Add `docker-compose.yml` service definition with PORT, ENV vars, volumes, depends_on
6. Add `sql/` directory for schema if database-backed
7. Register health check endpoint (`GET /health`)
8. Update root `Makefile` with service test target
9. Pattern: Follow existing service structure (server.js → routes → handlers → db calls)

## Special Directories

**`.planning/`:**
- Purpose: Documentation and analysis of codebase
- Generated: Yes (created by GSD mapping tool)
- Committed: Yes (part of repo)
- Contents: ARCHITECTURE.md, STRUCTURE.md, CONVENTIONS.md, TESTING.md, CONCERNS.md, STACK.md, INTEGRATIONS.md

**`node_modules/`:**
- Purpose: NPM dependencies
- Generated: Yes (via npm install)
- Committed: No (in .gitignore)

**`dist/` or `.next/`:**
- Purpose: Build output
- Generated: Yes (npm run build)
- Committed: No (in .gitignore)

**`BuddyPlatform/`:**
- Purpose: Platform-level architecture and documentation (not code)
- Generated: No
- Committed: Yes
- Contents: Blueprints, diagrams, runbooks

**`scripts/`:**
- Purpose: Automation and testing scripts
- Generated: No
- Committed: Yes
- Usage: Called from Makefile targets

**`sql/` (per service):**
- Purpose: Database migration scripts
- Generated: No (manually created as migrations)
- Committed: Yes
- Pattern: Sequential naming or explicit versioning

---

*Structure analysis: 2026-02-20*
