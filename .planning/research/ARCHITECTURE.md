# Architecture Patterns: CI/CD + VPS Deployment for Docker Compose

**Domain:** CI/CD pipeline and VPS deployment for a multi-service Docker Compose application
**Researched:** 2026-02-20
**Confidence:** HIGH (verified against official Docker docs, GitHub Actions official docs, and multiple authoritative sources)

---

## Context: What We Are Building On

The existing application is an 11-service Docker Compose stack:

| Service | Type | Port | Depends On |
|---------|------|------|------------|
| `journey-designer-web` | Next.js frontend | 3000 | journey-designer |
| `governance-insight` | Next.js frontend | 3100 | bff, orchestrator, capability-registry, journey-designer, resource-registry |
| `orchestrator-web` | Next.js frontend | 3200 | orchestrator |
| `buddy-agent-web` | Next.js frontend | 3300 | bff |
| `backend` | Express.js context server | 4000 | ops-mock |
| `capability-registry` | Express.js | 4200 | db |
| `orchestrator` | Express.js | 4300 | db, capability-registry, backend |
| `journey-designer` | Express.js | 4400 | db, capability-registry, backend |
| `resource-registry` | Express.js | 4500 | db |
| `ops-mock` | Express.js mock | 4100 | (none) |
| `bff` | BFF (Express.js) | 5000 | db, backend |
| `db` | PostgreSQL (pgvector) | 5432 | (none) |

The deployment target is VPS at `72.61.52.70` with Nginx on the host as the reverse proxy.

---

## Recommended Architecture

### Overview

The architecture has four distinct tiers. Each tier has a clear owner and responsibility boundary.

```
TIER 1: SOURCE CONTROL (GitHub)
  └── code + secrets + image registry (GHCR)

TIER 2: CI RUNNER (GitHub Actions)
  └── build → test → push images → trigger deploy

TIER 3: VPS (72.61.52.70)
  ├── Nginx on host (ports 80/443, SSL termination, routing)
  └── Docker Compose network (all 11 services + db)

TIER 4: CLIENTS
  └── browsers / API consumers → Nginx → services
```

### Component Boundaries

| Component | Tier | Responsibility | Boundary |
|-----------|------|----------------|----------|
| GitHub repository | 1 | Source of truth for code and workflow definitions | Triggers Actions on push to `main` |
| GitHub Secrets | 1 | Holds `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`, `GHCR_TOKEN` — never appears in code | Accessed only by Actions runner |
| GitHub Container Registry (GHCR) | 1 | Stores built Docker images tagged by commit SHA or `latest` | Images pulled by VPS at deploy time |
| GitHub Actions workflow (`.github/workflows/deploy.yml`) | 2 | Orchestrates the full pipeline: detect changes → build images → push → SSH deploy | Runs on push to `main`; does not touch application logic |
| Build job (per-service matrix) | 2 | `docker buildx build` + `docker push` for each changed service | Outputs image tags consumed by deploy job |
| Deploy job | 2 | SSH into VPS, execute `deploy.sh` on server | Runs after all build jobs succeed |
| `deploy.sh` (server-side script) | 3 | Pulls new images, runs `docker compose up -d --pull always`, prunes old images | Lives in `~/app/` on VPS; versioned in repo and synced at deploy |
| Nginx (host) | 3 | SSL termination, virtual-host routing, proxying to Docker service ports | Reads `/etc/nginx/sites-enabled/`; does NOT run in Docker |
| `docker-compose.yml` (production) | 3 | Declares all 11 services with production image tags from GHCR | Synced from repo at deploy; no `build:` sections in prod |
| `.env.production` (server) | 3 | Environment variables for all services (DB passwords, API URLs) | Stays on server, never committed; managed manually or via secret manager |
| PostgreSQL (`buddy-db`) | 3 | Persistent data; volume `buddy_db_data` survives deploys | Must not be restarted unnecessarily; deploy script should skip if only app images changed |

---

## Data Flow: Push to Served Response

```
Developer git push → main
        │
        ▼
GitHub Actions triggered
        │
        ├─► [CI job] (optional but recommended)
        │     Lint + test changed services
        │
        ├─► [Build job — matrix per service]
        │     docker buildx build
        │       └── context: ./ServiceDir
        │     docker push ghcr.io/org/repo/service-name:sha-abc123
        │     docker push ghcr.io/org/repo/service-name:latest
        │
        └─► [Deploy job] (needs: [build])
              appleboy/ssh-action → VPS
                │
                ▼
              deploy.sh on VPS
                ├── docker login ghcr.io (using GHCR_TOKEN)
                ├── git pull OR scp new docker-compose.prod.yml
                ├── docker compose -f docker-compose.prod.yml pull
                ├── docker compose -f docker-compose.prod.yml up -d
                └── docker image prune -f
                        │
                        ▼
              Docker Compose network (bridge)
              11 containers running, db volume persisted
                        │
                        ▼
              Nginx on host
              (reads container ports via localhost:PORT)
                        │
                        ▼
              Client: https://domain.com → service
```

### Key transition points

1. **GitHub → GHCR:** Images are pushed with two tags: `sha-{SHORT_SHA}` (immutable, for rollback) and `latest` (mutable, what deploy.sh pulls).
2. **Actions runner → VPS:** The deploy job never copies source code. It copies only: `docker-compose.prod.yml` and (optionally) `deploy.sh`. The VPS pulls images from GHCR, not from the runner.
3. **VPS → Nginx:** Nginx proxies to `localhost:{PORT}` for each service. Because Nginx runs on the host and Docker Compose exposes ports to the host, they communicate via loopback — no Docker network membership needed for Nginx.
4. **Docker internal:** Services communicate by container name (e.g., `http://backend:4000`). These names resolve only within the Docker Compose bridge network.

---

## Production docker-compose.yml vs Development

The development `docker-compose.yml` has `build: context: ./ServiceDir` for all services. The production version replaces `build:` with `image:` references:

```yaml
# docker-compose.prod.yml (production version)
services:
  backend:
    image: ghcr.io/org/context-server/backend:latest
    # build: section removed
    environment:
      PORT: 4000
      OPS_BASE_URL: http://ops-mock:4100
    ports:
      - "4000:4000"
    depends_on:
      ops-mock:
        condition: service_started

  db:
    image: pgvector/pgvector:pg16
    # db is NOT rebuilt — uses upstream image, same as dev
    volumes:
      - buddy_db_data:/var/lib/postgresql/data
    restart: unless-stopped
    # healthcheck stays identical to dev
```

The `db` service uses the upstream image and a named volume. It must have `restart: unless-stopped` so it survives agent restarts.

---

## Nginx Configuration Pattern (Host)

Nginx runs on the host (not in Docker). It proxies to the Docker Compose services via their exposed host ports.

```
/etc/nginx/sites-available/
├── buddy-journey-web        → proxy_pass http://127.0.0.1:3000
├── buddy-governance         → proxy_pass http://127.0.0.1:3100
├── buddy-orchestrator-web   → proxy_pass http://127.0.0.1:3200
├── buddy-agent-web          → proxy_pass http://127.0.0.1:3300
├── buddy-backend-api        → proxy_pass http://127.0.0.1:4000
├── buddy-bff                → proxy_pass http://127.0.0.1:5000
└── (remaining APIs as needed)
```

Typical virtual host block (one per domain or subdomain):

```nginx
server {
    listen 80;
    server_name journey.yourdomain.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl;
    server_name journey.yourdomain.com;

    ssl_certificate     /etc/letsencrypt/live/journey.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/journey.yourdomain.com/privkey.pem;

    location / {
        proxy_pass         http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade $http_upgrade;
        proxy_set_header   Connection 'upgrade';
        proxy_set_header   Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

SSL certificates are managed by Certbot on the host. Certbot auto-renewal does not require Docker involvement.

---

## GitHub Actions Workflow Structure

```yaml
# .github/workflows/deploy.yml
name: Build and Deploy

on:
  push:
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        service:
          - { name: backend,             context: ./backend }
          - { name: bff,                 context: ./bff }
          - { name: capability-registry, context: ./CapabilityRegistry }
          - { name: orchestrator,        context: ./Orchestrator }
          - { name: journey-designer,    context: ./JourneyDesigner }
          - { name: resource-registry,   context: ./ResourceRegistry }
          - { name: ops-mock,            context: ./ops-mock }
          - { name: journey-designer-web, context: ./JourneyDesignerWeb }
          - { name: governance-insight,  context: ./GovernanceInsight }
          - { name: orchestrator-web,    context: ./OrchestratorWeb }
          - { name: buddy-agent-web,     context: ./BuddyAgentWeb }
    steps:
      - uses: actions/checkout@v4

      - name: Login to GHCR
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Build and push ${{ matrix.service.name }}
        uses: docker/build-push-action@v6
        with:
          context: ${{ matrix.service.context }}
          push: true
          tags: |
            ghcr.io/${{ github.repository_owner }}/context-server/${{ matrix.service.name }}:latest
            ghcr.io/${{ github.repository_owner }}/context-server/${{ matrix.service.name }}:${{ github.sha }}
          cache-from: type=registry,ref=ghcr.io/${{ github.repository_owner }}/context-server/${{ matrix.service.name }}:buildcache
          cache-to: type=registry,ref=ghcr.io/${{ github.repository_owner }}/context-server/${{ matrix.service.name }}:buildcache,mode=max

  deploy:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Copy docker-compose.prod.yml to VPS
        uses: appleboy/scp-action@v0.1.7
        with:
          host: ${{ secrets.SSH_HOST }}
          username: ${{ secrets.SSH_USER }}
          key: ${{ secrets.SSH_PRIVATE_KEY }}
          source: "docker-compose.prod.yml,deploy.sh"
          target: "/root/app"

      - name: Deploy via SSH
        uses: appleboy/ssh-action@v1
        with:
          host: ${{ secrets.SSH_HOST }}
          username: ${{ secrets.SSH_USER }}
          key: ${{ secrets.SSH_PRIVATE_KEY }}
          script: |
            cd /root/app
            bash deploy.sh
```

---

## Server-Side Deploy Script

```bash
#!/usr/bin/env bash
# /root/app/deploy.sh
set -euo pipefail

REGISTRY="ghcr.io"
IMAGE_PREFIX="ghcr.io/org/context-server"

echo ">>> Logging into GHCR..."
echo "$GHCR_TOKEN" | docker login "$REGISTRY" -u "$GHCR_USER" --password-stdin

echo ">>> Pulling new images..."
docker compose -f /root/app/docker-compose.prod.yml pull

echo ">>> Bringing services up..."
docker compose -f /root/app/docker-compose.prod.yml up -d --remove-orphans

echo ">>> Pruning old images..."
docker image prune -f

echo ">>> Deploy complete."
docker compose -f /root/app/docker-compose.prod.yml ps
```

`GHCR_TOKEN` and `GHCR_USER` are set as environment variables passed from the SSH action via `envs:`, or they are pre-configured on the server in `/root/.profile`.

---

## Required GitHub Secrets

| Secret | Value | How Used |
|--------|-------|----------|
| `SSH_HOST` | `72.61.52.70` | appleboy/ssh-action host |
| `SSH_USER` | `root` | appleboy/ssh-action username |
| `SSH_PRIVATE_KEY` | Private key content (ed25519 or RSA 4096) | appleboy/ssh-action key |
| `GITHUB_TOKEN` | Automatic (built-in) | GHCR push auth in build job |

Optional but recommended:

| Secret | Value | How Used |
|--------|-------|----------|
| `GHCR_TOKEN` | PAT with `packages:read` | Server-side `docker login` for pulling images |

---

## Suggested Build Order (Phase Sequencing)

The infrastructure components must be set up in this dependency order. Each stage must complete before the next starts.

```
Stage 1: VPS prerequisites
  └── SSH key pair generated (local) and public key on VPS
  └── Docker + Docker Compose v2 installed on VPS
  └── /root/app/ directory created
  └── .env.production file created on VPS with all secrets

Stage 2: GitHub wiring
  └── GitHub Secrets set (SSH_HOST, SSH_USER, SSH_PRIVATE_KEY)
  └── GHCR access confirmed (GITHUB_TOKEN is automatic)

Stage 3: Production docker-compose
  └── docker-compose.prod.yml created (image: tags, no build: sections)
  └── Verified: `docker compose -f docker-compose.prod.yml config` passes

Stage 4: First manual deploy
  └── Manually SSH to VPS, docker compose up -d
  └── Verify all 11 services healthy
  └── Verify db volume persists

Stage 5: GitHub Actions workflow
  └── .github/workflows/deploy.yml created
  └── Build matrix tested (builds all 11 images)
  └── Deploy job tested (SSH executes deploy.sh)
  └── End-to-end: push → images built → VPS updated

Stage 6: Nginx configuration
  └── nginx installed on host (apt install nginx)
  └── Certbot installed for SSL
  └── Site configs created per domain/subdomain
  └── Nginx reloaded, SSL certificates issued

Stage 7: Smoke tests in CI
  └── Post-deploy health check step in Actions workflow
  └── Mirrors existing scripts/smoke.sh pattern
```

**Why this order:**
- VPS must be ready before CI can deploy to it (Stage 1 before 5)
- docker-compose.prod.yml must exist before the deploy script runs (Stage 3 before 5)
- Services must run on VPS before Nginx can proxy to them (Stage 4 before 6)
- Nginx goes last because it is the public-facing layer; services can be tested via direct port access first

---

## Patterns to Follow

### Pattern 1: Build in CI, Pull on Server

**What:** Build Docker images in GitHub Actions and push to GHCR. On the VPS, only pull and run — never build.

**Why:** Building on the VPS wastes server resources, requires dev tooling on production, and takes the server offline during slow builds. The Actions runner is ephemeral and horizontally scalable.

**Example:** `docker compose pull` on server rather than `docker compose up --build`.

---

### Pattern 2: Immutable Image Tags + Mutable Latest

**What:** Push every image with two tags: `sha-{COMMIT_SHA}` (immutable) and `latest` (mutable).

**Why:** `latest` lets the deploy script always pull the newest version. `sha-{COMMIT_SHA}` enables rollback by pinning `docker-compose.prod.yml` to a specific commit's images.

---

### Pattern 3: Server Deploy Script is Versioned

**What:** `deploy.sh` lives in the repository and is copied to the VPS at deploy time.

**Why:** The deploy logic evolves with the app. Keeping it in the repo means the CI workflow always deploys with the correct version of the deploy script for that commit.

---

### Pattern 4: db Service is NOT Restarted on Code Changes

**What:** During normal code-only deploys, `docker compose up -d` will only restart services whose images changed. PostgreSQL will not restart unless its image tag changed.

**Why:** Docker Compose compares running container image SHA against the pulled image SHA and only replaces containers with actual changes. The `buddy_db_data` named volume persists independently of container lifecycle.

**Verification:** `docker compose up -d` does not recreate containers where the image has not changed. Confirm with `docker compose ps` after deploy.

---

### Pattern 5: Nginx on Host, Not in Docker

**What:** Nginx runs as a host process (`apt install nginx`), not as a Docker Compose service.

**Why:** For this stack, Nginx on host is simpler: it proxies to exposed host ports (`localhost:3000`, `localhost:4000`, etc.) and does not need to join Docker networks. SSL management via Certbot is straightforward without Docker involvement. Adding Nginx to the Compose file would require it to share a network with all frontend and backend services and would add complexity.

**Tradeoff:** If the project later moves to Kubernetes or a different host, Nginx config is not portable. Acceptable for single-VPS deployments.

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Building Images on the VPS

**What:** Running `docker compose up --build` or `docker build` on the production server.

**Why bad:** Ties up server resources, requires full dev toolchain on production, dramatically slows deploys (can cause minutes of elevated CPU/memory), and may fail mid-build leaving services in an inconsistent state.

**Instead:** Build in CI, push to GHCR, pull pre-built images on server.

---

### Anti-Pattern 2: Storing Secrets in docker-compose.prod.yml

**What:** Hardcoding `DB_PASSWORD=buddy` (or any real secret) directly in the compose file committed to the repo.

**Why bad:** The file is in version control. Anyone with repo access can see production credentials. If the repo is ever made public, all secrets are exposed.

**Instead:** Use an `.env.production` file on the VPS that is never committed. Docker Compose automatically reads `.env` from the working directory. Reference variables with `${VAR_NAME}` in the compose file.

---

### Anti-Pattern 3: Deploying from the Runner's Workspace (rsync source code)

**What:** Copying the full source code tree to the VPS and running builds there.

**Why bad:** Slower than image-based deploys. Requires build tooling on the server. Creates inconsistency between environments. 100+ MB of node_modules may be transferred.

**Instead:** Transfer only `docker-compose.prod.yml` and `deploy.sh`. Images carry the application code.

---

### Anti-Pattern 4: NEXT_PUBLIC_* Variables Pointing to localhost

**What:** The current `docker-compose.yml` has `NEXT_PUBLIC_API_BASE: http://localhost:4500` for browser-facing Next.js env vars.

**Why bad:** In production, `localhost` in the browser refers to the client machine, not the server. Next.js bakes `NEXT_PUBLIC_*` variables into the static bundle at build time. An image built with `localhost` will always point to the client's localhost.

**Instead:** `NEXT_PUBLIC_*` variables must use the public domain/IP at build time. This requires passing the correct production URL as a build argument during the CI build step. Each frontend service needs its own `NEXT_PUBLIC_*` values set via `--build-arg` in `docker buildx build`.

This is the most significant architectural change required before CI/CD will work correctly for the Next.js frontends.

---

### Anti-Pattern 5: Single-Job Sequential Build of All 11 Services

**What:** Running `docker compose build` (all services) in a single CI step, sequentially.

**Why bad:** 11 services built sequentially in one job can take 15-30+ minutes. A failure at service 9 throws away all previous work.

**Instead:** Use a build matrix. Each service builds in parallel as a separate job. GitHub Actions runner pool handles concurrency. Total build time approximates the slowest single service, not the sum.

---

## Scalability Considerations

| Concern | Now (1 VPS) | Later (growth) |
|---------|-------------|----------------|
| Build time | Matrix parallelism in Actions (~5-10 min) | Add self-hosted runner with layer cache if needed |
| Downtime during deploy | Brief (~30s) as containers restart | Add docker-rollout or blue-green per service if needed |
| Database | Single PostgreSQL in Docker | Migrate to managed DB (RDS, Supabase) when data becomes critical |
| Nginx config changes | Manual `nginx -s reload` on VPS | Add Nginx config management to deploy.sh |
| Multiple VPS targets | Single SSH deploy target | Parameterize deploy job with environment matrix |
| Secrets management | `.env` file on server | Move to Vault or cloud secret manager when team grows |

---

## Sources

- [GitHub Actions Docker Compose deployments via SSH](https://docs.servicestack.net/ssh-docker-compose-deploment) — HIGH confidence (official ServiceStack docs, referenced by multiple sources)
- [appleboy/ssh-action — official README](https://github.com/appleboy/ssh-action) — HIGH confidence (official repository)
- [Docker build cache backends: GitHub Actions](https://docs.docker.com/build/ci/github-actions/cache/) — HIGH confidence (official Docker docs)
- [Zero-downtime Docker Compose deploy (jmh.me)](https://jmh.me/blog/zero-downtime-docker-compose-deploy) — MEDIUM confidence (single blog, verified against patterns above)
- [Automating Docker Builds in a Monorepo with GitHub Actions](https://beon.tech/blog/automating-docker-builds-monorepo-github-actions/) — MEDIUM confidence (single blog, pattern aligns with official Actions matrix docs)
- [Nginx reverse proxy for Docker (OneUptime blog, Jan 2026)](https://oneuptime.com/blog/post/2026-01-16-docker-nginx-reverse-proxy/view) — MEDIUM confidence (recent, patterns consistent with Nginx docs)
- [Deploy Docker containers in VPS with GitHub Actions (davidhuertas.dev)](https://davidhuertas.dev/en/posts/deploy-docker-containers-in-vps-with-github-actions/) — MEDIUM confidence (verified workflow structure matches official Action docs)
- [Managing secrets in Docker Compose deployment (jmh.me)](https://jmh.me/blog/secrets-management-docker-compose-deployment) — MEDIUM confidence (patterns align with Docker official secrets docs)
