# Technology Stack: CI/CD + VPS Deployment

**Project:** context-server (Buddy Platform)
**Milestone:** CI/CD pipeline + VPS deployment
**Researched:** 2026-02-20
**Scope:** Standard 2025/2026 stack for deploying a Docker Compose multi-service app to a VPS via GitHub Actions

---

## Context: What Already Exists

Before recommending additions, here is what is already on the server and in the repo:

| Component | Status | Notes |
|-----------|--------|-------|
| Docker Engine | Installed on VPS | Root access confirmed |
| Docker Compose V2 | Installed on VPS | `docker compose` (space) syntax |
| Nginx | Installed on VPS | Needs configuration |
| 11 Dockerfiles | In repo | All services have working Dockerfiles |
| docker-compose.yml | In repo | All 11 services defined |
| GitHub repo | `maxcardoso-git/context-server` | No `.github/` directory yet |
| `.github/workflows/` | Missing | Needs creation |

**Critical finding:** The Next.js frontend Dockerfiles (`JourneyDesignerWeb`, `BuddyAgentWeb`, `OrchestratorWeb`, `GovernanceInsight`) all run `npm run dev` with `CMD`. This is development mode, not production. This must be addressed before or during CI/CD setup — running `next dev` in production containers wastes memory, is slower, and exposes source maps.

---

## Recommended Stack

### CI/CD Orchestration

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| GitHub Actions | N/A (SaaS) | Workflow automation | Already hosting code here; zero additional infrastructure |
| `actions/checkout` | **v6** (v6.0.2, Jan 2025) | Clone repo in workflow runner | Official GitHub action, current major version |
| `appleboy/ssh-action` | **v1.2.5** (Jan 28, 2025) | Execute remote SSH commands on VPS | 6,000+ stars, actively maintained, Go-based (not Python), purpose-built for this exact pattern |

**Confidence: HIGH** — verified against official GitHub releases pages.

### SSH Deploy Approach: appleboy/ssh-action (not custom SSH)

Use `appleboy/ssh-action@v1` (the stable major tag) rather than writing custom SSH steps. Rationale:

- The `v1` major tag tracks v1.x.x releases automatically without pinning patch versions
- Supports ED25519 keys (preferred over RSA in 2025)
- Handles connection timeouts, host fingerprint verification, and multi-line scripts cleanly
- Alternative `webfactory/ssh-agent` + raw SSH is viable but requires more boilerplate

### Deployment Pattern: SSH + git pull + docker compose build

Since there is no Docker registry (GHCR, Docker Hub, ECR), the correct pattern is:

```
GitHub pushes to main
  → GitHub Actions runner SSHes into VPS
  → VPS: cd /opt/context-server && git pull origin main
  → VPS: docker compose build
  → VPS: docker compose up -d
```

This is the standard "build on server" pattern and is appropriate when:
- No registry is available or desired
- Build server == deploy server (single VPS)
- Image size/build time is not a bottleneck
- Team is small, blast radius of failed builds is acceptable

**Confidence: MEDIUM** — pattern is well-documented across multiple sources; Docker's own docs acknowledge this approach for single-server setups.

### Docker Compose

| Component | Version | Notes |
|-----------|---------|-------|
| Docker Compose V2 | Already installed | Use `docker compose` (space), not `docker-compose` (hyphen) |
| compose file | `docker-compose.yml` | Existing file can be used directly |
| Restart policy | `restart: unless-stopped` | Add to all services in production |

Docker Compose V1 (`docker-compose` binary, Python-based) is deprecated. Docker V2 (`docker compose` plugin, Go-based) is the current standard. Scripts and workflow files must use `docker compose` (space).

**Confidence: HIGH** — verified from Docker's migration documentation and official blog posts.

### Nginx Reverse Proxy

Nginx is already installed on the VPS. Configure it as a reverse proxy sitting in front of all container ports.

| Component | Approach | Notes |
|-----------|----------|-------|
| Nginx config | `/etc/nginx/sites-available/buddy` | One server block per frontend, path-based routing for APIs |
| Upstream resolution | By host IP + container port | Since Nginx is on the host (not in Docker), use `localhost:PORT` not service names |
| SSL | Deferred (IP-only for now) | Add Let's Encrypt via certbot when domain is available |

**Architecture decision:** Nginx is on the host OS (already installed), not inside Docker Compose. Therefore upstreams use `http://127.0.0.1:PORT`, not Docker service names like `http://backend:4000`. Docker service names only resolve inside the Docker network.

**Confidence: HIGH** — this is a structural fact about host-installed Nginx vs. containerized Nginx.

### Secrets Management

| Secret | GitHub Secret Name | How Set |
|--------|--------------------|---------|
| VPS IP address | `VPS_HOST` | `72.61.52.70` |
| VPS SSH username | `VPS_USER` | `root` |
| SSH private key (ED25519) | `VPS_SSH_KEY` | Full private key content (including `-----BEGIN OPENSSH PRIVATE KEY-----`) |

Generate the key with:
```bash
ssh-keygen -t ed25519 -a 100 -C "github-actions-deploy" -f ~/.ssh/context_server_deploy
# Leave passphrase EMPTY — Actions cannot type a passphrase interactively
cat ~/.ssh/context_server_deploy.pub >> ~/.ssh/authorized_keys  # on VPS
```

Store `~/.ssh/context_server_deploy` (private) as `VPS_SSH_KEY` in GitHub Secrets.

**Confidence: HIGH** — verified from drewgoldsberry.com and appleboy/ssh-action official docs. ED25519 is the 2025 standard over RSA.

---

## Complete Workflow Reference

The recommended `.github/workflows/deploy.yml`:

```yaml
name: Deploy to VPS

on:
  push:
    branches:
      - main

jobs:
  deploy:
    name: Deploy
    runs-on: ubuntu-latest

    steps:
      - name: Deploy via SSH
        uses: appleboy/ssh-action@v1
        with:
          host: ${{ secrets.VPS_HOST }}
          username: ${{ secrets.VPS_USER }}
          key: ${{ secrets.VPS_SSH_KEY }}
          command_timeout: 30m
          script: |
            set -e
            cd /opt/context-server
            git pull origin main
            docker compose build --no-cache
            docker compose up -d --remove-orphans
            docker image prune -f
```

**Notes on the script:**
- `set -e` — fail fast; if any command fails, stop and surface the error
- `--no-cache` on build — ensures fresh builds on every deploy (remove if build time is too slow; add back if stale layer cache causes issues)
- `--remove-orphans` — removes containers for services removed from compose file
- `docker image prune -f` — cleans unused images to prevent VPS disk fill

**Confidence: MEDIUM** — pattern assembled from multiple verified sources; specific flags verified against Docker docs.

---

## Nginx Configuration Reference

Since Nginx is on the host and services expose ports via Docker Compose, the Nginx config uses `localhost` upstreams:

```nginx
# /etc/nginx/sites-available/buddy

# Journey Designer Web (Next.js)
server {
    listen 80;
    server_name 72.61.52.70;  # Replace with domain when available

    # Frontend: JourneyDesignerWeb → port 3000
    location /journey {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    # Backend APIs by path prefix
    location /api/context {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

**Alternative approach:** Route by port. Expose each service on a distinct port at the IP level, skipping Nginx path-based routing. Simpler to configure initially, but less clean architecturally.

| Service | Port | Path-based Route (Nginx) |
|---------|------|--------------------------|
| JourneyDesignerWeb | 3000 | `/` or `journey.IP` |
| BuddyAgentWeb | 3300 | `/agent` |
| OrchestratorWeb | 3200 | `/orchestrator` |
| GovernanceInsight | 3100 | `/governance` |
| backend | 4000 | `/api/context` |
| capability-registry | 4200 | `/api/registry` |
| orchestrator | 4300 | `/api/orchestrator` |
| journey-designer | 4400 | `/api/journey` |
| resource-registry | 4500 | `/api/resources` |
| bff | 5000 | `/api/bff` |
| ops-mock | 4100 | `/api/ops` |

**Recommendation:** For IP-only access (no domain, no SSL), the simplest viable approach is to expose services directly by port (already done in docker-compose.yml) and skip Nginx routing initially. Add Nginx routing when a domain is configured. Nginx is needed for SSL termination — without a domain, it adds complexity with little benefit.

**Confidence: MEDIUM** — Nginx path-based routing from multiple sources confirmed; the "skip Nginx until domain" recommendation is an architectural judgment, not a documented standard.

---

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| CI/CD trigger | GitHub Actions | GitLab CI, CircleCI | Repo is already on GitHub; zero migration needed |
| SSH action | `appleboy/ssh-action@v1` | `webfactory/ssh-agent` + raw `ssh` | appleboy is purpose-built for this, simpler YAML |
| SSH action (alt) | `appleboy/ssh-action@v1` | Custom `run: ssh ...` step | Actions secrets don't work well with raw multi-line SSH |
| Deployment pattern | git pull + docker compose build | Push to GHCR, pull on server | No registry = simpler; GHCR adds auth complexity and cost for large images |
| Deployment pattern (alt) | git pull + build | Watchtower (auto-pull) | Watchtower requires a registry; not applicable here |
| Nginx placement | Host OS (already installed) | Containerized Nginx in compose | Host Nginx already installed; mixing adds complexity |
| Key type | ED25519 | RSA 4096 | ED25519 is faster, more secure, smaller — 2025 standard |

---

## Production Hardening Gaps (Deferred)

These items are not required for initial CI/CD but should be addressed in subsequent milestones:

| Gap | Impact | When to Address |
|-----|--------|-----------------|
| Next.js frontends run `npm run dev` | Memory waste, slow, no production optimizations | Before any real traffic |
| Database password is `buddy` / `buddy` | Security risk | Before exposing publicly |
| No `restart: unless-stopped` in compose | Containers don't auto-start after VPS reboot | Phase 1 of deploy milestone |
| No health checks on frontends | Compose can't detect Next.js crash | After production mode Dockerfiles |
| Docker daemon not running as non-root | VPS runs as root — security risk | After initial deployment works |
| No SSL / HTTPS | All traffic unencrypted | When domain is configured |
| `--no-cache` every build | Slow builds (all 11 services rebuild fully) | Optimize after pipeline is stable |
| No rollback mechanism | Failed deploy leaves system broken | After initial pipeline is stable |

---

## Sources

| Source | URL | Confidence | What It Verified |
|--------|-----|------------|-----------------|
| appleboy/ssh-action releases | https://github.com/appleboy/ssh-action/releases | HIGH | v1.2.5 is latest as of Jan 28, 2025 |
| appleboy/ssh-action README | https://github.com/appleboy/ssh-action | HIGH | Input schema, ED25519 support |
| appleboy/ssh-action Marketplace | https://github.com/marketplace/actions/ssh-remote-commands | HIGH | Required inputs, example YAML |
| actions/checkout releases | https://github.com/actions/checkout/releases | HIGH | v6.0.2 is latest as of Jan 9, 2025 |
| Docker Compose production docs | https://docs.docker.com/compose/how-tos/production/ | HIGH | `restart: always`, build/update workflow |
| Docker Compose services reference | https://docs.docker.com/reference/compose-file/services/ | HIGH | Restart policy options, healthcheck YAML |
| ServiceStack SSH deploy guide | https://docs.servicestack.net/ssh-docker-compose-deploment | MEDIUM | Complete workflow pattern |
| SSH key generation guide | https://www.drewgoldsberry.com/posts/ssh-key-generation-for-use-in-github-actions | MEDIUM | ED25519 key generation, authorized_keys setup |
| Nginx Docker reverse proxy (2026) | https://oneuptime.com/blog/post/2026-01-16-docker-nginx-reverse-proxy/view | MEDIUM | Nginx upstream config, path-based routing |
| Docker Compose V2 migration | https://www.docker.com/blog/new-docker-compose-v2-and-v1-deprecation/ | HIGH | `docker compose` vs `docker-compose` deprecation |
| nbailey.ca SSH deploy | https://nbailey.ca/post/github-actions-ssh/ | MEDIUM | Script-based git pull + docker compose up pattern |
