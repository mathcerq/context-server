# Technology Stack

**Analysis Date:** 2026-02-20

## Languages

**Primary:**
- JavaScript (Node.js) - Backend services, APIs, BFF, Orchestrator, registries
- TypeScript - Frontend applications, type-safe development (GovernanceInsight)
- JSX/TSX - React components in Next.js applications

**Secondary:**
- SQL - PostgreSQL database queries, initialization scripts

## Runtime

**Environment:**
- Node.js 20 (Alpine) - All Node.js services use `node:20-alpine` Docker image
- Next.js runtime - Frontend applications

**Package Manager:**
- npm - Primary package manager for all services
- Lockfile: `package-lock.json` (implicit, standard npm)

## Frameworks

**Core:**
- Express.js 4.21.2 - HTTP server framework for all backend services (`backend`, `bff`, `Orchestrator`, `CapabilityRegistry`, `ResourceRegistry`, `JourneyDesigner`, `ops-mock`)
- Next.js 14.2.15 - Full-stack React framework for web frontends (`OrchestratorWeb`, `JourneyDesignerWeb`, `GovernanceInsight`, `BuddyAgentWeb`)
- React 18.3.1 - UI library for Next.js applications
- React DOM 18.3.1 - DOM rendering for React applications

**Frontend Utilities:**
- React Hook Form 7.53.2 - Form state management and validation (`GovernanceInsight`)
- Zod 3.23.8 - TypeScript-first schema validation (`GovernanceInsight`)
- TanStack React Query 5.59.20 - Data fetching and caching for API calls (`GovernanceInsight`)
- ReactFlow 11.11.4 - Interactive flow/graph visualization for journey designer (`JourneyDesignerWeb`)
- Recharts 2.13.3 - Composable charting library for analytics (`GovernanceInsight`)
- Lucide React 0.469.0 - Icon library (`GovernanceInsight`)
- Hook Form Resolvers 3.9.0 - Integration between React Hook Form and Zod validation (`GovernanceInsight`)

**Styling:**
- Tailwind CSS 3.4.17 - Utility-first CSS framework (all Next.js applications)
- PostCSS 8.4.49 - CSS transformer pipeline
- Autoprefixer 10.4.20 - Vendor prefix auto-generation for CSS

**Build/Dev:**
- TypeScript 5.7.2 - TypeScript compiler for type checking (`GovernanceInsight`)
- @types/node 22.10.2 - Type definitions for Node.js
- @types/react 18.3.14 - React type definitions
- @types/react-dom 18.3.5 - React DOM type definitions

**Backend Utilities:**
- dotenv 16.4.7 - Environment variable management (all backend services)
- pg 8.13.1 - PostgreSQL client for database connections (`bff`, `Orchestrator`, `CapabilityRegistry`, `ResourceRegistry`, `JourneyDesigner`)
- crypto - Native Node.js module for hashing and tokenization

## Key Dependencies

**Critical:**
- Express.js - Core HTTP routing and middleware for all backend APIs
- Next.js - Full-stack React framework enabling both frontend and backend capabilities
- React - UI component library for all web frontends
- PostgreSQL (pg driver) - Data persistence for user sessions, customer context, audit trails, and service state

**Infrastructure:**
- dotenv - Configuration management from environment variables
- React Query - Efficient data fetching and state management for frontend APIs
- Tailwind CSS - Consistent styling across all web applications
- ReactFlow - Interactive journey and flow diagram visualization

## Configuration

**Environment:**
- Configuration via environment variables loaded with `dotenv` at service startup
- Required env vars per service:
  - Backend: `PORT` (4000), `OPS_BASE_URL` (http://ops-mock:4100)
  - BFF: `PORT` (5000), `BACKEND_BASE_URL` (http://backend:4000), `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
  - Orchestrator: `PORT` (4300), `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `CAPABILITY_REGISTRY_BASE_URL`, `CONTEXT_SERVER_BASE_URL`
  - CapabilityRegistry: `PORT` (4200), `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
  - ResourceRegistry: `PORT` (4500), `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
  - JourneyDesigner: `PORT` (4400), `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `CAPABILITY_REGISTRY_BASE_URL`, `CONTEXT_SERVER_BASE_URL`
  - OrchestratorWeb: `ORCH_INTERNAL_BASE_URL` (internal service URL)
  - JourneyDesignerWeb: `NEXT_PUBLIC_JOURNEY_API`, `JOURNEY_API_INTERNAL`
  - GovernanceInsight: `NEXT_PUBLIC_API_BASE`, `NEXT_PUBLIC_MCP_BFF`, `NEXT_PUBLIC_ORCH`, `NEXT_PUBLIC_REGISTRY`, `NEXT_PUBLIC_JOURNEY`, `NEXT_PUBLIC_CONTEXT`

**Build:**
- Docker (Dockerfile per service):
  - Node.js services: Alpine node:20 base, install omitting dev deps for production
  - Next.js services: node:20 base, full build with npm run build, expose port with hostname 0.0.0.0
- docker-compose.yml: Orchestrates all 11 services with health checks and internal networking

**TypeScript:**
- tsconfig.json in `GovernanceInsight`:
  - Target: ES2022
  - Module: esnext with bundler resolution
  - Strict mode enabled
  - Path aliases: `@/*` maps to root directory for clean imports

## Platform Requirements

**Development:**
- Node.js 20 or later
- Docker and Docker Compose
- npm for package management
- Makefile for convenient commands (`make up`, `make down`, `make logs`, etc.)

**Production:**
- Docker container runtime for all services
- PostgreSQL 16 database (pgvector extension) for vector similarity and traditional storage
- Port exposure: Frontend apps on 3000-3300, APIs on 4000-4500, BFF on 5000
- Internal service-to-service communication via Docker Compose networking on standard ports

**Database:**
- PostgreSQL 16 with pgvector extension (`pgvector/pgvector:pg16`)
- Initialization SQL schema: `/db/init.sql` with tables for customers, products, interactions, context snapshots, and audit trails
- Health check: `pg_isready` command validates readiness before dependent services start

---

*Stack analysis: 2026-02-20*
