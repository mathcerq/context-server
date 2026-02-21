---
phase: 03-ci-cd-pipeline
plan: 01
subsystem: infra
tags: [github-actions, ssh, docker-compose, appleboy-ssh-action, deploy, ci-cd]

# Dependency graph
requires:
  - phase: 01-ssh-foundation
    provides: appleboy/ssh-action@v1 with VPS_HOST/VPS_USER/VPS_SSH_KEY secrets and ED25519 key auth
  - phase: 02-vps-environment
    provides: /opt/context-server with 12-service docker-compose.yml, .env, and deploy user in docker group
provides:
  - GitHub Actions workflow that triggers automated VPS deploy on every push to main
  - VPS-side deploy script implementing full git pull -> build -> up -> prune sequence
  - Concurrency control preventing parallel deploys (newer push cancels in-progress deploy)
affects:
  - 03-02-smoke-test
  - 04-production-hardening

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "SSH-based CI/CD: GitHub Actions invokes appleboy/ssh-action to run a script on the VPS rather than building on the runner"
    - "Two-command build+up pattern: separate docker compose build and docker compose up -d --remove-orphans for clear step logging"
    - "Deploy script indirection: workflow calls bash /opt/context-server/scripts/deploy.sh rather than inlining the script"

key-files:
  created:
    - scripts/deploy.sh
    - .github/workflows/deploy.yml
  modified: []

key-decisions:
  - "deploy.sh calls docker compose build (not docker compose up -d --build) for clear step separation in logs"
  - "command_timeout: 30m on SSH action to handle 12-service builds including multiple Next.js apps"
  - "timeout-minutes: 45 on the job as GitHub-level safety net above command_timeout"
  - "Workflow calls bash /opt/context-server/scripts/deploy.sh for independent testability of deploy script on VPS"
  - "set -e in both the SSH script block and deploy.sh for fail-fast at every level"

patterns-established:
  - "Deploy script: cd /opt/context-server before any docker compose command (required for .env file resolution)"
  - "Disk cleanup: docker image prune -f after up -d (not docker system prune — preserves build cache)"
  - "Concurrency: cancel-in-progress: true with group scoped to workflow+ref"

# Metrics
duration: 1min
completed: 2026-02-20
---

# Phase 3 Plan 01: CI/CD Pipeline - Deploy Workflow Summary

**GitHub Actions workflow (deploy.yml) + VPS deploy script (deploy.sh) implementing fully automated git pull -> docker compose build -> up -d --remove-orphans -> image prune pipeline triggered on every push to main**

## Performance

- **Duration:** 1 min
- **Started:** 2026-02-21T00:41:56Z
- **Completed:** 2026-02-21T00:42:58Z
- **Tasks:** 2 completed
- **Files modified:** 2

## Accomplishments

- Created `scripts/deploy.sh` with complete 6-step deploy sequence: cd, git pull, docker compose build, docker compose up -d --remove-orphans, docker image prune -f — all with echo logging and set -e fail-fast
- Created `.github/workflows/deploy.yml` with push-to-main trigger, concurrency cancel-in-progress, 45-min job timeout, and 30-min SSH command timeout using appleboy/ssh-action@v1
- Workflow calls the deploy script via SSH rather than inlining the sequence, enabling independent VPS-side testing

## Task Commits

Each task was committed atomically:

1. **Task 1: Create scripts/deploy.sh with full deploy sequence and disk cleanup** - `fba86ed` (feat)
2. **Task 2: Create .github/workflows/deploy.yml with SSH deploy and concurrency control** - `61ab032` (feat)

**Plan metadata:** (docs commit below)

## Files Created/Modified

- `scripts/deploy.sh` - VPS-side deploy script: set -e, cd /opt/context-server, git pull, docker compose build, docker compose up -d --remove-orphans, docker image prune -f
- `.github/workflows/deploy.yml` - GitHub Actions workflow: on push to main, concurrency cancel-in-progress, appleboy/ssh-action@v1 calling the deploy script via SSH

## Decisions Made

- Used `docker compose build` + `docker compose up -d --remove-orphans` as two separate commands (not `up -d --build`) for clearer step separation in deploy logs
- `command_timeout: 30m` (not default 10m) — 12 services including multiple Next.js apps can exceed 10 min on cold cache; 30m is safe ceiling
- `timeout-minutes: 45` on the GitHub job as redundant safety net above the SSH action timeout
- Workflow calls `bash /opt/context-server/scripts/deploy.sh` instead of inlining script — allows deploy script to be run and tested directly on the VPS
- `set -e` present at both levels: inside the SSH `script:` block and at top of deploy.sh — double fail-fast ensures any command failure surfaces immediately
- `docker image prune -f` only (not `docker system prune`) — preserves Docker build cache, which significantly speeds up subsequent deploys

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

Before the first automated deploy will succeed, the git remote URL on the VPS must embed a GitHub PAT (one-time setup, not part of this plan):

```bash
# Run as deploy user on VPS
cd /opt/context-server
git remote set-url origin https://<GITHUB_PAT>@github.com/maxcardoso-git/context-server.git
git pull  # verify credentials work
```

This is a pre-condition for Plan 03-02 (pipeline smoke test). The workflow files are committed and will trigger on next push to main.

## Next Phase Readiness

- Both files committed; workflow will trigger on next push to main
- Plan 03-02 (pipeline smoke test) can proceed: push to main to trigger the workflow and verify the full pipeline executes
- Pre-condition for 03-02: git remote URL on VPS must have PAT embedded (see User Setup Required above)
- No blockers to committing these files; blockers are operational (PAT configuration on VPS)

---
*Phase: 03-ci-cd-pipeline*
*Completed: 2026-02-20*
