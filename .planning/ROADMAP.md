# Roadmap: Buddy Platform — Deploy & CI/CD

## Overview

This milestone takes the Buddy Platform (11 microservices already running in Docker Compose) from manual deployment to fully automated CI/CD. Starting with the SSH foundation that gates everything else, the work progresses through VPS environment preparation, GitHub Actions pipeline automation, and Next.js production hardening — ending with every push to main deploying all services to the server without human intervention.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: SSH Foundation** - Establish secure, authenticated SSH connectivity from GitHub Actions to the VPS
- [x] **Phase 2: VPS Environment** - Harden the server environment before the first automated deploy runs
- [ ] **Phase 3: CI/CD Pipeline** - Wire up GitHub Actions to deploy automatically on push to main
- [ ] **Phase 4: Production Hardening** - Convert Next.js frontends to production builds with correct env vars

## Phase Details

### Phase 1: SSH Foundation
**Goal**: GitHub Actions can securely authenticate and run commands on the VPS via SSH
**Depends on**: Nothing (first phase)
**Requirements**: SSH-01, SSH-02, SSH-03
**Success Criteria** (what must be TRUE):
  1. An ED25519 SSH key pair exists; the private key is stored as `VPS_SSH_KEY` in GitHub Secrets alongside `VPS_HOST` and `VPS_USER`
  2. A dedicated deploy user exists on the server with membership in the `docker` group and the public key in `authorized_keys`
  3. Running `ssh deploy@72.61.52.70 "echo ok"` from a GitHub Actions step exits 0 without password prompts
**Plans**: 2 plans

Plans:
- [x] 01-01-PLAN.md — Create SSH test workflow and setup helper script
- [x] 01-02-PLAN.md — Execute manual SSH setup and verify GitHub Actions connectivity

### Phase 2: VPS Environment
**Goal**: The VPS has a production-safe state — real credentials, named volumes, and restart policies — before the first automated deploy touches it
**Depends on**: Phase 1
**Requirements**: SERV-01, SERV-02, SERV-03, HARD-03
**Success Criteria** (what must be TRUE):
  1. A `.env` file exists at `/opt/context-server/.env` on the VPS with non-default database credentials and all runtime secrets; it is absent from the git repository
  2. All 11 services in `docker-compose.yml` have `restart: unless-stopped` so they survive VPS reboots
  3. Running `docker compose up -d` for the first time creates the PostgreSQL schema from `db/init.sql` and the `buddy_db_data` named volume persists across container restarts
  4. All backend services can reach each other using the correct environment variable URLs defined in `.env`
**Plans**: 2 plans

Plans:
- [x] 02-01-PLAN.md — Add restart policies and variable substitution to docker-compose.yml
- [x] 02-02-PLAN.md — Clone repo on VPS, create production .env, verify DB init and inter-service connectivity

### Phase 3: CI/CD Pipeline
**Goal**: Every push to main automatically deploys all services to the VPS without manual steps
**Depends on**: Phase 2
**Requirements**: PIPE-01, PIPE-02, PIPE-03, PIPE-04, PIPE-05
**Success Criteria** (what must be TRUE):
  1. A push to the `main` branch triggers a GitHub Actions workflow run within seconds; no manual action is required
  2. The workflow SSHes into the VPS and sequentially executes `git pull`, `docker compose build`, and `docker compose up -d --remove-orphans`
  3. Re-running the workflow (idempotent deploy) leaves all services running correctly without data loss or port conflicts
  4. If a second push arrives while a deploy is in progress, the older workflow run is cancelled and the newer one proceeds
**Plans**: TBD

Plans:
- [ ] 03-01: Author `.github/workflows/deploy.yml` with SSH deploy and concurrency control
- [ ] 03-02: Write and validate `scripts/deploy.sh` with build throttling and disk cleanup

### Phase 4: Production Hardening
**Goal**: All four Next.js frontends run production builds and call the correct server URLs from the user's browser
**Depends on**: Phase 3
**Requirements**: HARD-01, HARD-02
**Success Criteria** (what must be TRUE):
  1. Each of the four Next.js Dockerfile definitions runs `npm run build && npm start` (not `npm run dev`); no development server is present in any running frontend container
  2. All `NEXT_PUBLIC_*` environment variables in the four frontend services resolve to `http://72.61.52.70:PORT` — not `localhost` — meaning API calls from the user's browser reach the correct VPS endpoints
**Plans**: TBD

Plans:
- [ ] 04-01: Update all 4 Next.js Dockerfiles to production mode with correct build args for `NEXT_PUBLIC_*` variables

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. SSH Foundation | 2/2 | Complete | 2026-02-20 |
| 2. VPS Environment | 2/2 | Complete | 2026-02-20 |
| 3. CI/CD Pipeline | 0/2 | Not started | - |
| 4. Production Hardening | 0/1 | Not started | - |
