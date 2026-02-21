# Phase 3: CI/CD Pipeline - Research

**Researched:** 2026-02-20
**Domain:** GitHub Actions workflows, appleboy/ssh-action, Docker Compose deployment, workflow concurrency
**Confidence:** HIGH

---

## Summary

Phase 3 wires together the SSH channel established in Phase 1 with the VPS environment prepared in Phase 2, producing an automated deployment pipeline. The problem has five concrete sub-problems: (1) a GitHub Actions workflow that triggers on every push to `main`, (2) SSHing into the VPS and running `git pull` on the private repo at `/opt/context-server`, (3) running `docker compose build` on the server, (4) running `docker compose up -d --remove-orphans`, and (5) making all of the above idempotent — a re-run leaves all services running correctly with no data loss.

The standard approach is a single GitHub Actions workflow file (`.github/workflows/deploy.yml`) that uses the already-configured `appleboy/ssh-action@v1` to execute a multi-command shell script on the VPS. The workflow is triggered by `on: push: branches: [main]`. Concurrency cancellation (`concurrency: cancel-in-progress: true`) ensures a second push while a deploy is running cancels the older run and starts fresh. The SSH script uses `set -e` for fail-fast behavior, `cd /opt/context-server`, `git pull`, `docker compose build`, and `docker compose up -d --remove-orphans`. The `--remove-orphans` flag handles services removed from `docker-compose.yml` between deploys, satisfying PIPE-05 (idempotence).

The existing `test-ssh.yml` workflow already contains the correct skeleton (`appleboy/ssh-action@v1` with `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` secrets). Phase 3 is an extension of that, not a replacement. The one additional concern is the private repository: `git pull` on the VPS needs GitHub credentials. The clean solution is to store a GitHub PAT as a GitHub Secret (`GITHUB_PAT`) and configure the VPS git remote to use it, or pass it inline at pull time. Research below details both options.

**Primary recommendation:** Create `.github/workflows/deploy.yml` with `on: push: branches: [main]`, workflow-level concurrency with `cancel-in-progress: true`, and a single `appleboy/ssh-action@v1` step that runs `set -e && cd /opt/context-server && git pull && docker compose build && docker compose up -d --remove-orphans`. Set `command_timeout: 30m` to accommodate multi-service builds on a fresh layer cache.

---

## Standard Stack

### Core

| Tool | Version | Purpose | Why Standard |
|------|---------|---------|--------------|
| `appleboy/ssh-action` | v1.2.5 (use `@v1`) | Execute SSH commands from GitHub Actions | Already established in Phase 1; purpose-built, 6000+ stars; handles multi-line scripts, timeouts, key auth |
| GitHub Actions | N/A (GitHub-native) | Workflow orchestration triggered by git push | Native CI; no external service needed; free for public repos |
| `docker compose build` | Docker Compose V2 | Build all service images on the VPS | Builds on server (no registry); already decided in roadmap; no GHCR auth overhead |
| `docker compose up -d --remove-orphans` | Docker Compose V2 | Start/restart services after build | `-d` for detached, `--remove-orphans` removes stale containers, idempotent by design |
| GitHub Secrets | Repository-level | Store VPS credentials and GITHUB_PAT | Native GitHub feature; values masked in all logs automatically |

### Supporting

| Tool | Version | Purpose | When to Use |
|------|---------|---------|-------------|
| `git pull` | Git built-in | Pull latest commits from private repo on VPS | Executed remotely via SSH script; requires GitHub PAT |
| Workflow concurrency | GitHub Actions syntax | Cancel older deploy runs when new push arrives | Prevents parallel deploys and implements PIPE-05 success criterion 4 |
| `set -e` | bash built-in | Fail-fast: exit SSH script on first error | Replaces removed `script_stop` option in appleboy/ssh-action v1 |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `docker compose build` + `up -d` (two commands) | `docker compose up -d --build` (one command) | Two-command approach from roadmap decision; gives clearer step separation in logs; functionally equivalent; `up -d --build` is shorter but combines steps |
| Build on server | Push to GHCR + `docker pull` on server | Registry approach adds GHCR auth complexity; roadmap explicitly deferred it; build-on-server is simpler for v1 |
| PAT embedded in git remote URL | `.netrc` credential file | Both work; remote URL approach is simpler to set up one-time; see PAT strategy section below |
| `cancel-in-progress: true` | `cancel-in-progress: false` (queue) | For deploys, canceling is correct: an in-progress deploy of old code should not block the new deploy; the success criterion explicitly requires cancellation |

---

## Architecture Patterns

### Recommended Project Structure

```
.github/
└── workflows/
    ├── test-ssh.yml        # existing — manual dispatch only (Phase 1)
    └── deploy.yml          # NEW — triggers on push to main (Phase 3)
```

No new directories or source code files. Phase 3 is entirely a workflow file addition.

### Pattern 1: Workflow Triggered on Push to Main

**What:** The workflow YAML uses `on: push: branches: [main]` to trigger automatically. GitHub runs the workflow within seconds of the push landing.

**When to use:** Always — this is PIPE-01.

```yaml
# Source: https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions#on
name: Deploy to VPS

on:
  push:
    branches:
      - main
```

### Pattern 2: Concurrency with Cancel-in-Progress

**What:** A `concurrency` block at the workflow level ensures only one deploy runs at a time. When a new push triggers a second run while one is in progress, the older run is cancelled and the new one proceeds. This is PIPE-05 / success criterion 4.

**When to use:** Always — prevents parallel SSH deploys that could leave the VPS in an inconsistent state.

```yaml
# Source: https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```

The `group` key combines workflow name and ref (branch), ensuring the group is unique per workflow+branch combination. Since this workflow only runs on `main`, all deploys share one concurrency group. The `cancel-in-progress: true` cancels the running deploy when a new push arrives.

### Pattern 3: SSH Deploy Script with Fail-Fast

**What:** A single `appleboy/ssh-action@v1` step executes the full deploy sequence as a multi-line shell script. `set -e` at the top ensures any command failure aborts the entire script and the workflow step fails visibly.

**When to use:** Always — this is the deployment core (PIPE-02, PIPE-03, PIPE-04).

```yaml
# Source: appleboy/ssh-action README + github.com/appleboy/ssh-action
- name: Deploy to VPS
  uses: appleboy/ssh-action@v1
  with:
    host: ${{ secrets.VPS_HOST }}
    username: ${{ secrets.VPS_USER }}
    key: ${{ secrets.VPS_SSH_KEY }}
    command_timeout: 30m
    script: |
      set -e
      cd /opt/context-server
      git pull
      docker compose build
      docker compose up -d --remove-orphans
```

**Why `command_timeout: 30m`:** The default is 10 minutes (`10m`). With 12 services including several Next.js apps (which run `next build` inside Docker), a cold build can exceed 10 minutes on first run or when the layer cache is cold. 30 minutes provides a safe upper bound; the 31GB RAM VPS has sufficient resources.

**Why `--remove-orphans`:** If a service is removed from `docker-compose.yml` between deploys, `docker compose up -d` without this flag leaves the old container running. `--remove-orphans` removes containers that are no longer defined in the Compose file, keeping the running set in sync with the committed definition. This is essential for PIPE-05 (idempotent deploy).

**Why NOT `docker compose down` before `up -d`:** A `down` → `up -d` sequence causes unnecessary service interruption. `docker compose up -d --remove-orphans` is designed to be idempotent: running containers that match the desired state are left untouched; only changed containers are recreated. Skipping `down` eliminates downtime.

### Pattern 4: Private Repo Git Pull — PAT Strategy

**What:** The repo at `/opt/context-server` was cloned from `https://github.com/maxcardoso-git/context-server` (private). `git pull` requires GitHub credentials. Since the deploy user has no interactive session, the PAT must be pre-configured.

**Two approaches (both valid for this setup):**

**Approach A: Embedded PAT in remote URL (recommended for simplicity)**

Configure the git remote URL on the VPS to embed the PAT. This is a one-time setup step during Phase 3, run as the deploy user via SSH:

```bash
# Run once on VPS as deploy user (via SSH from local workstation or as root then su deploy)
# Source: standard git credential management
cd /opt/context-server
git remote set-url origin https://<GITHUB_PAT>@github.com/maxcardoso-git/context-server.git
```

After this, `git pull` (with no additional arguments) uses the PAT from the remote URL. The PAT is stored in `/opt/context-server/.git/config`, which is owned by `deploy:deploy` and not readable by other users.

**Security note:** The `.git/config` file will contain the PAT in plaintext. On the VPS, the deploy user owns this file and no other non-root users exist, making this acceptable for a single-purpose deploy server. The PAT must have `Contents: Read` (fine-grained) or `repo` (classic) scope for the `maxcardoso-git/context-server` repository.

**Approach B: Pass PAT via GitHub Secret in the SSH script (more dynamic)**

Store the PAT as `GITHUB_PAT` in GitHub Secrets and pass it to the SSH script to configure git credentials at deploy time:

```yaml
- name: Deploy to VPS
  uses: appleboy/ssh-action@v1
  with:
    host: ${{ secrets.VPS_HOST }}
    username: ${{ secrets.VPS_USER }}
    key: ${{ secrets.VPS_SSH_KEY }}
    envs: GITHUB_PAT
    command_timeout: 30m
    script: |
      set -e
      cd /opt/context-server
      git remote set-url origin https://$GITHUB_PAT@github.com/maxcardoso-git/context-server.git
      git pull
      docker compose build
      docker compose up -d --remove-orphans
  env:
    GITHUB_PAT: ${{ secrets.GITHUB_PAT }}
```

This approach re-configures the remote URL on every deploy. It is slightly noisier but keeps the PAT managed entirely in GitHub Secrets (not on disk). The `envs: GITHUB_PAT` parameter forwards the environment variable into the SSH session.

**Recommendation:** Approach A (one-time remote URL setup) is simpler for operations. Approach B is more portable if the PAT needs to rotate frequently. Given that Phase 2 already established the VPS setup pattern of one-time manual steps, Approach A fits naturally. However, Approach B is more automation-friendly for secret rotation. Either approach satisfies the requirements.

### Pattern 5: Idempotent Deploy Verification

**What:** The same deploy script run twice in a row leaves all services running correctly. Docker Compose is designed for this:
- `git pull` with no pending changes is a no-op (exits 0)
- `docker compose build` with no changed Dockerfiles or source files uses the layer cache (very fast)
- `docker compose up -d --remove-orphans` with no changed images finds all containers already running in the correct state and does nothing to them

**Verification (PIPE-05):**

```bash
# Run the deploy script twice, verify services are still running after second run
ssh deploy@72.61.52.70 "cd /opt/context-server && docker compose ps --format table"
# All services should show "running" status with no restart count increases
```

### Recommended Workflow File Structure

```yaml
# .github/workflows/deploy.yml
name: Deploy to VPS

on:
  push:
    branches:
      - main

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  deploy:
    name: Deploy
    runs-on: ubuntu-latest
    timeout-minutes: 45       # job-level safety net; longer than command_timeout

    steps:
      - name: Deploy to VPS via SSH
        uses: appleboy/ssh-action@v1
        with:
          host: ${{ secrets.VPS_HOST }}
          username: ${{ secrets.VPS_USER }}
          key: ${{ secrets.VPS_SSH_KEY }}
          command_timeout: 30m
          script: |
            set -e
            cd /opt/context-server
            git pull
            docker compose build
            docker compose up -d --remove-orphans
```

**Notes on this structure:**

- `timeout-minutes: 45` on the job provides a GitHub-level safety net in case `appleboy/ssh-action`'s `command_timeout` does not terminate cleanly. Job default is 360 minutes — setting an explicit shorter value prevents runaway jobs from consuming all GitHub Actions minutes.
- No `checkout` step is needed — the deploy runs entirely on the VPS via SSH; the runner does not need the source code.
- The `fingerprint` parameter is omitted in line with decision `[01-02]`: "Fingerprint verification removed for v1 (SEC-01 deferred to v2)". The existing `test-ssh.yml` also omits it.
- A single SSH step keeps the workflow simple. Multiple steps (one for pull, one for build, one for up) would require three SSH connections and complicate cancellation behavior.

### Anti-Patterns to Avoid

- **`docker compose down` before `up -d` in the deploy script:** Causes unnecessary service interruption (downtime). Not needed for idempotent deploys. Use `up -d --remove-orphans` without a preceding `down`.

- **`docker compose down -v` anywhere in the deploy script:** Destroys the `buddy_db_data` named volume, wiping the entire PostgreSQL database. Never include `-v` in any automated script.

- **Running the deploy script from a directory other than `/opt/context-server`:** Docker Compose reads the `.env` file from the current working directory. If the script runs from `~` or `/`, the `.env` file is not found and all `${VAR}` substitutions in `docker-compose.yml` produce empty strings. Always `cd /opt/context-server` before any `docker compose` command.

- **Using `script_stop: true` in appleboy/ssh-action:** This option was removed in recent versions. Use `set -e` at the top of the script block instead. The behavior is equivalent.

- **Omitting `cancel-in-progress: true`:** Without this, a second push while a deploy is running queues behind the current deploy. The first deploy finishes, then the second (now-stale) deploy runs. The success criterion explicitly requires cancellation.

- **Using `on: push` without `branches: [main]` filter:** This would trigger on every branch push, causing deploys from feature branches. Always scope to `main`.

- **`command_timeout: 10m` (the default):** With 12 services including Next.js builds, a cold build can exceed 10 minutes. Use `30m` minimum.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SSH command execution | Custom `run: ssh -i key host cmd` step | `appleboy/ssh-action@v1` | Already established in Phase 1; handles key loading, multi-line scripts, timeouts |
| Deploy concurrency control | External locking mechanism (Redis, file lock) | GitHub Actions `concurrency:` block | Native GitHub feature; no external dependency; cancels cleanly |
| Fail-fast in SSH script | Check each command's `$?` manually | `set -e` at script top | Built into bash; cleaner and less error-prone than manual exit code checking |
| Service restart | `docker compose stop && docker compose start` | `docker compose up -d` | `up -d` is declarative and idempotent; handles adds/removals/updates in one command |
| Orphan cleanup | Manual `docker rm` of old containers | `--remove-orphans` flag | Built into Compose; cross-references compose file definition automatically |

**Key insight:** The entire pipeline is four standard components assembled: a workflow trigger, a concurrency directive, a single action call, and a five-line shell script. No custom scripting needed beyond the deploy sequence itself.

---

## Common Pitfalls

### Pitfall 1: `git pull` Fails on Private Repo (No Credentials)

**What goes wrong:** The SSH script executes `git pull` and immediately fails with `Authentication failed` or hangs waiting for a username/password prompt (which is never answered in a non-interactive session).

**Why it happens:** The repo is private. The git remote at `/opt/context-server` uses HTTPS (`https://github.com/maxcardoso-git/context-server`). HTTPS requires credentials. Without a pre-configured credential helper or PAT in the remote URL, git cannot authenticate.

**How to avoid:** Before running the pipeline, configure the git remote URL on the VPS to embed the PAT:
```bash
cd /opt/context-server
git remote set-url origin https://<GITHUB_PAT>@github.com/maxcardoso-git/context-server.git
```
This is a one-time setup step (part of Phase 3 task 03-01). Alternatively, use the `envs: GITHUB_PAT` approach in the workflow (Approach B in Pattern 4 above) to configure the URL dynamically on each deploy.

**Warning signs:** Workflow fails at `git pull` with `fatal: Authentication failed` or the SSH session hangs without output for 30+ seconds before timing out.

---

### Pitfall 2: `docker compose build` Runs from Wrong Directory

**What goes wrong:** `docker compose build` fails with `no configuration file provided: not found` or reads a different `docker-compose.yml`.

**Why it happens:** `docker compose` looks for `docker-compose.yml` in the current working directory. `appleboy/ssh-action` starts the SSH session in the deploy user's home directory (`/home/deploy`), not in `/opt/context-server`.

**How to avoid:** The script must `cd /opt/context-server` before any `docker compose` command:
```bash
set -e
cd /opt/context-server    # REQUIRED — all subsequent commands use this directory
git pull
docker compose build
docker compose up -d --remove-orphans
```

**Warning signs:** `Error: no such file or directory` or `can't find a suitable configuration file`.

---

### Pitfall 3: Build Timeout with Default 10-Minute command_timeout

**What goes wrong:** `docker compose build` times out after 10 minutes. The SSH action reports the step as failed. Partial builds may leave some containers with new images and others with old images, creating a mixed-version state.

**Why it happens:** The default `command_timeout` for `appleboy/ssh-action` is `10m`. With 12 services including multiple Next.js applications (each runs `next build` inside Docker, which can take 3-5 minutes per service), a cold build exceeds 10 minutes.

**How to avoid:** Set `command_timeout: 30m` explicitly:
```yaml
with:
  command_timeout: 30m
```

The 31GB RAM VPS has ample resources. The bottleneck is build time (CPU-bound Next.js compilation), not memory.

**Warning signs:** Workflow step fails after exactly 10 minutes. VPS shows `docker build` processes still running after the action fails.

**Note on layer caching:** After the first deploy, subsequent builds use Docker's layer cache. Subsequent deploys where only application code (not dependencies) changed typically complete in 2-5 minutes. The 30-minute timeout is a safe ceiling, not a typical duration.

---

### Pitfall 4: Concurrency Cancellation Leaves Partial Deploy State on VPS

**What goes wrong:** A deploy is running `docker compose build` when cancellation occurs. The GitHub Actions job is cancelled. On the VPS, `docker build` continues running. The next deploy starts, also running `docker compose build`, causing two parallel builds to run simultaneously on the VPS.

**Why it happens:** GitHub Actions cancellation terminates the runner (the GitHub-hosted Ubuntu machine) and closes the SSH connection. The SSH action cannot send a SIGTERM to the remote process. The remote build process, now detached from the SSH session, continues running autonomously.

**How to avoid:** This is a known limitation of SSH-based CI/CD. Mitigation options:

1. **Accept the behavior** (recommended for v1): Build parallelism on a 31GB RAM VPS is safe — two concurrent builds consume more RAM but do not conflict on container names or ports. The second build will finish and `docker compose up -d` will use the latest images.

2. **Use a lock file** (not recommended): A shell-level lock (`flock`) prevents parallel deploys but blocks the new deploy until the old one finishes — essentially the same as `cancel-in-progress: false` without the cleaner UX.

3. **Background the deploy** (optional, complex): Use `nohup` or `screen` to detach the deploy from the SSH session. Not needed for v1 — acceptable complexity tradeoff.

**Recommendation for Phase 3:** Accept behavior #1. The VPS has 31GB RAM, making parallel builds safe. The new deploy's `docker compose up -d` will always use the newly built images regardless of build order. The final state is always correct.

**Warning signs:** `docker ps -a` shows the same image being built twice simultaneously after a mid-build cancellation.

---

### Pitfall 5: `--remove-orphans` Flags a Container as Orphan Incorrectly

**What goes wrong:** `docker compose up -d --remove-orphans` stops and removes a container that should still be running — typically a container started outside of the `docker-compose.yml` project context.

**Why it happens:** Docker Compose identifies "orphans" by project name label. Any container with the same project label but not defined in the current `docker-compose.yml` is removed. This can catch containers started manually with `docker run --label com.docker.compose.project=context-server ...`.

**How to avoid:** Never run ad-hoc containers using the same project name label. All services must be defined in `docker-compose.yml`. If a container must be temporary, use a different project label or no label.

**Warning signs:** A container that should be running is missing after deploy. `docker compose ps` doesn't show it. `docker ps -a | grep Exited` shows it was recently stopped.

---

### Pitfall 6: GitHub Actions Secrets Not Yet Defined for PAT

**What goes wrong:** The deploy workflow references `${{ secrets.GITHUB_PAT }}` but the secret has not been added to the repository. The env var is empty in the SSH session. `git pull` fails with authentication error.

**Why it happens:** Phase 1 established `VPS_HOST`, `VPS_USER`, and `VPS_SSH_KEY`. A `GITHUB_PAT` secret is new to Phase 3 (if using Approach B). If the task assumes the secret exists but it was never added, the workflow silently passes an empty PAT.

**How to avoid:** Phase 3 task 03-01 must explicitly add the `GITHUB_PAT` secret to GitHub repository secrets before or alongside creating the workflow file. Verify with:
```bash
gh secret list
# Expected: VPS_HOST, VPS_USER, VPS_SSH_KEY, GITHUB_PAT all listed
```

---

## Code Examples

### Complete Workflow File

```yaml
# Source: GitHub Actions docs (on, concurrency, jobs syntax) + appleboy/ssh-action README
# File: .github/workflows/deploy.yml

name: Deploy to VPS

on:
  push:
    branches:
      - main

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  deploy:
    name: Deploy
    runs-on: ubuntu-latest
    timeout-minutes: 45

    steps:
      - name: Deploy to VPS via SSH
        uses: appleboy/ssh-action@v1
        with:
          host: ${{ secrets.VPS_HOST }}
          username: ${{ secrets.VPS_USER }}
          key: ${{ secrets.VPS_SSH_KEY }}
          command_timeout: 30m
          script: |
            set -e
            cd /opt/context-server
            git pull
            docker compose build
            docker compose up -d --remove-orphans
```

### One-Time VPS Setup: Configure Git PAT (Approach A)

```bash
# Run once as deploy user on VPS (before first automated deploy)
# Source: standard git credential management
# The PAT must have Contents: Read scope for maxcardoso-git/context-server

cd /opt/context-server
git remote set-url origin https://<GITHUB_PAT>@github.com/maxcardoso-git/context-server.git

# Verify the pull works
git pull
# Expected: Already up to date. (or lists changed files)
```

### Alternative: Dynamic PAT in Workflow (Approach B)

```yaml
# Source: appleboy/ssh-action README — envs parameter usage
# Use if PAT needs to be rotated without touching VPS
- name: Deploy to VPS via SSH
  uses: appleboy/ssh-action@v1
  with:
    host: ${{ secrets.VPS_HOST }}
    username: ${{ secrets.VPS_USER }}
    key: ${{ secrets.VPS_SSH_KEY }}
    command_timeout: 30m
    envs: GITHUB_PAT
    script: |
      set -e
      cd /opt/context-server
      git remote set-url origin https://$GITHUB_PAT@github.com/maxcardoso-git/context-server.git
      git pull
      docker compose build
      docker compose up -d --remove-orphans
  env:
    GITHUB_PAT: ${{ secrets.GITHUB_PAT }}
```

### Verify Idempotence (Post-Deploy Check)

```bash
# Run on VPS to confirm all services are running after deploy
cd /opt/context-server
docker compose ps --format table

# Expected: all 12 services showing "running" status
# Service names: buddy-resource-registry, buddy-governance-insight, buddy-journey-designer-web,
# buddy-agent-web, buddy-orchestrator-web, buddy-journey-designer, buddy-orchestrator,
# buddy-capability-registry, buddy-ops-mock, buddy-db, buddy-backend, buddy-bff

# Verify no data loss
docker exec buddy-db psql -U buddy -d buddy -c "SELECT count(*) FROM customers;"
# Expected: 2 (seed rows from init.sql remain intact)
```

### Add GitHub Secret via CLI

```bash
# Source: GitHub CLI (gh) documentation
# Add GITHUB_PAT secret if using Approach B

gh secret set GITHUB_PAT --body "<your_pat_value>"

# Verify all required secrets exist
gh secret list
# Expected output includes: VPS_HOST, VPS_USER, VPS_SSH_KEY, GITHUB_PAT (if using Approach B)
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `script_stop: true` in appleboy/ssh-action | `set -e` at script top | Removed in v1.x | `set -e` is the documented replacement; same behavior, no action parameter needed |
| `docker-compose` (v1, space-less) | `docker compose` (v2, space) | V1 deprecated 2023, removed 2024 | Must use `docker compose` (with space) in all scripts |
| Manual deploy via SSH terminal | GitHub Actions + appleboy/ssh-action | Ecosystem shift ~2020 | Automated, auditable, consistent deploys |
| `docker compose down && docker compose up` | `docker compose up -d --remove-orphans` | Always available; best practice shift | Eliminates unnecessary downtime during redeploys |
| Pinning to `@master` | Pinning to `@v1` major version tag | v1.0.0 release 2023 | `@v1` auto-receives patch releases (v1.2.5 currently); no manual pin updates needed |

**`--parallel` flag for `docker compose build`:** The `--parallel` flag existed in Docker Compose V1 (Python) to parallelize builds. In Docker Compose V2 (Go), builds are parallelized by default using BuildKit. The `--parallel` flag is no longer listed in V2's `docker compose build` help output. Do NOT add `--parallel` to the build command — it will either be silently ignored or cause an error.

---

## Open Questions

1. **Whether the git remote URL on the VPS already embeds a PAT**
   - What we know: The repo was cloned to `/opt/context-server` during Phase 2 setup. The clone command used `https://github.com/maxcardoso-git/context-server`. Whether a PAT was embedded in the URL at clone time is unknown.
   - What's unclear: If the VPS remote URL is `https://github.com/...` (no PAT), `git pull` will fail silently or hang. If it is `https://token@github.com/...`, it works immediately.
   - Recommendation: Phase 3 task 03-01 must verify with `git -C /opt/context-server remote -v` and configure the PAT if missing.

2. **Whether cancellation mid-build causes docker daemon issues**
   - What we know: SSH cancellation terminates the connection; remote `docker build` processes continue. Multiple `docker build` processes for the same image tag should be safe (each builds to a new layer set, then the tag moves to the latest).
   - What's unclear: Whether `docker compose build` for 12 services, interrupted mid-way and then re-started immediately, can conflict on intermediate image layer writes.
   - Recommendation: Monitor first few deploy + cancellation scenarios. If issues appear, consider adding a brief `sleep 5` at the start of the script to allow previous SSH sessions to close, or implement a `flock` lock file.

3. **PAT scope requirement**
   - What we know: The PAT needs to read the private repository `maxcardoso-git/context-server`. GitHub now offers fine-grained PATs (repository-scoped) and classic PATs (`repo` scope).
   - What's unclear: Whether the repo owner uses a personal account (fine-grained PAT available) or an organization (fine-grained PAT may require org admin approval).
   - Recommendation: Use a fine-grained PAT with `Contents: Read` permission scoped to `maxcardoso-git/context-server`. If fine-grained is not available, use a classic PAT with `repo` scope.

---

## Sources

### Primary (HIGH confidence)

- GitHub Actions workflow syntax — https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions
  - `on.push.branches` trigger syntax verified
  - `concurrency.group` and `cancel-in-progress: true` syntax verified
  - `jobs.<id>.timeout-minutes` default (360 min) and behavior verified

- GitHub Actions concurrency control — https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs
  - `cancel-in-progress: true` cancels running job when new one starts with same group key
  - Expression syntax `${{ github.workflow }}-${{ github.ref }}` verified
  - At most one job running + one pending behavior confirmed

- `appleboy/ssh-action` GitHub repository — https://github.com/appleboy/ssh-action
  - v1.2.5 is latest release (released January 28, 2025)
  - `script_stop` removed; `set -e` is documented replacement
  - `command_timeout` default is `10m`, accepts duration strings like `30m`
  - `envs` parameter for passing environment variables into SSH session verified
  - `capture_stdout`, `debug`, `request_pty` parameters verified

- Docker Compose `up` reference — https://docs.docker.com/reference/cli/docker/compose/up/
  - `--remove-orphans` flag behavior verified: removes containers for services not in compose file
  - `--detach` / `-d` behavior verified: runs containers in background
  - `--build` flag verified: builds images before starting (NOT used in our workflow; we use separate build step)

- Docker Compose `build` reference — https://docs.docker.com/reference/cli/docker/compose/build/
  - V2 build flags verified; `--parallel` is NOT listed (parallelism is default via BuildKit)
  - Available flags: `--no-cache`, `--pull`, `--quiet`, `--progress`, etc.

- Codebase read: `.github/workflows/test-ssh.yml`
  - Existing workflow uses `appleboy/ssh-action@v1` with `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` secrets
  - `command_timeout: 60s` confirms the parameter is already in use
  - No `fingerprint` parameter (confirmed SEC-01 deferred)

- Codebase read: `docker-compose.yml`
  - 12 services confirmed (counting: resource-registry, governance-insight, journey-designer-web, buddy-agent-web, orchestrator-web, journey-designer, orchestrator, capability-registry, ops-mock, db, backend, bff)
  - All services have `build: context:` blocks (all built locally, none pulled from registry)
  - Multiple Next.js services: governance-insight, journey-designer-web, buddy-agent-web, orchestrator-web

### Secondary (MEDIUM confidence)

- Prior phase research (Phase 1 RESEARCH.md)
  - Confirmed: `appleboy/ssh-action@v1` usage pattern, secret names (`VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`), fingerprint deferred decision
  - Confirmed: deploy user has no sudo; docker group membership established

- Prior phase research (Phase 2 RESEARCH.md)
  - Confirmed: repo cloned to `/opt/context-server`; deploy user owns the directory
  - Confirmed: `docker compose` (space syntax, V2) required
  - Confirmed: `docker compose down -v` must never appear in any script (destroys DB volume)
  - Confirmed: working directory must be `/opt/context-server` for `.env` file to be read

- GitHub community discussions on concurrency cancellation
  - Confirmed: `cancel-in-progress: true` at workflow level cancels the running workflow, not just a job within it
  - Confirmed: pending (queued) runs are cancelled when a new run is triggered — at most one pending + one running per group

### Tertiary (LOW confidence)

- WebSearch results on SSH action mid-deploy cancellation behavior
  - Community pattern: remote processes continue after SSH disconnect (not officially documented behavior, but consistent across multiple sources)
  - Recommendation to accept this behavior for v1 deploys (aligns with the project's v1 simplicity principle)

- WebSearch results on PAT embedded in git remote URL security
  - Multiple sources confirm PAT in URL is stored in `.git/config` plaintext
  - Single-user VPS with proper file ownership makes this acceptable for v1 deployments
  - Fine-grained PAT with minimal scope recommended to limit blast radius

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all tools (GitHub Actions syntax, appleboy/ssh-action, docker compose flags) verified from official documentation; versions confirmed from release pages
- Architecture: HIGH — workflow structure derived directly from existing `test-ssh.yml` skeleton plus official GitHub Actions docs; deploy sequence is industry-standard; Docker Compose idempotence behavior verified from official docs
- Pitfalls: HIGH — `set -e` replacement documented in appleboy README; `--remove-orphans` behavior documented in Docker Compose official reference; git authentication failure is well-documented and easily tested; timeout issue is derivable from service count × build time

**Research date:** 2026-02-20
**Valid until:** 2026-05-20 (90 days — GitHub Actions syntax is stable; appleboy/ssh-action v1.x is active; Docker Compose V2 spec is stable)
