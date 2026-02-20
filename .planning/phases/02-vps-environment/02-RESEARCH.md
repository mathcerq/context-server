# Phase 2: VPS Environment - Research

**Researched:** 2026-02-20
**Domain:** Docker Compose production configuration, PostgreSQL initialization, environment variable management, Linux filesystem permissions
**Confidence:** HIGH

---

## Summary

Phase 2 prepares the VPS for a production-safe first deploy. It has four concrete sub-problems: (1) create the production `.env` file on the server with non-default credentials, (2) add `restart: unless-stopped` to all 11 services in `docker-compose.yml`, (3) ensure PostgreSQL initializes from `db/init.sql` on the first `docker compose up -d` and the named volume persists, and (4) ensure all backend services can reach each other via the environment variable URLs defined in `.env`.

The existing `docker-compose.yml` is structurally sound: the `db` service already has a healthcheck and all DB-dependent services already use `condition: service_healthy`. The named volume `buddy_db_data` is already declared at the top-level `volumes` section. What is missing is: (a) all services lack `restart: unless-stopped`, (b) all environment variables are hardcoded inline with development defaults (e.g., `DB_PASSWORD: buddy`), and (c) there is no mechanism to substitute production credentials into containers from a server-side `.env` file without committing that file to git.

The standard approach for this stack is: modify `docker-compose.yml` to use variable substitution (`${DB_PASSWORD}`) instead of hardcoded values for credentials and port-sensitive vars, then place a single `.env` file at `/opt/context-server/.env` on the server. Docker Compose automatically reads the `.env` file in the same directory as the compose file when running `docker compose up -d`, providing all substitution values. The `.env` file already appears in `.gitignore` at the repo root.

**Primary recommendation:** Replace all hardcoded credential values in `docker-compose.yml` with `${VARIABLE}` interpolation, add `restart: unless-stopped` to all 11 services, and create `/opt/context-server/.env` on the server with production secrets. The named volume and PostgreSQL init are already correctly configured and need no changes.

---

## Standard Stack

### Core

| Tool | Version | Purpose | Why Standard |
|------|---------|---------|--------------|
| Docker Compose V2 | Already installed on VPS | Orchestrate all 11 services | Already in use; `docker compose` space syntax confirmed |
| `.env` file (Compose root) | N/A (filesystem artifact) | Provide variable substitution values to Compose | Docker Compose V2 auto-loads `.env` from project directory — no extra config needed |
| `restart: unless-stopped` | Compose spec (current) | Auto-restart containers on failure and after VPS reboot | Standard production restart policy; preferred over `always` because manual stops are respected |
| `pgvector/pgvector:pg16` | Already in compose | PostgreSQL 16 with pgvector extension | Already in use; no change needed |
| `buddy_db_data` named volume | Already declared | Persist PostgreSQL data across container/VPS restarts | Already correctly configured in compose file |

### Supporting

| Tool | Version | Purpose | When to Use |
|------|---------|---------|-------------|
| `scp` or `ssh` heredoc | OS built-in | Create `/opt/context-server/.env` on VPS | One-time manual step before first deploy |
| `chmod 600` | OS built-in | Restrict `.env` file permissions on server | Set after creating `.env` — prevents other OS users from reading credentials |
| `chown deploy:deploy` | OS built-in | Set deploy user as owner of `/opt/context-server/` | Ensures deploy user can `git pull` and `docker compose up -d` without sudo |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Root `.env` file with `${VAR}` interpolation | `env_file:` attribute per service | Root `.env` is simpler — one file, one place; `env_file:` per service requires listing the file on every service and is error-prone if you add a service and forget to add `env_file:` |
| Root `.env` file with `${VAR}` interpolation | Docker Secrets (swarm-mode) | Docker Secrets requires Docker Swarm mode, which this project does not use; `.env` file is the correct approach for Compose on a single server |
| `restart: unless-stopped` | `restart: always` | `unless-stopped` respects manual stops (e.g., `docker compose stop` for maintenance); `always` restarts even after a manual stop, which makes maintenance harder |
| `restart: unless-stopped` | `restart: on-failure` | `on-failure` only restarts on non-zero exit codes; VPS reboots require the container to start from a stopped state, which `on-failure` does not handle — only `unless-stopped` and `always` restart after a reboot |

---

## Architecture Patterns

### How Docker Compose Reads `.env`

Docker Compose V2 has a specific, documented behavior for the root `.env` file:

```
RESOLUTION ORDER (highest wins):
1. Shell environment variables (set on the host before running docker compose)
2. ${VARIABLE} in compose file resolved from .env (in same directory as docker-compose.yml)
3. Explicit values hardcoded in compose file (e.g., DB_PASSWORD: buddy)
```

The root `.env` file is a **substitution source**, not a container injection source. It provides values that get interpolated into `${VARIABLE}` references in `docker-compose.yml`. Once Docker Compose substitutes values from `.env`, those resolved values are passed to containers as environment variables.

This means: if `docker-compose.yml` has `DB_PASSWORD: ${DB_PASSWORD}` and `.env` has `DB_PASSWORD=secret123`, the container receives `DB_PASSWORD=secret123`. This is the correct pattern for this phase.

**Critically:** The `.env` file must be placed in the same directory as `docker-compose.yml` — which is `/opt/context-server/` on the VPS (the project root). Docker Compose reads it automatically with no additional configuration required.

### Pattern 1: Variable Substitution in docker-compose.yml

**What:** Replace hardcoded credential values with `${VARIABLE_NAME}` references. Docker Compose resolves these from the `.env` file at startup.

**When to use:** For any value that differs between development and production, or that is a secret.

**What to parametrize (concrete list from this codebase):**

All DB-using services currently have hardcoded `DB_PASSWORD: buddy` and `POSTGRES_PASSWORD: buddy`. These must become substitutions:

```yaml
# BEFORE (hardcoded - in current docker-compose.yml)
environment:
  DB_HOST: db
  DB_PORT: 5432
  DB_NAME: buddy
  DB_USER: buddy
  DB_PASSWORD: buddy

# AFTER (substituted from .env)
environment:
  DB_HOST: db
  DB_PORT: 5432
  DB_NAME: ${DB_NAME:-buddy}
  DB_USER: ${DB_USER:-buddy}
  DB_PASSWORD: ${DB_PASSWORD}
```

The `:-buddy` default syntax means: use the `.env` value if present, otherwise fall back to `buddy` (safe for local dev without `.env`). `DB_PASSWORD` has no default — if the `.env` file is missing on the server, `docker compose up` will fail with an unset variable error, which is the desired behavior (fail loudly rather than start with an insecure default).

### Pattern 2: Adding `restart: unless-stopped` to All Services

**What:** Add a single line to every service definition. Position it after the service's `ports:` block.

**Affected services (all 11):** `resource-registry`, `governance-insight`, `journey-designer-web`, `buddy-agent-web`, `orchestrator-web`, `journey-designer`, `orchestrator`, `capability-registry`, `ops-mock`, `db`, `backend`, `bff`

```yaml
# Example — add to every service
services:
  backend:
    build:
      context: ./backend
    container_name: buddy-backend
    restart: unless-stopped       # ADD THIS LINE
    environment:
      PORT: 4000
      OPS_BASE_URL: http://ops-mock:4100
    ports:
      - "4000:4000"
    depends_on:
      ops-mock:
        condition: service_started
```

**Note on the `db` service:** Add `restart: unless-stopped` to it too. If PostgreSQL restarts (e.g., after an OOM event), it will restart and the named volume will still contain all data. The `buddy_db_data` volume lifecycle is independent of container lifecycle.

### Pattern 3: Production `.env` File Structure

**What:** A single file at `/opt/context-server/.env` on the VPS. Never committed to git. Contains all secrets and production-specific values that override the defaults in `docker-compose.yml`.

**Minimum required content** (derived from reading all services in `docker-compose.yml`):

```bash
# /opt/context-server/.env
# Created manually on the server — NEVER commit to git

# === PostgreSQL Credentials ===
POSTGRES_DB=buddy
POSTGRES_USER=buddy
DB_NAME=buddy
DB_USER=buddy
DB_PASSWORD=<STRONG_PASSWORD_HERE>

# === Service Port Definitions (can keep defaults) ===
# These are already hardcoded in compose; include here for explicitness
# Changing ports here alone won't help unless compose is also updated

# === Inter-service URLs ===
# These are already hardcoded to Docker service names in compose;
# included here only if compose is updated to use substitution
# (see "NEXT_PUBLIC variables" section below for the critical ones)

# === NEXT_PUBLIC Frontend URLs ===
# These MUST use the VPS public IP — the browser calls these directly
NEXT_PUBLIC_API_BASE=http://72.61.52.70:4500
NEXT_PUBLIC_MCP_BFF=http://72.61.52.70:5000
NEXT_PUBLIC_ORCH=http://72.61.52.70:4300
NEXT_PUBLIC_REGISTRY=http://72.61.52.70:4200
NEXT_PUBLIC_JOURNEY=http://72.61.52.70:4400
NEXT_PUBLIC_CONTEXT=http://72.61.52.70:4000
NEXT_PUBLIC_JOURNEY_API=http://72.61.52.70:4400/api
```

### Pattern 4: Deploy User Permissions for `/opt/context-server`

**What:** The deploy user must own the project directory so they can run `git pull` and `docker compose up -d` without sudo.

**Commands to run as root on VPS (one-time setup):**

```bash
# Create the project directory if it does not exist
mkdir -p /opt/context-server

# Clone the repository as root or set up git access
# (if cloning now, the next steps fix ownership)
git clone https://github.com/maxcardoso-git/context-server /opt/context-server

# Transfer ownership to the deploy user
chown -R deploy:deploy /opt/context-server

# Verify
ls -la /opt/ | grep context-server
# Expected: drwxr-xr-x 2 deploy deploy ... context-server
```

After this, the deploy user can `git pull` and `docker compose up -d` from within `/opt/context-server` without needing sudo.

### Pattern 5: Creating the `.env` File on the Server

**Two approaches (both valid):**

**Approach A: SSH heredoc (from local machine)**
```bash
ssh deploy@72.61.52.70 "cat > /opt/context-server/.env" << 'EOF'
DB_PASSWORD=<your_production_password>
NEXT_PUBLIC_API_BASE=http://72.61.52.70:4500
NEXT_PUBLIC_MCP_BFF=http://72.61.52.70:5000
NEXT_PUBLIC_ORCH=http://72.61.52.70:4300
NEXT_PUBLIC_REGISTRY=http://72.61.52.70:4200
NEXT_PUBLIC_JOURNEY=http://72.61.52.70:4400
NEXT_PUBLIC_CONTEXT=http://72.61.52.70:4000
NEXT_PUBLIC_JOURNEY_API=http://72.61.52.70:4400/api
EOF
ssh deploy@72.61.52.70 "chmod 600 /opt/context-server/.env"
```

**Approach B: Interactive on the server**
```bash
ssh deploy@72.61.52.70
nano /opt/context-server/.env
# Paste content, save
chmod 600 /opt/context-server/.env
```

Both approaches result in the same file. Approach A is better for scripted documentation; Approach B is simpler for one-time manual setup.

### Recommended Project Structure on VPS

```
/opt/context-server/          # owned by deploy:deploy
├── .env                      # production secrets — chmod 600, NOT in git
├── docker-compose.yml        # from git — has ${VAR} substitutions
├── db/
│   └── init.sql              # from git — mounted into pg container
├── backend/                  # from git
├── bff/                      # from git
├── ...                       # all other service directories
└── ...

/var/lib/docker/volumes/
└── context-server_buddy_db_data/   # Docker-managed named volume
    └── _data/                      # PostgreSQL data files
```

### Anti-Patterns to Avoid

- **Hardcoding `DB_PASSWORD: buddy` in `docker-compose.yml` committed to git:** The current state is insecure. Any repository viewer can read the production credentials. Replace with `${DB_PASSWORD}`.
- **Using `docker compose down -v` anywhere in a deploy or maintenance script:** The `-v` flag destroys the `buddy_db_data` named volume, wiping the entire database. Use `docker compose down` (no `-v`) or, preferably, `docker compose up -d --build` without a prior `down`.
- **Placing `.env` inside a service subdirectory:** The root `.env` must be in the same directory as `docker-compose.yml`. Placing it in e.g. `/opt/context-server/backend/.env` does nothing for Compose variable substitution.
- **Setting `NEXT_PUBLIC_*` vars to `http://localhost:PORT` in production:** `localhost` in a browser refers to the user's machine, not the VPS. These must use `http://72.61.52.70:PORT`. However, note that `NEXT_PUBLIC_*` variables in Next.js are baked into the client bundle at **build time**. Environment variables passed at container runtime have no effect on already-built Next.js bundles. This is a Phase 4 concern (Production Hardening) — it requires Docker build args. Phase 2 scope is only the server-side `.env` and restart policies.
- **Not setting `restart: unless-stopped` on the `db` service:** PostgreSQL needs to restart too. An un-restarted database service after a VPS reboot or OOM event leaves all backend services unable to connect.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Credential injection into containers | Custom secrets-copying entrypoint scripts | Docker Compose `.env` file + `${VAR}` interpolation | Built into Compose V2; zero additional tooling; well-documented behavior |
| Container auto-restart | Systemd unit files wrapping Docker | `restart: unless-stopped` in Compose | Native Compose feature; tested behavior; one line per service |
| PostgreSQL schema initialization | Custom init scripts with `pg_isready` loops | `db/init.sql` mounted to `/docker-entrypoint-initdb.d/` | Already correctly configured; Docker's official PostgreSQL image handles this automatically |
| Service dependency ordering | Custom health-check scripts | `depends_on: condition: service_healthy` + `healthcheck:` | Already correctly configured in `docker-compose.yml`; the `db` healthcheck uses `pg_isready` |

**Key insight:** The existing `docker-compose.yml` already has the correct structural patterns (named volume, healthcheck on `db`, `condition: service_healthy` on DB-dependent services). Phase 2 requires surgical edits — not a redesign.

---

## Common Pitfalls

### Pitfall 1: `NEXT_PUBLIC_*` Variables Set in `.env` Won't Affect Already-Built Next.js Bundles

**What goes wrong:** The production `.env` includes `NEXT_PUBLIC_API_BASE=http://72.61.52.70:4500`. The GovernanceInsight and JourneyDesignerWeb containers start with this value in their environment. But the Next.js client bundle still calls `localhost:4500` because `NEXT_PUBLIC_*` variables are baked into the bundle at build time.

**Why it happens:** Next.js inlines `NEXT_PUBLIC_*` variables into the client-side JavaScript bundle during `next build`. Runtime environment variables (passed via Docker `environment:` or `.env`) do not affect an already-built bundle. This is documented Next.js behavior.

**How to avoid:** Phase 2 should parametrize `NEXT_PUBLIC_*` variables in `docker-compose.yml` using `${NEXT_PUBLIC_VAR}` interpolation and set them in `.env`, but the actual production URL fix requires Docker build args (`ARG` in Dockerfile + `build.args` in Compose). This is addressed in Phase 4 (Production Hardening). For Phase 2, include the `NEXT_PUBLIC_*` variables in `.env` anyway so the infrastructure is ready for Phase 4 to use.

**Warning signs:** Browser console shows `CORS error` or `ERR_CONNECTION_REFUSED` to `localhost:PORT` from the deployed frontend.

---

### Pitfall 2: `init.sql` Skipped Because Named Volume Already Has Data

**What goes wrong:** The PostgreSQL container starts, but `db/init.sql` never runs. Tables are not created. Services that query the DB fail immediately.

**Why it happens:** The PostgreSQL Docker image only executes scripts in `/docker-entrypoint-initdb.d/` when the data directory (`/var/lib/postgresql/data`) is empty. If the `buddy_db_data` volume already exists and contains data from a previous run, initialization is skipped. This is intentional behavior (prevents overwriting existing data).

**How to avoid:**
- On the VPS this is a fresh server — the `buddy_db_data` volume does not exist yet. First `docker compose up -d` will trigger `init.sql` execution automatically.
- NEVER run `docker compose down -v` after the first deploy. That destroys the volume and requires manual re-initialization.
- The `init.sql` uses `IF NOT EXISTS` and `ON CONFLICT DO NOTHING` — it is idempotent and safe to run multiple times, but it will NOT be re-run by Docker automatically after first initialization.

**How to verify:** After first `docker compose up -d`:
```bash
docker exec buddy-db psql -U buddy -d buddy -c "\dt"
# Expected: lists customers, product_instances, interaction_events, context_snapshots, audit_trail
docker exec buddy-db psql -U buddy -d buddy -c "SELECT count(*) FROM customers;"
# Expected: 2 (the two seed rows inserted by init.sql)
```

**Warning signs:** Services log `relation "customers" does not exist` or similar errors immediately after first deploy.

---

### Pitfall 3: Variable Substitution Syntax Error in docker-compose.yml

**What goes wrong:** Docker Compose fails to start with `variable is not set. Defaulting to a blank string` or a harder error like `invalid interpolation format`.

**Why it happens:** Docker Compose uses `${VAR}` syntax for substitution. Common mistakes:
- Using bash-style `$VAR` without braces (works in some contexts but is inconsistent)
- Forgetting to define a variable in `.env` that has no default value in the compose file
- Extra whitespace around `=` in `.env` file (e.g., `DB_PASSWORD = secret` instead of `DB_PASSWORD=secret`)

**How to avoid:**
- Always use `${VAR}` with braces in `docker-compose.yml`
- Use `${VAR:-default}` for optional variables with safe defaults (e.g., `${DB_NAME:-buddy}`)
- Use `${VAR}` without default for mandatory secrets — this causes `docker compose config` to fail visibly if the value is missing
- Validate substitution before deploying: `docker compose config` (with the `.env` file present) renders the fully-resolved compose file; review it to confirm all variables resolved correctly
- In `.env`, never use spaces around `=`

**Warning signs:**
```
WARN[0000] The "DB_PASSWORD" variable is not set. Defaulting to a blank string.
```
This means `.env` is missing the variable or the file is not being read.

---

### Pitfall 4: `.env` File Not in Project Root on VPS

**What goes wrong:** `docker compose up -d` reads environment variables from the running shell (all empty) instead of from the `.env` file. DB services start with `DB_PASSWORD=` (blank), and PostgreSQL either fails or starts with an empty password.

**Why it happens:** Docker Compose reads the `.env` file from the **current working directory** when `docker compose` is invoked, not from the location of `docker-compose.yml`. If the deploy command runs `docker compose -f /opt/context-server/docker-compose.yml up -d` from a different directory, the `.env` file at `/opt/context-server/.env` is NOT read automatically.

**How to avoid:**
- Deploy commands must `cd /opt/context-server` before running `docker compose up -d` (not just specify `-f` flag from another directory)
- Verify: `docker compose config` (run from `/opt/context-server/`) should show resolved values; variables should not be blank
- Alternative: use `docker compose --env-file /opt/context-server/.env up -d` if the working directory is different, but this is non-standard and error-prone

**Warning signs:** `WARN: The "DB_PASSWORD" variable is not set` during `docker compose up -d`

---

### Pitfall 5: Deploy User Cannot Write to `/opt/context-server`

**What goes wrong:** `git pull` fails with `Permission denied` or `docker compose up -d` fails to write temporary files.

**Why it happens:** The directory was cloned or created as `root`, and the deploy user does not own it.

**How to avoid:**
```bash
# As root:
chown -R deploy:deploy /opt/context-server
# Verify:
sudo -u deploy git -C /opt/context-server pull
# Should succeed without prompts
```

**Warning signs:** `fatal: unable to write new_pack file` or `error: cannot open .git/FETCH_HEAD: Permission denied`

---

### Pitfall 6: Named Volume `buddy_db_data` Prefixed with Project Name

**What goes wrong:** The volume is created as `context-server_buddy_db_data` (Docker Compose prepends the project name to volumes) but operational scripts reference it as `buddy_db_data`.

**Why it happens:** Docker Compose V2 namespaces volumes using the project name (default: directory name). From inside the Compose file, `buddy_db_data` works. From the Docker CLI, the actual volume name is `context-server_buddy_db_data` (if the project is in `/opt/context-server/`).

**How to avoid:**
- Inside `docker-compose.yml` and `docker compose` commands, use the short name `buddy_db_data`
- For `docker volume` CLI commands, use `docker volume ls` to find the full prefixed name
- The volume persists across `docker compose down` and `docker compose up -d` transparently — no action needed unless manually managing the volume

---

## Code Examples

### Complete Modified Service Block (with restart + variable substitution)

```yaml
# Source: docker-compose.yml — modified for production
# Changes: added restart:, replaced hardcoded DB_PASSWORD with ${DB_PASSWORD}

  backend:
    build:
      context: ./backend
    container_name: buddy-backend
    restart: unless-stopped
    environment:
      PORT: 4000
      OPS_BASE_URL: http://ops-mock:4100
    ports:
      - "4000:4000"
    depends_on:
      ops-mock:
        condition: service_started

  bff:
    build:
      context: ./bff
    container_name: buddy-bff
    restart: unless-stopped
    environment:
      PORT: 5000
      BACKEND_BASE_URL: http://backend:4000
      DB_HOST: db
      DB_PORT: 5432
      DB_NAME: ${DB_NAME:-buddy}
      DB_USER: ${DB_USER:-buddy}
      DB_PASSWORD: ${DB_PASSWORD}
    ports:
      - "5000:5000"
    depends_on:
      db:
        condition: service_healthy
      backend:
        condition: service_started

  db:
    image: pgvector/pgvector:pg16
    container_name: buddy-db
    restart: unless-stopped
    environment:
      POSTGRES_DB: ${DB_NAME:-buddy}
      POSTGRES_USER: ${DB_USER:-buddy}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    ports:
      - "5432:5432"
    volumes:
      - buddy_db_data:/var/lib/postgresql/data
      - ./db/init.sql:/docker-entrypoint-initdb.d/init.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U buddy -d buddy"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  buddy_db_data:
```

### Complete Production `.env` File Template

```bash
# /opt/context-server/.env
# Created manually — chmod 600 — NOT in git
# Source: derived from reading all docker-compose.yml service definitions

# === PostgreSQL Credentials ===
# Used by: db, bff, capability-registry, journey-designer, orchestrator, resource-registry
POSTGRES_DB=buddy
POSTGRES_USER=buddy
DB_NAME=buddy
DB_USER=buddy
DB_PASSWORD=<CHANGE_ME_STRONG_PASSWORD>

# === NEXT_PUBLIC Frontend URLs ===
# These are set in .env now for Phase 4 readiness.
# NOTE: For Phase 4, these must ALSO be passed as Docker build ARGs to take effect in Next.js.
# For Phase 2, setting them here ensures docker-compose.yml substitution is wired up.
NEXT_PUBLIC_API_BASE=http://72.61.52.70:4500
NEXT_PUBLIC_MCP_BFF=http://72.61.52.70:5000
NEXT_PUBLIC_ORCH=http://72.61.52.70:4300
NEXT_PUBLIC_REGISTRY=http://72.61.52.70:4200
NEXT_PUBLIC_JOURNEY=http://72.61.52.70:4400
NEXT_PUBLIC_CONTEXT=http://72.61.52.70:4000
NEXT_PUBLIC_JOURNEY_API=http://72.61.52.70:4400/api
```

### Verification Commands After Phase 2 Setup

```bash
# 1. Confirm variable substitution resolves correctly (run from /opt/context-server/)
docker compose config | grep -E "DB_PASSWORD|POSTGRES_PASSWORD"
# Expected: shows the actual password value (not a blank or ${DB_PASSWORD})

# 2. Confirm all services have restart policy set
docker compose config | grep "restart"
# Expected: 11 occurrences of "restart: unless-stopped"

# 3. After first docker compose up -d — confirm DB schema was created
docker exec buddy-db psql -U buddy -d buddy -c "\dt"
# Expected: 5 tables: customers, product_instances, interaction_events, context_snapshots, audit_trail

# 4. Confirm named volume exists and persists
docker volume ls | grep buddy_db_data
# Expected: one entry named "context-server_buddy_db_data"

# 5. Confirm services can reach each other (test one inter-service call)
docker exec buddy-bff curl -s http://backend:4000/health
# Expected: {"status":"ok"} or similar health response

# 6. Confirm restart policy is applied to running containers
docker inspect buddy-db | grep -A 3 '"RestartPolicy"'
# Expected: "Name": "unless-stopped"
```

### Complete Port Table for Hostinger hPanel Firewall

All ports that must be open (accept, TCP) from `0.0.0.0/0`:

| Port | Service | Protocol |
|------|---------|---------|
| 22 | SSH | TCP |
| 3000 | JourneyDesignerWeb (Next.js) | TCP |
| 3100 | GovernanceInsight (Next.js) | TCP |
| 3200 | OrchestratorWeb (Next.js) | TCP |
| 3300 | BuddyAgentWeb (Next.js) | TCP |
| 4000 | Backend (Express) | TCP |
| 4100 | OpsMock (Express) | TCP |
| 4200 | CapabilityRegistry (Express) | TCP |
| 4300 | Orchestrator (Express) | TCP |
| 4400 | JourneyDesigner (Express) | TCP |
| 4500 | ResourceRegistry (Express) | TCP |
| 5000 | BFF (Express) | TCP |
| 5432 | PostgreSQL | TCP (optional — only if direct DB access needed) |

**Note on Hostinger hPanel firewall:** Hostinger's provider-level firewall is a cloud-layer firewall separate from OS-level UFW. hPanel → VPS → Security → Firewall. Changes take effect within 2 minutes. Port 22 was already confirmed open (Phase 1 succeeded). PostgreSQL port 5432 should NOT be opened publicly unless required for external DB access — leave it closed; all DB access goes through backend services.

**Note on Docker and UFW:** Docker modifies iptables directly and can bypass UFW rules. The hPanel firewall operates at a higher network layer and is not affected by Docker's iptables manipulation. Use the hPanel firewall for public access control and rely on Docker Compose service dependency configuration for internal network access control.

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `docker-compose` (V1, Python) | `docker compose` (V2, Go, space syntax) | Deprecated 2023, removed 2024 | Must use space syntax in all commands |
| `restart: always` | `restart: unless-stopped` | Always available; best practice shift | `unless-stopped` respects manual stops for maintenance windows |
| Per-service `env_file:` lists | Root `.env` + `${VAR}` interpolation | Always available; ecosystem preference | Root `.env` is simpler and requires one file, not N file references |
| Hardcoded credentials in `docker-compose.yml` | `${VAR}` substitution from `.env` | Always available; security practice | Separates config from code; secrets stay off git |

**No deprecated approaches in Phase 2 scope.** All patterns used are current Docker Compose V2 features.

---

## Open Questions

1. **Whether `/opt/context-server/` directory and git clone already exist on the VPS**
   - What we know: Phase 1 confirmed SSH access and deploy user creation. The roadmap says the first automated deploy will `git pull`.
   - What's unclear: Has anyone already cloned the repo to `/opt/context-server/` on the server? If not, Phase 2 needs to include a one-time `git clone` step.
   - Recommendation: Phase 2 plan should include a verification step (`ssh deploy@72.61.52.70 "ls /opt/context-server/"`) and a conditional clone if the directory does not exist.

2. **Whether PostgreSQL password `buddy` has already been used on the VPS**
   - What we know: The project hasn't been deployed to production yet. The VPS is clean.
   - What's unclear: Nothing — this is a fresh server. The `buddy_db_data` volume does not exist yet, so `init.sql` will run on first deploy regardless.
   - Recommendation: The password change in `.env` will take effect on first deploy. No migration is needed.

3. **Healthcheck command in `db` service uses hardcoded `buddy` user**
   - What we know: The healthcheck is `pg_isready -U buddy -d buddy`. If the user or DB name is changed via `.env`, this healthcheck will use the old hardcoded values and may fail.
   - What's unclear: For Phase 2, the plan keeps `DB_USER=buddy` and `DB_NAME=buddy` (changing only `DB_PASSWORD`). If both user and DB name remain `buddy`, the hardcoded healthcheck continues to work.
   - Recommendation: Update the healthcheck to use `${DB_USER:-buddy}` if/when the username changes. For Phase 2 with `DB_USER=buddy`, no change is needed.

4. **Whether `NEXT_PUBLIC_*` variable substitution in `docker-compose.yml` is sufficient for Phase 2**
   - What we know: `NEXT_PUBLIC_*` baked into Next.js at build time cannot be changed by runtime environment variables. Phase 4 handles this with Docker build args.
   - What's unclear: Should Phase 2 wire up `${NEXT_PUBLIC_*}` substitution in `docker-compose.yml` proactively (Phase 4 readiness), or leave those hardcoded until Phase 4?
   - Recommendation: Wire up the substitution in Phase 2. It costs nothing (one edit per frontend service) and avoids a second round of `docker-compose.yml` edits in Phase 4. The actual production URLs won't work until Phase 4 adds the build ARG support, but the infrastructure is ready.

---

## Sources

### Primary (HIGH confidence)

- Docker Compose `restart` policy reference — https://docs.docker.com/reference/compose-file/services/#restart
  - Confirmed: `unless-stopped` restarts on failure and after VPS reboot; respects manual stops; preferred over `always` for maintenance

- Docker Compose environment variables precedence — https://docs.docker.com/compose/how-tos/environment-variables/envvars-precedence/
  - Confirmed: root `.env` file provides substitution values for `${VAR}` references; shell environment wins over `.env`; `.env` must be in working directory

- Docker Compose production guide — https://docs.docker.com/compose/how-tos/production/
  - Confirmed: named volumes survive `docker compose down`; `restart: always` recommended (we use `unless-stopped` which is stricter/safer)

- Docker Compose volumes reference — https://docs.docker.com/reference/compose-file/volumes/
  - Confirmed: named volumes persist across container restarts; Docker creates them on first `up` if they don't exist

- codegenes.net PostgreSQL Docker init.sql behavior — https://www.codegenes.net/blog/docker-postgres-does-not-run-init-file-in-docker-entrypoint-initdb-d/
  - Confirmed: `init.sql` runs only when data directory is empty; skipped on all subsequent starts if volume has data

- Hostinger hPanel Firewall docs — https://www.hostinger.com/support/8172641-how-to-use-a-managed-vps-firewall-at-hostinger/
  - Confirmed: cloud-layer firewall, configured in hPanel → Security → Firewall; drops all traffic by default; TCP port rules apply

- Codebase read: `docker-compose.yml` — `/Users/maxcardoso/Documents/DXCA/Projects/Contex-Server/context-server/docker-compose.yml`
  - Direct inspection: all 11 services, their env vars, ports, depends_on conditions, existing named volume declaration

- Codebase read: `db/init.sql` — direct inspection confirmed schema structure and seed data

- Codebase read: `.gitignore` — confirmed `.env` is already listed (will not be committed)

### Secondary (MEDIUM confidence)

- buildwithmatija.com — `env_file` vs `environment` vs root `.env` — https://www.buildwithmatija.com/blog/difference-between-environment-and-env_file-in-docker-compose
  - Confirmed: root `.env` is the simplest approach for single-server Compose deployments

- Docker Compose set environment variables — https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/
  - Confirmed: `env_file:` attribute and `environment:` attribute behavior

### Tertiary (LOW confidence)

- WebSearch results on Docker + UFW + Hostinger firewall interaction — multiple community sources agree that Docker bypasses UFW by modifying iptables directly; Hostinger's cloud-layer firewall is not affected by this. Not verified against Hostinger official docs.

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all tooling is current Docker Compose V2 features verified from official docs; `restart: unless-stopped` verified from spec; root `.env` substitution verified from official docs
- Architecture: HIGH — codebase directly inspected; all service names, port mappings, env var names, and volume names are exact; PostgreSQL init behavior verified from official documentation
- Pitfalls: HIGH — `init.sql` skip behavior and variable substitution pitfalls verified from Docker official docs; `NEXT_PUBLIC_*` build-time behavior is documented Next.js behavior (cross-referenced with project's PITFALLS.md Pitfall 13)

**Research date:** 2026-02-20
**Valid until:** 2026-05-20 (90 days — Docker Compose V2 spec is stable; Hostinger hPanel UI may change but firewall port logic is stable)
