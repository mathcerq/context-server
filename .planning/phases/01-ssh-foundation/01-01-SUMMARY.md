---
phase: 01-ssh-foundation
plan: 01
subsystem: infra
tags: [ssh, github-actions, ed25519, appleboy, vps, deploy]

# Dependency graph
requires: []
provides:
  - GitHub Actions workflow for SSH connectivity verification (workflow_dispatch, appleboy/ssh-action@v1)
  - Local bash helper script to generate ED25519 key pair and print all server + GitHub Secrets setup instructions
affects:
  - 01-02 (VPS secrets and deploy user manual setup depends on this script's output)
  - 02-ci-cd (GitHub Actions SSH connectivity must be green before CD pipeline is wired)

# Tech tracking
tech-stack:
  added: [appleboy/ssh-action@v1]
  patterns:
    - "workflow_dispatch-only trigger for manual verification workflows (no push trigger)"
    - "Empty-passphrase ED25519 key with -a 100 (high KDF rounds) for GitHub Actions auth"
    - "Script prints actual key material at runtime so nothing sensitive is committed"

key-files:
  created:
    - .github/workflows/test-ssh.yml
    - scripts/setup-deploy-ssh.sh
  modified: []

key-decisions:
  - "appleboy/ssh-action@v1 chosen for SSH test step — widely used, supports fingerprint verification"
  - "ED25519 over RSA — smaller key, faster, modern best practice for new deployments"
  - "Empty passphrase (-N '') required for unattended GitHub Actions usage"
  - "-a 100 KDF rounds for key derivation hardening despite empty passphrase"
  - "No gh CLI secret-set calls — user must configure GitHub Secrets via UI per explicit requirement"
  - "workflow_dispatch only — this is a manual test, not triggered on push"

patterns-established:
  - "SSH verification workflow: workflow_dispatch trigger + appleboy/ssh-action@v1 + 4 VPS_* secrets"
  - "Setup scripts: runtime-generated key material, colored section output, no committed secrets"

# Metrics
duration: 1min
completed: 2026-02-20
---

# Phase 1 Plan 01: SSH Test Workflow and Setup Helper Script Summary

**ED25519 key generation script and GitHub Actions SSH test workflow using appleboy/ssh-action@v1 referencing VPS_HOST, VPS_USER, VPS_SSH_KEY, VPS_FINGERPRINT secrets**

## Performance

- **Duration:** ~1 min
- **Started:** 2026-02-20T22:11:39Z
- **Completed:** 2026-02-20T22:12:55Z
- **Tasks:** 1/1
- **Files modified:** 2 created

## Accomplishments

- GitHub Actions workflow `test-ssh.yml` ready to trigger manually and verify end-to-end SSH connectivity to VPS
- `setup-deploy-ssh.sh` generates an ED25519 key pair with empty passphrase, prints server-side `useradd`/`authorized_keys` commands with the real public key embedded, captures host fingerprint, and prints all 4 GitHub Secrets values in copy-paste form
- No key material committed to repository — everything generated at runtime by the script

## Task Commits

Each task was committed atomically:

1. **Task 1: Create SSH test workflow and setup helper script** - `1f3fba0` (feat)

**Plan metadata:** (docs commit below)

## Files Created/Modified

- `.github/workflows/test-ssh.yml` - Manual SSH connectivity test using appleboy/ssh-action@v1 with workflow_dispatch trigger and all 4 VPS_* secrets
- `scripts/setup-deploy-ssh.sh` - Interactive ED25519 key generation with colored 6-section output: key generation, server setup commands, local verification, fingerprint capture, GitHub Secrets instructions, cleanup reminder

## Decisions Made

- Used `appleboy/ssh-action@v1` (pinned to major version, no SHA pin) — acceptable for a test-only workflow; CD workflow can use SHA pin later
- Used `workflow_dispatch` only — SSH test is manual, not automatic on push
- Added `-a 100` KDF rounds to key generation for hardening despite empty passphrase
- Script captures fingerprint via `ssh-keyscan` at runtime and gracefully handles the case where VPS is not yet reachable from the developer's machine (prints fallback command instead of failing)
- No `gh secret set` — GitHub Secrets configured via UI as user specified

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

Before the `Test SSH Connection` workflow can succeed, the user must:

1. Run `bash scripts/setup-deploy-ssh.sh` locally to generate the key pair
2. Follow Section 2 output to create the `deploy` user on the VPS and install the public key
3. Follow Section 4 output to capture the host fingerprint
4. Follow Section 5 output to configure all 4 secrets in GitHub (Settings → Secrets and variables → Actions)
5. Trigger the workflow manually: Actions → Test SSH Connection → Run workflow

## Next Phase Readiness

- Both files are committed and ready — plan 01-01 complete
- Plan 01-02 (the manual human steps: run script, configure VPS, configure GitHub Secrets) can proceed as soon as the user runs the setup script
- Phase 2 (CI/CD pipeline) is blocked until the SSH test workflow passes green — this is the acceptance gate for Phase 1

---
*Phase: 01-ssh-foundation*
*Completed: 2026-02-20*
