# Summary: 02-02 — Clone repo, create .env, verify stack

## Status: COMPLETE

## What Was Done

### Task 1: Clone repository and create production .env
- Cloned repo to `/opt/context-server/` via HTTPS + GitHub PAT (private repo)
- Created `.env` with strong DB_PASSWORD (openssl rand -base64 24) and all NEXT_PUBLIC_* URLs pointing to 72.61.52.70
- Verified `docker compose config | grep -c "restart"` returned 12

### Task 2: Build and start all services
- VPS has 31GB RAM — used docker compose build (completed in 46s)
- Resolved 3 port conflicts with host processes:
  - Port 5432 (PostgreSQL): removed db port mapping entirely (internal-only access)
  - Port 3000 (unknown): remapped journey-designer-web to host port 3400
  - Port 4000 (unknown): remapped backend to host port 4600
- All 12/12 containers running after docker compose up -d

### Verification Results
- **DB schema**: 25 tables created from init.sql
- **Volume persistence**: buddy_db_data survived full down/up cycle (schema intact)
- **Inter-service connectivity**: bff→backend, orchestrator→capability-registry, journey-designer→backend all return `{"status":"ok"}`
- **Restart policies**: all 12 services have restart: unless-stopped

## Deviations

| Deviation | Type | Impact |
|-----------|------|--------|
| Host PostgreSQL on port 5432 | auto-fix | Removed db port mapping — internal-only access sufficient |
| Host process on port 3000 | auto-fix | Remapped journey-designer-web to host:3400→container:3000 |
| Host process on port 4000 | auto-fix | Remapped backend to host:4600→container:4000 |
| NEXT_PUBLIC_CONTEXT updated to port 4600 | auto-fix | Updated .env on VPS to match new backend port |
| 25 tables (not 5 as plan estimated) | discovery | init.sql creates full schema, plan underestimated table count |
| deploy user has no sudo access | discovery | All VPS admin tasks require root login separately |

## Commits

- `9562e6a` — fix(02-02): remove db port mapping — host PostgreSQL occupies 5432
- `d813b71` — fix(02-02): remap journey-designer-web to port 3400 — host port 3000 occupied
- `1141e10` — fix(02-02): remap backend to port 4600 — host port 4000 occupied

## Port Mapping (Final State)

| Service | Host Port | Container Port |
|---------|-----------|----------------|
| governance-insight | 3100 | 3100 |
| orchestrator-web | 3200 | 3200 |
| buddy-agent-web | 3300 | 3300 |
| journey-designer-web | 3400 | 3000 |
| backend (context) | 4600 | 4000 |
| ops-mock | 4100 | 4100 |
| capability-registry | 4200 | 4200 |
| orchestrator | 4300 | 4300 |
| journey-designer | 4400 | 4400 |
| resource-registry | 4500 | 4500 |
| bff | 5000 | 5000 |
| db | — | 5432 |
