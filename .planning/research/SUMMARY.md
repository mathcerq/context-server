# Project Research Summary

**Project:** context-server (Buddy Platform)
**Domain:** CI/CD pipeline + VPS deployment for a multi-service Docker Compose application
**Researched:** 2026-02-20
**Confidence:** HIGH

---

## Executive Summary

The Buddy Platform is an 11-service Node.js/Next.js microservices stack (4 Next.js frontends, 6 Express backends, 1 PostgreSQL database) that currently runs in Docker Compose on a single VPS at `72.61.52.70`. The goal of this milestone is to establish a fully automated CI/CD pipeline via GitHub Actions so that every push to `main` triggers a deploy to the VPS. All core infrastructure — Docker Engine, Docker Compose V2, Nginx, and all 11 Dockerfiles — is already in place. What is missing is the automation layer (`.github/workflows/`) and the production hardening (restart policies, environment secrets on server, Nginx routing, and correct Next.js production Dockerfiles).

The recommended approach is a **SSH-triggered build-on-server pattern**: GitHub Actions uses `appleboy/ssh-action@v1` to SSH into the VPS and execute `git pull` followed by `docker compose build` and `docker compose up -d --remove-orphans`. This pattern avoids the complexity of an image registry (GHCR, Docker Hub) which would add authentication overhead and network transfer cost for a single-server setup. The architecture research documents a more advanced registry-based pattern as an optional upgrade path, but it is not required for this milestone. The simpler SSH + git pull + build-on-server approach is the correct starting point and is well-documented by multiple authoritative sources.

The three highest-risk areas are: (1) **Next.js frontends currently run `npm run dev`** in their Dockerfiles — this must be converted to production builds before real traffic, since dev mode leaks source maps and uses 2-4x more memory; (2) **parallel Docker builds on the VPS will OOM** a low-memory server — builds must be throttled with `--parallel 2`; and (3) **`NEXT_PUBLIC_*` environment variables are baked in at build time**, not runtime, so the current `localhost` values in `docker-compose.yml` will make every Next.js frontend call `localhost` in the user's browser, not the server. These three issues must be resolved before the pipeline can serve real users.

---

## Key Findings

### Recommended Stack

The CI/CD stack is deliberately minimal: **GitHub Actions** (already hosting the code, zero additional infrastructure), **`appleboy/ssh-action@v1`** (purpose-built SSH action, 6,000+ stars, ED25519 key support, handles multi-line scripts), **Docker Compose V2** (already installed, use `docker compose` with space — not `docker-compose` with hyphen), and **host-installed Nginx** (already present, proxies to `localhost:PORT` for each of the 11 services).

Secrets management uses **GitHub Repository Secrets** for pipeline variables (`VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`) and a `.env` file on the VPS (never committed) for runtime application secrets. SSH keys must be **ED25519** (2025 standard over RSA) with an empty passphrase (GitHub Actions cannot type a passphrase interactively).

**Core technologies:**
- **GitHub Actions** (`appleboy/ssh-action@v1`): CI/CD orchestration — already on GitHub, zero migration, best available SSH action
- **Docker Compose V2** (installed): Service orchestration — existing `docker-compose.yml` used directly with production additions (`restart: unless-stopped`, no `-v` flag)
- **Nginx** (host OS, installed): Reverse proxy — uses `127.0.0.1:PORT` upstreams since it runs outside Docker networking
- **ED25519 SSH keys**: Deployment authentication — generated locally, public key added to VPS `authorized_keys`, private key stored in GitHub Secrets
- **`docker image prune -f`**: Disk management — must run post-deploy to prevent VPS disk fill from accumulated build artifacts

**Architecture upgrade path (deferred):** The ARCHITECTURE.md documents a registry-based pattern using GHCR + `docker/build-push-action@v6` with a build matrix (parallel per-service builds in CI) and `docker compose pull` on the server. This is the more scalable approach and should be implemented in a later milestone when build times on the VPS become a bottleneck.

### Expected Features

**Must have (table stakes):**
- GitHub Actions workflow file (`.github/workflows/deploy.yml`) — nothing runs without it
- SSH key secret in GitHub + `authorized_keys` on VPS — prerequisite for all automation
- `git pull` on server — gets updated code including Compose file
- `docker compose build` + `docker compose up -d --remove-orphans` — the deploy itself
- Concurrency lock on workflow (`concurrency: group` + `cancel-in-progress: true`) — prevents simultaneous deploy collisions
- VPS `.env` file with production credentials (not default `buddy`/`buddy` passwords)
- Named volume persistence for `buddy_db_data` — `down -v` must NEVER appear in deploy scripts
- Nginx reverse proxy configuration for all 11 service ports
- Post-deploy health check (`docker compose ps` or smoke test curl loop)

**Should have (differentiators):**
- `workflow_dispatch` manual trigger — retry deploys without pushing code
- `restart: unless-stopped` on all services — survive VPS reboots
- `docker image prune -f` after each build — prevent disk fill
- Post-deploy smoke test wired into Actions workflow (scripts already exist in `scripts/`)
- Rollback runbook (documented, not automated at this stage)
- Deploy script extracted to `scripts/deploy.sh` — versioned, testable locally

**Defer to later milestones:**
- Image registry (GHCR) + build matrix in CI — wait until build-on-server becomes too slow
- SSL/TLS (Let's Encrypt via Certbot) — requires a domain name, not yet available
- Blue-green or canary deployments — overkill for single-developer single-VPS at this stage
- Staging environment — doubles infrastructure cost, premature at this stage
- Automated rollback — requires registry + tagged images to work cleanly
- Kubernetes / Docker Swarm — out of scope per project constraints

**Critical near-term work (not in v2, but before real traffic):**
- Convert all 4 Next.js frontend Dockerfiles from `npm run dev` to `npm run build && npm start`
- Fix `NEXT_PUBLIC_*` variables to use the VPS IP (not `localhost`) via Docker build args
- Add database migration strategy (currently `init.sql` is a one-shot initializer, not a migration runner)

### Architecture Approach

The system has four tiers: GitHub (source control + secrets), GitHub Actions runner (CI orchestration), the VPS (Nginx host + Docker Compose network of 11 containers + PostgreSQL), and clients. The critical architectural boundary is that Nginx runs on the **host OS** — not inside Docker — which means it resolves services via `127.0.0.1:PORT` (host-mapped ports), not Docker service names. Docker service names (e.g., `http://backend:4000`) only resolve within the Docker Compose bridge network. Services communicate internally using container names; external traffic enters via Nginx on port 80.

The deploy flow for this milestone: `git push to main` → GitHub Actions triggers → `appleboy/ssh-action` SSHes into VPS → `cd /opt/context-server && git pull origin main && docker compose build --no-cache && docker compose up -d --remove-orphans && docker image prune -f`. The `--no-cache` flag ensures fresh builds on every deploy (can be removed later to speed up builds at the cost of potentially stale layers).

**Major components:**
1. **GitHub Actions workflow** (`.github/workflows/deploy.yml`) — triggers on push to `main`, executes SSH deploy, enforces concurrency control
2. **VPS deploy target** — receives SSH commands, runs git pull + compose build/up, hosts all containers
3. **Nginx (host)** — routes external HTTP traffic to the correct container ports (`127.0.0.1:3000-5000`)
4. **Docker Compose network** — manages all 11 service containers plus PostgreSQL with named volume persistence
5. **GitHub Secrets** — holds `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`; `.env` file on VPS holds runtime app secrets

### Critical Pitfalls

1. **PostgreSQL data wipe via `docker compose down -v`** — Never use `-v` flag in deploy script. Use `docker compose up -d --remove-orphans` without a prior `down`. Declare `buddy_db_data` as a named top-level volume. Pre-deploy check: `docker volume ls | grep buddy_db_data`.

2. **Parallel Next.js builds OOM the VPS** — `docker compose build` by default builds all 11 services in parallel. Four concurrent Next.js builds can OOM a 4-8 GB VPS. Mitigate with `docker compose build --parallel 2` and test a full build on the server before finalizing the pipeline.

3. **`NEXT_PUBLIC_*` env vars baked at build time with `localhost`** — Current `docker-compose.yml` has `NEXT_PUBLIC_API_BASE: http://localhost:PORT`. In production, `localhost` in the browser points to the user's machine, not the server. Fix by passing the VPS IP as Docker build args (`ARG NEXT_PUBLIC_API_URL` in Dockerfile, `build.args:` in Compose). This is the most architecturally significant change required.

4. **SSH as root with static long-lived key** — Root SSH + static key = full server compromise if the key leaks (via supply-chain attacks on GitHub Actions, which have occurred in 2025). Minimum viable fix: create a `deploy` user in the `docker` group; use that user's key instead of root's. Pin third-party Actions to commit SHAs, not tags.

5. **Secrets in `.env` committed or echoed in CI logs** — Add `.env` and `.env.*` to `.gitignore` immediately. Scan git history with `trufflehog` before first push. GitHub Actions secrets are automatically redacted from logs; never `echo $SECRET` in workflow steps.

---

## Implications for Roadmap

Research across all four files converges on a clear 6-phase dependency chain. Each phase is a hard prerequisite for the next.

### Phase 1: SSH + Secrets Foundation
**Rationale:** Everything else requires a working SSH connection from GitHub Actions to the VPS. This is the absolute prerequisite — no workflow can function without it.
**Delivers:** Secure, authenticated, automated SSH connectivity from CI to VPS.
**Addresses:** Table stakes — SSH key secret, dedicated deploy user, authorized_keys on VPS.
**Avoids:** Root SSH with static key (Pitfall 4); `StrictHostKeyChecking=no` MITM (Pitfall 5); secrets in git/logs (Pitfall 3).
**Work:** Generate ED25519 key pair locally; add public key to VPS `authorized_keys` (ideally for a `deploy` user in the `docker` group, not root); store private key as `VPS_SSH_KEY` in GitHub Secrets; store `VPS_HOST` and `VPS_USER`; store VPS host fingerprint as `SSH_KNOWN_HOSTS`.

### Phase 2: VPS Environment Hardening
**Rationale:** The deploy script must have a correctly configured server before it runs. Database passwords, volume protection, and restart policies must be in place before the first automated deploy.
**Delivers:** Production-safe VPS state — non-default passwords, named volume confirmed, `restart: unless-stopped` on all services.
**Addresses:** Named volume persistence, environment variables on VPS, database initialization guard.
**Avoids:** Data wipe via `down -v` (Pitfall 1); default credentials exposed (Stack gap); containers not restarting after VPS reboot.
**Work:** Create `/opt/context-server/.env` on VPS with non-default DB password and all runtime secrets (never commit this); confirm `buddy_db_data` volume exists and is named; add `restart: unless-stopped` to all 11 services in `docker-compose.yml`; add `depends_on: condition: service_healthy` + `pg_isready` healthcheck to PostgreSQL.

### Phase 3: GitHub Actions Workflow
**Rationale:** With SSH and VPS both ready, the workflow file can be written and tested. Concurrency control must be included from the start — not added later.
**Delivers:** Automated push-to-deploy pipeline on `main`; concurrency guard preventing simultaneous deploys.
**Addresses:** GitHub Actions workflow file, concurrency lock, `workflow_dispatch` trigger.
**Avoids:** Simultaneous deploy collisions; `StrictHostKeyChecking=no` (pre-populate `known_hosts` from secret).
**Work:** Create `.github/workflows/deploy.yml` with push trigger on `main`, `concurrency: group`, `workflow_dispatch`, `appleboy/ssh-action@v1` step; set `command_timeout: 30m`; use `set -e` in script.

### Phase 4: Deploy Script + Disk Management
**Rationale:** The deploy script is the core of the pipeline and must handle memory constraints, disk cleanup, and failure signals explicitly. Build memory OOM is the highest-probability failure mode.
**Delivers:** Reliable `git pull` + `docker compose build --parallel 2` + `docker compose up -d --remove-orphans` + `docker image prune -f` pipeline.
**Addresses:** Deploy script design, Docker disk accumulation, parallel build memory pressure.
**Avoids:** OOM during parallel builds (Pitfall 2); disk fill from accumulated artifacts (Pitfall 7); no rollback path (Pitfall 10) — add pre-deploy image tagging as local rollback.
**Work:** Write deploy script; cap parallel builds at 2; add `docker image prune -f` post-build; add pre-deploy `docker tag myapp-backend:latest myapp-backend:rollback`; add `set -euo pipefail`; test full 11-service build on server before wiring into Actions.

### Phase 5: Nginx Reverse Proxy Configuration
**Rationale:** Nginx sits in front of all services and is required before the platform is publicly usable. It should be configured after services are confirmed running via direct port access.
**Delivers:** All 11 services accessible via HTTP through Nginx with correct port routing.
**Addresses:** Nginx reverse proxy configuration, path-based or port-based routing for all services.
**Avoids:** 502 Bad Gateway from Nginx not reaching Docker containers (Pitfall 6) — validate `curl 127.0.0.1:PORT` before writing Nginx config; Nginx using Docker service names instead of `localhost:PORT`.
**Work:** Write Nginx site config for all 11 services using `127.0.0.1:PORT` upstreams; validate each upstream with `curl` from the host before enabling; use path-based routing initially (no domain yet); reload Nginx with `nginx -s reload`; document all port assignments.

### Phase 6: Next.js Production Hardening + Health Checks
**Rationale:** The four Next.js frontends currently run `npm run dev` in production containers. This must be fixed before the platform handles any real traffic. Health checks and post-deploy smoke tests complete the pipeline.
**Delivers:** Production-mode Next.js containers; post-deploy health verification wired into CI.
**Addresses:** Post-deploy health check, deployment log visibility, Next.js dev-mode in production, `NEXT_PUBLIC_*` build-time env vars.
**Avoids:** Source map exposure in production; wasted memory from dev mode; silent `NEXT_PUBLIC_API_URL=localhost` failures (Pitfall 13); Dockerfile layer cache misses (Pitfall 11).
**Work:** Update all 4 Next.js Dockerfiles to use `npm run build && npm start` (or standalone output); add Docker build args for `NEXT_PUBLIC_*` variables set to VPS IP; fix Dockerfile layer order (`COPY package*.json` → `npm ci` → `COPY . .`); add `.dockerignore`; wire existing `scripts/smoke.sh` into Actions workflow as a post-deploy step; add failure notification step.

### Phase Ordering Rationale

- SSH keys must exist before any automated command can run on the VPS (Phase 1 is an absolute blocker).
- The VPS environment (volumes, passwords, restart policies) must be correct before the first automated deploy runs — fixing data loss bugs after a deploy is much harder than before (Phase 2 before Phase 3).
- The workflow file is authored after SSH and VPS are ready so the first workflow run has a valid target (Phase 3 after Phases 1-2).
- Parallel build OOM must be addressed in the deploy script before the workflow runs a full 11-service build — testing the build locally on the server first prevents the CI job from hanging indefinitely (Phase 4 validates before wiring into Actions).
- Nginx is configured last in the services flow because services can be validated via direct port access first; Nginx is the public-facing layer, not a prerequisite for internal operation (Phase 5 after Phase 4).
- Next.js production hardening is deferred to Phase 6 so it does not block the pipeline from being functional; however, it must complete before any real user traffic is sent to the frontends (Phase 6 is a near-term requirement, not a v2 item).

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 4 (Deploy Script):** Build memory behavior on the specific VPS (unknown RAM) needs empirical testing — run a full `docker compose build --parallel 2` on the server before committing to `--parallel 2` as the cap. The correct value depends on available RAM.
- **Phase 6 (Next.js Production):** Each of the 4 Next.js frontends needs its own `NEXT_PUBLIC_*` variable audit — the specific API URLs each frontend calls must be identified and mapped to the correct VPS IP:PORT before building production images.

Phases with standard well-documented patterns (lower research burden):
- **Phase 1 (SSH):** ED25519 key generation + GitHub Secrets is a solved, documented procedure.
- **Phase 3 (Actions Workflow):** `appleboy/ssh-action@v1` YAML is fully documented; concurrency syntax is official GitHub Actions documentation.
- **Phase 5 (Nginx):** Nginx `proxy_pass http://127.0.0.1:PORT` for host-to-container is a standard configuration; all 11 ports are already known from `docker-compose.yml`.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | GitHub Actions, Docker Compose V2, appleboy/ssh-action all verified against official release pages and documentation. ED25519 key approach confirmed from multiple sources. |
| Features | HIGH | Feature list derived from official GitHub Actions docs, official Docker Compose docs, and multiple consistent community sources. Table stakes and anti-features are well-established patterns. |
| Architecture | HIGH | Four-tier architecture (GitHub → Actions → VPS → Clients) is structural fact. Nginx on host using `127.0.0.1:PORT` is verified behavior, not inference. GHCR-based upgrade path verified against official Docker build cache docs. |
| Pitfalls | HIGH | Critical pitfalls backed by official Docker CLI docs (`down -v` behavior), official Docker Compose startup order docs (`depends_on` behavior), and GitHub Actions official security documentation. OOM behavior confirmed by open GitHub issues. |

**Overall confidence:** HIGH

### Gaps to Address

- **VPS RAM capacity is unknown:** The parallel build memory recommendation (`--parallel 2`) is conservative but not calibrated to the actual server. Run `free -h` on the VPS before finalizing the build script. Adjust `--parallel N` based on available RAM (rule of thumb: 2 GB headroom per Next.js build).
- **`NEXT_PUBLIC_*` variable inventory incomplete:** Research identified the problem (build-time baking of `localhost`) but did not audit each of the 4 Next.js frontends individually. Each frontend needs its API dependencies traced before Phase 6 begins.
- **Database migration strategy deferred:** `init.sql` is a one-shot initializer. The project has no migration runner (`node-pg-migrate`, Flyway, etc.). This is not a CI/CD blocker but becomes critical the moment a schema change is needed in production. Should be planned before Phase 6 or as a separate milestone.
- **Domain and SSL:** Nginx is configured for IP-only access. When a domain is registered, Certbot + Let's Encrypt setup will be required. This is a separate milestone; the current Nginx config is intentionally HTTP-only.
- **Rollback strategy limited by no registry:** With build-on-server (no GHCR), rollback requires pre-deploy image tagging (`docker tag latest rollback`). This is documented as a manual procedure. Automated rollback requires the GHCR-based upgrade path.

---

## Sources

### Primary (HIGH confidence)
- [Docker Compose CLI reference — `down` flags](https://docs.docker.com/reference/cli/docker/compose/down/) — confirmed `-v` removes named volumes
- [Docker Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/) — confirmed `depends_on` default vs `condition: service_healthy`
- [Docker Compose production docs](https://docs.docker.com/compose/how-tos/production/) — restart policies, update workflow
- [Docker Compose services reference](https://docs.docker.com/reference/compose-file/services/) — restart options, healthcheck YAML
- [Docker build cache invalidation](https://docs.docker.com/build/cache/invalidation/) — layer order determines cache behavior
- [GitHub Actions: Deploying with GitHub Actions](https://docs.github.com/en/actions/use-cases-and-examples/deploying/deploying-with-github-actions) — official deployment patterns
- [GitHub Actions: Security Hardening](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions) — secrets, supply chain risks
- [GitHub Actions: Using Concurrency](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/using-concurrency) — concurrency group syntax
- [appleboy/ssh-action official README](https://github.com/appleboy/ssh-action) — input schema, ED25519, v1.2.5 release
- [Docker Compose V2 migration](https://www.docker.com/blog/new-docker-compose-v2-and-v1-deprecation/) — `docker compose` vs `docker-compose` deprecation

### Secondary (MEDIUM confidence)
- [ServiceStack SSH + Docker Compose deployment](https://docs.servicestack.net/ssh-docker-compose-deploment) — complete workflow pattern
- [Wiz GitHub Actions security guide](https://www.wiz.io/blog/github-actions-security-guide) — root SSH risks, supply chain incidents
- [GitGuardian GitHub Actions cheat sheet](https://blog.gitguardian.com/github-actions-security-cheat-sheet/) — secrets leak patterns
- [Nginx Docker reverse proxy (OneUptime, Jan 2026)](https://oneuptime.com/blog/post/2026-01-16-docker-nginx-reverse-proxy/view) — Nginx upstream config
- [Nick Janetakis: Production Docker Compose best practices](https://nickjanetakis.com/blog/best-practices-around-production-ready-web-apps-with-docker-compose) — consistent with official docs
- [Docker Compose OOM GitHub issue #12613](https://github.com/docker/compose/issues/12613) — parallel build memory behavior
- [Next.js Docker build hanging discussion #58422](https://github.com/vercel/next.js/discussions/58422) — Next.js parallel build OOM

### Tertiary (LOW confidence, patterns verified elsewhere)
- [Zero Downtime Deployment — thayto.com](https://thayto.com/blog/zero-downtime-deployment-with-docker-compose-in-an-oci-vps-using-github-actions) — consistent with other sources
- [Stop Misusing Docker Compose — dFlow](https://dflow.sh/blog/stop-misusing-docker-compose-in-production-what-most-teams-get-wrong) — key claims verified against official docs

---
*Research completed: 2026-02-20*
*Ready for roadmap: yes*
