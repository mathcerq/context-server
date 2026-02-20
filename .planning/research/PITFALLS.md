# Domain Pitfalls: Docker Compose VPS Deployment via GitHub Actions SSH

**Domain:** CI/CD for multi-service Docker Compose on a VPS
**Researched:** 2026-02-20
**Project context:** 11-service Buddy Platform (4 Next.js + 6 Express + 1 mock), PostgreSQL 16 + pgvector, Nginx on host, build-on-server (no registry), root SSH access

---

## Critical Pitfalls

Mistakes that cause data loss, security incidents, or full deployment failure.

---

### Pitfall 1: PostgreSQL Data Wipe via `docker compose down -v`

**What goes wrong:** A deploy script that runs `docker compose down` with the `-v` / `--volumes` flag
destroys the named volume containing the PostgreSQL database. All production data is wiped.
This happens when developers copy a local teardown habit (`down -v` clears everything cleanly
locally) into the production deploy script.

**Why it happens:** `docker compose down` alone does NOT remove named volumes — that is safe.
`docker compose down -v` removes every named and anonymous volume declared in the Compose file,
including `postgres_data`. A one-character flag difference causes irrecoverable data loss.
(Confirmed: [Docker Compose CLI docs](https://docs.docker.com/reference/cli/docker/compose/down/))

**Consequences:** Complete database wipe on every deployment. Application starts fresh with an empty
schema on the next `up`, or fails entirely if `init.sql` is not automatically re-run.

**Warning signs:**
- Deploy script contains `docker compose down -v` or `docker-compose down --volumes`
- Schema initialization (`db/init.sql`) runs on every deploy (sign that DB was wiped)
- Application logs show "relation does not exist" errors after a redeploy

**Prevention:**
1. The deploy script must use `docker compose down` (no `-v`) or, preferably, `docker compose up -d --build` without a prior `down` at all.
2. Declare the PostgreSQL volume as a named top-level volume in `docker-compose.yml`:
   ```yaml
   volumes:
     postgres_data:
   ```
   Named volumes survive `docker compose down` and even survive `docker compose down -v` if declared as `external: true`.
3. Add a pre-deploy check: `docker volume ls | grep postgres_data` — if missing, abort and alert.
4. Take a `pg_dump` backup before every deploy run.

**Phase:** SSH/deploy script setup phase — validate this before first live deployment.

---

### Pitfall 2: Building 11 Services Simultaneously Exhausts Server Memory

**What goes wrong:** `docker compose up -d --build` with 11 services triggers parallel Docker builds.
Node.js / Next.js builds are memory-intensive (often 2–4 GB per build). A VPS with 4–8 GB RAM
can OOM-kill mid-build, leaving containers in a broken half-built state. The server may become
unresponsive during the build window.

**Why it happens:** Docker Compose V2 builds services in parallel by default. Four Next.js services
building simultaneously is a known OOM scenario. There is a documented issue where Docker Compose
V2 memory allocation during parallel builds causes hangs that never recover.
([Docker issue #12613](https://github.com/docker/compose/issues/12613),
[Next.js discussion #58422](https://github.com/vercel/next.js/discussions/58422))

**Consequences:** Incomplete builds, crashed containers, an unresponsive server requiring a manual
SSH session to recover. The GitHub Actions job times out or hangs indefinitely.

**Warning signs:**
- `docker compose up --build` hangs at "Creating optimized production build" for Next.js services
- Server becomes unreachable during deploy
- `docker stats` shows memory usage approaching 100% during builds
- Build logs show "Killed" (OOM signal) with no error code

**Prevention:**
1. Use `--parallel 2` or `--parallel 3` to cap concurrent builds:
   ```bash
   docker compose build --parallel 2 && docker compose up -d
   ```
2. Build services sequentially for memory-constrained servers:
   ```bash
   docker compose build service-a service-b && docker compose up -d service-a service-b
   ```
3. Verify server memory headroom before each build (`free -h` in the deploy script).
4. Set `NODE_OPTIONS=--max-old-space-size=2048` in Next.js Dockerfiles to cap per-process memory.
5. Use `NEXT_PRIVATE_STANDALONE=true` (Next.js standalone output) to reduce build-time memory
   pressure and shrink final image size.

**Phase:** Initial GitHub Actions workflow setup — test full build on server before merging the pipeline.

---

### Pitfall 3: Secrets in `.env` Committed or Exposed in Workflow Logs

**What goes wrong:** The `.env` file containing database passwords, API keys, and JWT secrets is
either (a) committed to the git repository and thus readable by anyone with repo access, or
(b) echoed into GitHub Actions logs during debugging (`echo $DB_PASSWORD`, `env | grep DB`).

**Why it happens:** Developers create `.env` locally and forget to `.gitignore` it. Or they add
`env` debug steps to troubleshoot CI failures, not realising GitHub Actions logs are persistent
and accessible to all repository collaborators. Millions of secrets are leaked this way annually.
([GitGuardian GitHub Actions cheat sheet](https://blog.gitguardian.com/github-actions-security-cheat-sheet/))

**Consequences:** Database credentials, JWT secrets, and API keys are public. Attacker can wipe
the database, impersonate users, or laterally pivot to other services.

**Warning signs:**
- `.env` is NOT listed in `.gitignore`
- `git log --all -- .env` shows any commits containing it
- GitHub Actions workflow steps use `echo $SECRET` for debugging
- Workflow YAML uses `env:` at the job level rather than step level (over-scoped secrets)

**Prevention:**
1. Add `.env` and `.env.*` (except `.env.example`) to `.gitignore` immediately.
2. Store all production secrets as GitHub Actions secrets (Settings → Secrets → Actions). Reference
   them as `${{ secrets.DB_PASSWORD }}` — they are redacted from logs.
3. Create `.env.example` with placeholder values and commit that instead.
4. The deploy script copies secrets from GitHub Actions environment to the server's `.env` via SSH,
   or the `.env` is pre-placed on the server and never touches the CI pipeline.
5. Never scope secrets to the entire job — scope to the specific step that needs them.
6. Scan git history with `git-secrets` or `trufflehog` before first push to ensure no accidental
   historical commits.

**Phase:** Secrets management setup (before any live deploy runs).

---

### Pitfall 4: SSH as Root With Static Long-Lived Key in GitHub Secrets

**What goes wrong:** The deploy uses a static private SSH key stored in GitHub Secrets that
authenticates as `root` on the production server. If this key is compromised — via a
supply-chain attack on a GitHub Action, a secret-scraping malware in CI, or a repository
breach — the attacker has unrestricted root access to the production server.

**Why it happens:** Root SSH is the path of least resistance. The project already has root SSH
access (`72.61.52.70` with root). Using root avoids permissions headaches with Docker.
Static keys feel simple and do not expire.

**Consequences:** Full server compromise. An attacker can run arbitrary commands as root,
exfiltrate the database, install persistent backdoors, or pivot to other infrastructure.
Recent incidents (tj-actions/changed-files, Nx monorepo malware) demonstrate this is an
active attack vector in 2025.
([Wiz GitHub Actions security guide](https://www.wiz.io/blog/github-actions-security-guide))

**Warning signs:**
- `authorized_keys` on the server contains the key used by GitHub Actions for the root user
- GitHub Actions secret `SSH_PRIVATE_KEY` grants root access
- No IP restriction or `command=` restriction on the authorized key
- Third-party Actions (e.g., `appleboy/ssh-action`) used without version pinning to a commit hash

**Prevention:**
1. **Minimum viable improvement:** Create a dedicated `deploy` user that is a member of the
   `docker` group (grants Docker access without sudo):
   ```bash
   useradd -m deploy && usermod -aG docker deploy
   ```
   Use this user's key in GitHub Secrets, not root's.
2. Restrict the authorized key with `command=` to only allow the deploy script:
   ```
   command="/home/deploy/deploy.sh",no-pty,no-agent-forwarding,no-port-forwarding ssh-rsa AAAA...
   ```
3. Pin any third-party GitHub Actions to a specific commit SHA, not a tag:
   ```yaml
   uses: appleboy/ssh-action@master  # BAD
   uses: appleboy/ssh-action@1d4afc  # GOOD (pin to commit SHA)
   ```
4. If remaining as root: use `AllowUsers root` with `Match Address [GitHub_Actions_IP]` in
   `sshd_config` (though GitHub Actions IPs rotate, this is impractical without allow-listing).
5. Rotate the SSH key immediately if any supply-chain incident affects actions used in the workflow.

**Phase:** SSH setup phase — address before any production secrets are configured.

---

### Pitfall 5: `StrictHostKeyChecking=no` Opens MITM Attacks

**What goes wrong:** The deploy script or SSH command uses `-o StrictHostKeyChecking=no` to avoid
the "Are you sure you want to connect?" interactive prompt in CI. This disables host key
verification, making the connection vulnerable to man-in-the-middle attacks.

**Why it happens:** First-time SSH from a GitHub Actions runner fails with "Host key verification
failed" because `~/.ssh/known_hosts` does not exist on the ephemeral runner. The quickest fix
is `StrictHostKeyChecking=no`. It works, and developers leave it in.
([GitHub Docs: Error Host key verification failed](https://docs.github.com/en/authentication/troubleshooting-ssh/error-host-key-verification-failed))

**Consequences:** An attacker positioned between the GitHub Actions runner and the server can
intercept and modify deployment commands — injecting malicious code or exfiltrating secrets
passed over the SSH session.

**Warning signs:**
- Workflow contains `ssh -o StrictHostKeyChecking=no`
- `~/.ssh/known_hosts` is not populated before the SSH connection step
- `known_hosts` is not stored as a GitHub secret

**Prevention:**
1. Pre-populate `known_hosts` in the workflow using `ssh-keyscan`:
   ```yaml
   - name: Add server to known_hosts
     run: |
       mkdir -p ~/.ssh
       ssh-keyscan -H 72.61.52.70 >> ~/.ssh/known_hosts
   ```
2. Better: store the server's host fingerprint as a GitHub Secret (`SSH_KNOWN_HOSTS`), then:
   ```yaml
   - name: Configure known_hosts
     run: |
       mkdir -p ~/.ssh
       echo "${{ secrets.SSH_KNOWN_HOSTS }}" >> ~/.ssh/known_hosts
   ```
   This prevents fingerprint substitution attacks if the server IP is ever reused.
3. Do NOT use `-o StrictHostKeyChecking=no` in any production-facing SSH command.

**Phase:** GitHub Actions workflow setup — apply before first live run.

---

## Moderate Pitfalls

Mistakes that cause downtime, delays, or technical debt.

---

### Pitfall 6: Nginx (Host) Cannot Reach Docker Compose Services

**What goes wrong:** Nginx is configured as a reverse proxy on the host OS, but `proxy_pass`
points to `localhost:3000`. Docker containers expose ports to `127.0.0.1` by default on Linux,
which should work, but port mapping behavior varies. More commonly: the developer uses the
container's internal port instead of the mapped host port, or does not publish the port at all.

**Why it happens:** Nginx on the host is outside Docker networking. It cannot use Docker service
names (`proxy_pass http://journey-designer-web:3000`). It must reach containers through their
published host ports. Forgetting to publish a port in `docker-compose.yml` makes the service
invisible to the host-level Nginx.
(Network configuration causes 90% of proxy failures — confirmed by multiple community sources)

**Consequences:** 502 Bad Gateway for every route. Services appear deployed but are unreachable.

**Warning signs:**
- Nginx error log shows `connect() failed (111: Connection refused)`
- `docker ps` shows services running but no `0.0.0.0:XXXX->XXXX/tcp` port mapping
- `docker-compose.yml` service has `expose:` instead of `ports:`

**Prevention:**
1. Every service that Nginx proxies to must have a `ports:` mapping in `docker-compose.yml`:
   ```yaml
   services:
     journey-designer-web:
       ports:
         - "3000:3000"
   ```
2. Nginx `proxy_pass` must use the host-mapped port:
   ```nginx
   location / {
     proxy_pass http://127.0.0.1:3000;
   }
   ```
3. Validate with `curl http://127.0.0.1:3000` from the host before touching Nginx config.
4. Document port assignments for all 11 services to avoid port conflicts:
   - Frontends: 3000, 3100, 3200, 3300
   - Backends: 4000, 4100, 4200, 4300, 4400, 4500, 5000

**Phase:** Nginx reverse proxy setup phase.

---

### Pitfall 7: Disk Fills Up From Accumulated Docker Build Artifacts

**What goes wrong:** Every deploy builds new Docker images from source. Old image layers, dangling
images, and build cache accumulate. A VPS with 40–80 GB disk can fill up in weeks with 11
services being rebuilt on every commit. Docker halts all operations when the disk is full.
([Virtualization Howto, Dec 2025](https://www.virtualizationhowto.com/2025/12/docker-is-slowly-filling-up-your-home-lab-disk-space-and-the-tool-i-use-to-fix-it/))

**Why it happens:** Building on the server (no registry) means every image stays locally. Docker
does not automatically clean up old build layers. Build cache for Node.js projects is
particularly large. With 11 services × 2+ GB per build cache = tens of GB accumulate quickly.

**Consequences:** `no space left on device` errors during builds. Containers crash if their
writable layer runs out of space. The server becomes unreachable if system partitions fill.

**Warning signs:**
- `df -h` shows `/var/lib/docker` partition at >70% usage
- `docker system df` shows large "Build Cache" or "Images" sections
- Builds start failing with cryptic errors (often "internal error" masking a disk-full condition)

**Prevention:**
1. Add a `docker system prune -f` step to the deploy script before each build:
   ```bash
   docker system prune -f --filter "until=24h"
   ```
   The `--filter "until=24h"` flag keeps recent layers (cache hits) while removing stale ones.
2. Do NOT use `docker system prune -a` in the deploy script — it removes all unused images,
   destroying cache and making the next build slow.
3. Set up a weekly cron job on the server:
   ```bash
   0 3 * * 0 /usr/bin/docker image prune -f
   ```
4. Monitor disk usage as a health check step in the GitHub Actions workflow:
   ```bash
   df -h /var/lib/docker | awk 'NR==2 {if ($5+0 > 80) exit 1}'
   ```
5. Consider mounting `/var/lib/docker` on a separate partition if disk pressure is a concern.

**Phase:** Deploy script setup + ongoing monitoring.

---

### Pitfall 8: Database Migration on Schema Change Blocks or Fails Silently

**What goes wrong:** The project has `db/init.sql` as a schema initializer. On the first deploy,
PostgreSQL runs it automatically (Docker entrypoint only runs `init.sql` when the data directory
is empty). On subsequent deploys with schema changes, `init.sql` is NOT re-run. Schema changes
go unapplied, and services that depend on new columns or tables fail at runtime, not at deploy
time.

**Why it happens:** The PostgreSQL Docker image's initialization scripts (`/docker-entrypoint-initdb.d/`)
only execute when the data directory is empty. This is intentional (idempotency), but it means
`init.sql` is a one-shot initializer, not a migration runner.

**Consequences:** Silent data model mismatch between code and database. Application errors appear
at runtime (e.g., "column does not exist"), not immediately after deploy. Rollback is complex
because the old containers are gone.

**Warning signs:**
- `init.sql` contains `CREATE TABLE IF NOT EXISTS` — correct for initializer, but no ALTER TABLE
  migrations
- No migration tool (Flyway, Liquibase, node-pg-migrate, Prisma Migrate) in the stack
- Schema changes deployed as "UPDATE init.sql and redeploy" rather than versioned migrations

**Prevention:**
1. Treat `init.sql` as the baseline schema only. Any schema change after the initial deploy must
   be a separate, versioned migration.
2. For this stack (Express.js backends), add a lightweight migration tool — `node-pg-migrate` or
   a simple numbered SQL file runner — and run it as the entrypoint of a migration service or
   as a pre-start hook in the backend service.
3. Never manually modify the database without a corresponding migration file committed to git.
4. Test migrations against a copy of the production volume before applying to production.

**Phase:** Database setup phase — establish migration strategy before first deploy, not after.

---

### Pitfall 9: `depends_on` Does Not Wait for PostgreSQL to Be Ready

**What goes wrong:** Backend services declare `depends_on: postgres` but start connecting to the
database before PostgreSQL finishes its own initialization (WAL recovery, extension loading for
pgvector). The service crashes with "ECONNREFUSED" or "the database system is starting up" and
may enter a restart loop.

**Why it happens:** By default, `depends_on` only waits for the container to be _running_, not
_healthy_. PostgreSQL can be running (container started) but not accepting connections for
30–60 seconds during first-time initialization with pgvector.
([Docker Compose startup order docs](https://docs.docker.com/compose/how-tos/startup-order/))

**Consequences:** Backend services crash-loop on first deploy. If `restart: unless-stopped` is
set, they eventually recover, but the delay can be minutes and logs appear alarming.

**Warning signs:**
- Backend logs show "getaddrinfo ENOTFOUND postgres" or "Connection refused" immediately after deploy
- Services restart multiple times before stabilising
- `depends_on: postgres` uses no `condition:` attribute

**Prevention:**
1. Add a healthcheck to the postgres service:
   ```yaml
   services:
     postgres:
       healthcheck:
         test: ["CMD", "pg_isready", "-U", "postgres"]
         interval: 5s
         timeout: 5s
         retries: 10
         start_period: 30s
   ```
2. Change all backend `depends_on` to use `condition: service_healthy`:
   ```yaml
   services:
     backend:
       depends_on:
         postgres:
           condition: service_healthy
   ```
3. The `start_period: 30s` is critical for pgvector: it gives PostgreSQL time to compile the
   extension before health checks count as failures.

**Phase:** Initial docker-compose.yml setup / deploy validation phase.

---

### Pitfall 10: Deploy Script Has No Rollback Path

**What goes wrong:** A failed deploy leaves services in an inconsistent state — some containers
running the new image, others still on the old image, or some containers down. There is no
automated rollback, so the engineer must SSH in manually, figure out the state, and manually
recover. Meanwhile, the application is partially or fully down.

**Why it happens:** The straightforward deploy (`git pull && docker compose up -d --build`)
does not preserve the previous container state. If the build fails partway through, some services
have been rebuilt and others have not.

**Consequences:** Extended downtime during incident response. Manual recovery under pressure leads
to further mistakes. No clear "undo" button.

**Warning signs:**
- Deploy script has no error-handling (`set -e` or explicit failure checks)
- GitHub Actions workflow has no failure notification step
- No record of which image version was running before the deploy

**Prevention:**
1. Tag images before deploy. Before `docker compose up -d --build`, record the current image IDs:
   ```bash
   docker compose images | tee /tmp/pre-deploy-images.txt
   ```
2. Add `set -e` and `set -o pipefail` to the deploy script so it exits on first failure.
3. For a simple rollback: keep the previous `docker-compose.yml` or a rollback script that runs
   the previous image digest. With build-on-server (no registry), this means tagging local images
   before overwriting:
   ```bash
   docker tag myapp-backend:latest myapp-backend:rollback
   ```
4. Add a GitHub Actions notification step that fires on workflow failure:
   ```yaml
   - name: Notify on failure
     if: failure()
     run: curl -X POST ${{ secrets.SLACK_WEBHOOK }} -d '{"text":"Deploy FAILED"}'
   ```
5. Add a post-deploy health check step in the workflow — poll each service's health endpoint for
   30 seconds before marking the workflow as successful.

**Phase:** Deploy script design phase.

---

## Minor Pitfalls

Mistakes that cause annoyance or slow the team down.

---

### Pitfall 11: Dockerfile Layer Order Invalidates Cache on Every Build

**What goes wrong:** Dockerfile copies the entire source directory before running `npm install`.
Any source file change invalidates the `npm install` layer, forcing a full dependency
reinstall on every build. With 11 services, this multiplies build time by 5–10x.

**Prevention:** Always copy dependency manifests first, install, then copy source:
```dockerfile
# WRONG (cache busted on every source change)
COPY . .
RUN npm ci

# CORRECT (cache survives source-only changes)
COPY package*.json ./
RUN npm ci --only=production
COPY . .
```
Add `.dockerignore` to exclude `node_modules`, `.next`, `.git` from build context.

**Phase:** Dockerfile review, early in milestone.

---

### Pitfall 12: Port Conflicts Between Services on the Host

**What goes wrong:** Two services declare the same host port mapping. `docker compose up` fails
with "port is already allocated." With 11 services and multiple developers, port assignments
drift without a canonical reference.

**Prevention:** Maintain a port assignment table in the project README or `docker-compose.yml`
comments. Validate with `docker ps` before adding a new service. Use the documented port layout
(frontends: 3000–3300, backends: 4000–5000, postgres: 5432).

**Phase:** docker-compose.yml setup.

---

### Pitfall 13: Environment Variables Not Available at Build Time vs. Runtime

**What goes wrong:** Next.js `NEXT_PUBLIC_*` variables must be available at _build time_ (baked
into the client bundle). Passing them only at runtime via Docker environment variables has no
effect — the client bundle has already been built with the default/empty values.

**Why it happens:** Developers familiar with Express (runtime env vars) apply the same mental
model to Next.js. The distinction between build-time and runtime env vars is non-obvious.

**Consequences:** Next.js frontend connects to `undefined` API URLs in production. Features that
depend on `NEXT_PUBLIC_API_URL` silently fail.

**Prevention:**
1. Pass `NEXT_PUBLIC_*` variables as Docker build args (`ARG` in Dockerfile, `build.args` in
   Compose):
   ```yaml
   services:
     journey-designer-web:
       build:
         context: .
         args:
           NEXT_PUBLIC_API_URL: ${NEXT_PUBLIC_API_URL}
   ```
2. Document which env vars are build-time vs runtime for each of the 4 Next.js services.

**Phase:** Nginx / environment setup phase.

---

### Pitfall 14: External Network Declared in Compose File Does Not Exist

**What goes wrong:** `docker-compose.yml` declares a network as `external: true`. On a fresh
server or after a `docker network prune`, the network does not exist. `docker compose up` fails
with "network not found."

**Prevention:** Either create external networks as part of the server bootstrap script, or avoid
`external: true` unless sharing a network with non-Compose containers (e.g., a host-level
monitoring agent). For this project, let Compose manage all networks internally.

**Phase:** docker-compose.yml setup.

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| SSH key setup | Using root with static key (Pitfall 4) | Create `deploy` user in docker group instead |
| GitHub Actions workflow | StrictHostKeyChecking=no (Pitfall 5) | Pre-populate known_hosts from secret |
| Deploy script design | Parallel builds OOM (Pitfall 2) | Use `--parallel 2`, test full build on server first |
| Deploy script design | No rollback path (Pitfall 10) | Add pre-deploy image tagging and health check gate |
| Secrets management | .env in git or logs (Pitfall 3) | GitHub Secrets → deploy via SSH to server's .env |
| Nginx configuration | 502 from host Nginx (Pitfall 6) | Validate `curl 127.0.0.1:PORT` before Nginx config |
| Database setup | Volume wipe from down -v (Pitfall 1) | Never use `down -v` in deploy; name all volumes |
| Database setup | Migration strategy (Pitfall 8) | Establish migration tool before first deploy |
| docker-compose.yml | depends_on not waiting for PG (Pitfall 9) | Add pg_isready healthcheck + service_healthy |
| Ongoing operations | Disk fills up (Pitfall 7) | Add `docker system prune -f --filter until=24h` to deploy |
| Dockerfiles | Cache miss on every build (Pitfall 11) | Copy package.json first, then npm ci, then source |
| Next.js frontends | Build-time env vars missing (Pitfall 13) | Use Docker build args for NEXT_PUBLIC_* |

---

## Sources

**Official Documentation (HIGH confidence):**
- [Docker Compose `down` CLI reference](https://docs.docker.com/reference/cli/docker/compose/down/) — confirmed `-v` flag removes named volumes
- [Docker Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/) — confirmed `depends_on` only waits for running state, not ready state
- [Docker build cache invalidation](https://docs.docker.com/build/cache/invalidation/) — confirmed layer order determines cache behavior
- [Docker prune documentation](https://docs.docker.com/engine/manage-resources/pruning/) — confirmed pruning behavior
- [GitHub Docs: Error host key verification failed](https://docs.github.com/en/authentication/troubleshooting-ssh/error-host-key-verification-failed)
- [GitHub Actions secure use reference](https://docs.github.com/en/actions/reference/security/secure-use)
- [Docker Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/)

**Community / Verified (MEDIUM confidence):**
- [Stop misusing Docker Compose in production — dFlow](https://dflow.sh/blog/stop-misusing-docker-compose-in-production-what-most-teams-get-wrong)
- [Top 10 GitHub Actions security pitfalls — Arctiq](https://arctiq.com/blog/top-10-github-actions-security-pitfalls-the-ultimate-guide-to-bulletproof-workflows)
- [GitHub Actions security guide — Wiz](https://www.wiz.io/blog/github-actions-security-guide)
- [GitGuardian GitHub Actions security cheat sheet](https://blog.gitguardian.com/github-actions-security-cheat-sheet/)
- [Docker disk space management — Blacksmith](https://www.blacksmith.sh/blog/a-guide-to-disk-space-management-with-docker-how-to-clear-your-cache)
- [Next.js Docker build hanging discussion — GitHub](https://github.com/vercel/next.js/discussions/58422)
- [Docker Compose OOM issue — GitHub](https://github.com/docker/compose/issues/12613)
- [Zero-downtime Docker Compose deploy — jmh.me](https://jmh.me/blog/zero-downtime-docker-compose-deploy)
