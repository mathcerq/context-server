# Feature Landscape: CI/CD Docker Deployment Pipeline

**Domain:** CI/CD pipeline for multi-service Docker Compose app deployed to a single VPS
**Researched:** 2026-02-20
**Confidence:** HIGH (majority of findings verified via official GitHub Actions docs, official Docker Compose docs, and multiple consistent community sources)

---

## Context

This project deploys 11 Node.js/Next.js microservices to a single VPS (72.61.52.70) using Docker Compose. The CI/CD trigger is GitHub Actions on push to main. The VPS already has Docker and Nginx installed. There is no image registry — images are built directly on the server. Access is via IP only (no domain/SSL yet).

The existing codebase already provides:
- All 11 Dockerfiles (one per service)
- `docker-compose.yml` with `depends_on`, healthchecks, named volumes
- A `Makefile` with `up`, `down`, `restart`, `health` targets
- Smoke test scripts for all 11 services in `scripts/`
- `db/init.sql` for schema initialization

This shapes what counts as "table stakes" — foundational pipeline features that are either missing or need production hardening.

---

## Table Stakes

Features that must exist for the pipeline to be considered reliable. Missing any of these = the pipeline is not production-grade.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **GitHub Actions workflow file** | The CI/CD trigger — without it, nothing runs automatically | Low | `.github/workflows/deploy.yml`, push trigger on `main` branch |
| **SSH key secret in GitHub** | Required to connect GitHub Actions runner to the VPS securely | Low | `SSH_PRIVATE_KEY`, `SSH_HOST`, `SSH_USER` stored as GitHub repository secrets; ED25519 key recommended |
| **Dedicated deploy user or key** | Never reuse personal SSH keys for automation | Low | Generate a key pair specifically for CI; add public key to VPS `authorized_keys` |
| **Git pull on server** | Gets latest code (including updated docker-compose.yml) onto the server before build | Low | `git pull origin main` as first step of deploy script |
| **Build on server (`docker compose build`)** | Since there's no image registry, images must be built where they will run | Medium | Covers all 11 services in one `docker compose build` command; slow on first run |
| **`docker compose up -d --remove-orphans`** | Starts/restarts all services in detached mode; removes containers for deleted services | Low | `--remove-orphans` prevents stale containers accumulating |
| **Concurrency lock on workflow** | Prevents two simultaneous deployments from colliding on the VPS | Low | GitHub Actions `concurrency: group` with `cancel-in-progress: true` |
| **Environment variables / secrets on VPS** | Credentials (DB password, API keys) must not be in the repo but must be available at runtime | Medium | `.env` file on VPS, outside the repo; referenced by docker-compose; never committed |
| **Database initialization guard** | `db/init.sql` must run on first deploy but must NOT re-run on subsequent deploys (would wipe data) | Medium | Already handled by `docker-entrypoint-initdb.d/` — only runs if the data volume is empty; protect the named volume `buddy_db_data` |
| **Named volume persistence** | PostgreSQL data (`buddy_db_data`) must survive deploys | Low | Already configured in docker-compose.yml; `docker compose down` (not `down -v`) in deploy script |
| **Nginx reverse proxy configuration** | Routes external HTTP traffic to the correct container ports | Medium | 11 services on ports 3000-5000; Nginx config maps paths or subpaths to upstream containers |
| **Post-deploy health check** | Verify all containers are running after deploy completes | Low | `docker compose ps` or curl the health endpoints from the server itself; already have scripts/smoke scripts for this |
| **Deployment log visibility** | Ability to see what happened during a deploy and diagnose failures | Low | GitHub Actions run log is the primary artifact; `docker compose logs --tail=100` on server for runtime logs |

---

## Differentiators

Features that meaningfully improve reliability or developer experience, but the pipeline functions without them.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **`workflow_dispatch` manual trigger** | Let developers trigger a deploy without pushing code (e.g., to retry a failed deploy) | Low | Add `workflow_dispatch:` to the `on:` block; zero effort, high value |
| **Per-step SSH connection reuse** | Single SSH session executes all deploy commands atomically, reducing partial-state risk | Low | Use `appleboy/ssh-action` to run all commands in one SSH step vs multiple steps |
| **Deploy script extracted to shell file** | `scripts/deploy.sh` on the server makes the workflow YAML clean and the deploy logic testable locally | Low | SSH runs `bash ~/app/scripts/deploy.sh`; script handles pull, build, restart, health check |
| **Graceful service restart (not full down/up)** | `docker compose up -d --build` only recreates containers that changed, leaving unchanged services running | Medium | Avoids restarting the database when only a frontend changed; already the default behavior of `up -d` |
| **Post-deploy smoke test** | Run the existing smoke scripts (scripts/*.sh) after deploy to verify each service responds | Medium | Existing scripts already test all 11 endpoints; wire into GitHub Actions as a final job step |
| **Rollback instruction in runbook** | Document how to deploy a previous commit manually — not automated, but needed the first time something breaks | Low | `git checkout <sha> && bash scripts/deploy.sh`; document in README or `.planning/` |
| **Docker system prune on schedule** | Old build layers accumulate on the VPS and consume disk; periodic cleanup prevents disk-full failures | Low | `docker image prune -f` after successful build in deploy script; or a cron job on the server |
| **Restart policy on all services** | `restart: unless-stopped` in docker-compose.yml ensures services auto-restart after VPS reboot | Low | Currently missing from `docker-compose.yml` for most services; add to all service definitions |
| **Nginx upstream health check via `proxy_next_upstream`** | Nginx retries a failed upstream before returning 502 to the user | Medium | Useful buffer when containers are restarting; single line per location block |
| **Deployment notification** | Notify a Slack channel or GitHub commit status when deploy succeeds or fails | Low | `appleboy/telegram-action` or GitHub commit status API; improves team visibility |
| **Build cache warming** | `docker compose build` caches layers; warming the cache (e.g., `--cache-from`) reduces build time | Medium | For build-on-server approach, layer cache is naturally preserved between deploys as long as images aren't pruned; avoid aggressive pruning |

---

## Anti-Features

Things that seem useful but should explicitly NOT be built for this VPS/simplicity context.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| **Container image registry (Docker Hub / GHCR / ECR)** | Adds infrastructure to manage, authentication to configure, and network transfer on every deploy — for a single-server setup, unnecessary | Build directly on the VPS; pull source code via git; build in-place |
| **Self-hosted GitHub Actions runner on the VPS** | Tempting shortcut but mixes CI runner with production server; a runaway job can kill production; security surface increases | Use GitHub-hosted runners + SSH into VPS to execute deploy commands |
| **Blue-green deployment** | Requires double the container memory, complex Nginx config reloads, and careful traffic switching — overkill for a single-developer team at this stage | Accept brief restart downtime (seconds per service with `up -d`); add blue-green later when uptime SLA exists |
| **Canary releases** | Requires traffic splitting infrastructure (multiple service versions running simultaneously) — massively over-engineered for 11 containers on a single VPS | Deploy all-or-nothing; test in staging if downtime risk is unacceptable |
| **Kubernetes / Docker Swarm** | Full orchestration platforms for multi-node, auto-scaling workloads — the VPS is single-node and Compose handles orchestration adequately | Stick with Docker Compose; out of scope per PROJECT.md |
| **`docker compose down` before `up` in deploy script** | Causes unnecessary full downtime for the database and all services even when only one changed | Use `docker compose up -d --build --remove-orphans`; only recreates containers with changes |
| **`docker compose down -v` in deploy script** | Destroys the named volume `buddy_db_data`, wiping the database on every deploy | Never use `-v` in deploy; preserve volumes |
| **Staging environment** | A full second environment doubles infrastructure cost and complexity — premature at this stage | Use a feature branch + manual review before merging to main; out of scope per PROJECT.md |
| **Automated rollback** | Requires version-tagged images stored in a registry, plus logic to detect failure and switch — the build-on-server approach doesn't preserve previous images by default | Document manual rollback steps; add automated rollback after registry is introduced |
| **SSL/TLS in this milestone** | Requires domain name, Certbot/Let's Encrypt, ACME challenge handling — none available yet (IP-only) | Deploy without SSL now; add in the next milestone when a domain is configured |
| **Secret management systems (Vault, AWS SM)** | Operational overhead disproportionate to a single-server project; GitHub Secrets + `.env` file on server is sufficient | GitHub repository secrets for pipeline variables; `.env` file on VPS for runtime variables |
| **Multi-stage test environment in pipeline** | Running integration tests against live services in a CI runner is complex and slow for 11 services | Use the existing smoke scripts post-deploy to verify the real environment; skip pre-deploy integration test matrix |

---

## Feature Dependencies

Dependencies determine build order. Features must be built in this sequence:

```
[1] SSH credentials (secrets in GitHub + authorized_keys on VPS)
    |
    v
[2] GitHub Actions workflow file (.github/workflows/deploy.yml)
    |
    +---> Concurrency lock (in workflow)
    +---> workflow_dispatch trigger (in workflow)
    |
    v
[3] VPS environment setup (.env file, named volume protection)
    |
    v
[4] Deploy script (git pull → docker compose build → up -d --remove-orphans)
    |
    v
[5] Nginx reverse proxy config (routes traffic to containers by port)
    |
    v
[6] Post-deploy health check (smoke test or docker compose ps)
    |
    v
[7] Differentiators: prune, restart policies, notifications, runbook
```

**Critical path:** Steps 1-6 must all complete before the pipeline is usable. Step 7 is additive.

**Blocking dependencies:**
- Nginx config (step 5) is blocked by knowing which ports all 11 services expose — already known from docker-compose.yml
- Database initialization (implicit in step 4) depends on the named volume being preserved — ensured by NOT using `down -v`
- Health check (step 6) depends on Nginx being correctly configured so HTTP responses come back on the expected paths

---

## MVP Recommendation

For the first working pipeline, prioritize in this order:

1. SSH key secret creation + VPS authorized_keys (prerequisite for everything)
2. GitHub Actions workflow with push-to-main trigger and concurrency control
3. VPS `.env` file with production credentials (non-default passwords)
4. Deploy script: `git pull` + `docker compose build` + `docker compose up -d --remove-orphans`
5. Nginx config: map ports 3000-5000 to upstream blocks for all 11 services
6. Post-deploy health check using `docker compose ps` or a curl loop

**Total estimated complexity for MVP:** Medium. No novel infrastructure — this is standard SSH-triggered Compose deployment. The most time-consuming parts are the Nginx configuration (11 services = 11 upstream blocks) and ensuring production environment variables are set correctly without ever committing secrets.

Defer to post-MVP:
- Docker image prune (adds 5 min, important but not blocking)
- `restart: unless-stopped` on all services (quick but not urgent before first deploy)
- `workflow_dispatch` trigger (add immediately after first successful automated deploy)
- Smoke test integration into workflow (wire existing scripts in after confirming they work from the server itself)
- Rollback runbook (document after first deploy completes successfully)

---

## Sources

- [GitHub Actions: Deploying with GitHub Actions (official)](https://docs.github.com/en/actions/use-cases-and-examples/deploying/deploying-with-github-actions) — HIGH confidence
- [GitHub Actions: Security Hardening (official)](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions) — HIGH confidence
- [GitHub Actions: Using Concurrency (official)](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/using-concurrency) — HIGH confidence
- [Docker Compose: Use in Production (official Docker Docs)](https://docs.docker.com/compose/how-tos/production/) — HIGH confidence
- [Nick Janetakis: Best Practices for Production-Ready Docker Compose](https://nickjanetakis.com/blog/best-practices-around-production-ready-web-apps-with-docker-compose) — MEDIUM confidence (single authoritative community source, consistent with Docker official docs)
- [ServiceStack: GitHub Actions SSH + Docker Compose Deployment](https://docs.servicestack.net/ssh-docker-compose-deploment) — MEDIUM confidence (detailed real-world pattern, verified with official GitHub Actions docs)
- [docker-rollout (zero-downtime Docker Compose plugin)](https://github.com/wowu/docker-rollout) — MEDIUM confidence (community tool, multiple sources reference it)
- [Zero Downtime Deployment with Docker Compose + GitHub Actions](https://thayto.com/blog/zero-downtime-deployment-with-docker-compose-in-an-oci-vps-using-github-actions) — LOW confidence (single blog, but consistent pattern with other sources)
- [Docker Anti-Patterns (Codefresh)](https://codefresh.io/blog/docker-anti-patterns/) — MEDIUM confidence (widely cited, consistent with Docker official docs)
- [Stop Misusing Docker Compose in Production (dFlow)](https://dflow.sh/blog/stop-misusing-docker-compose-in-production-what-most-teams-get-wrong) — LOW confidence (single blog, verified key claims against official Docker docs)
- [webfactory/ssh-agent GitHub Action](https://github.com/webfactory/ssh-agent) — MEDIUM confidence (official action repository)
- [appleboy/ssh-action GitHub Action](https://github.com/appleboy/ssh-action) — MEDIUM confidence (widely used, official action repository)
