# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-20)

**Core value:** Push na main deploya automaticamente todos os serviços no servidor, sem intervenção manual.
**Current focus:** Phase 1 — SSH Foundation

## Current Position

Phase: 1 of 4 (SSH Foundation)
Plan: 1 of 2 in current phase
Status: In progress
Last activity: 2026-02-20 — Completed 01-01-PLAN.md (SSH test workflow + setup script)

Progress: [█░░░░░░░░░] 13% (1/8 plans complete)

> Phase 1 has 2 plans total. Phases 2–4 estimated ~2 plans each (6 remaining after phase 1). Total ~8.

## Performance Metrics

**Velocity:**
- Total plans completed: 1
- Average duration: ~1 min
- Total execution time: ~1 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-ssh-foundation | 1/2 complete | ~1 min | ~1 min |
| 02-ci-cd | 0/2 | — | — |
| 03-env-secrets | 0/2 | — | — |
| 04-frontends | 0/2 | — | — |

**Recent Trend:**
- Last 5 plans: [01-01: ~1 min]
- Trend: Tracking

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap]: Build on server (no registry) — simpler pipeline, no GHCR auth overhead
- [Roadmap]: Nginx deferred to v2 — services accessible via direct port, Nginx routing not required for pipeline to function
- [Roadmap]: Deploy user (not root) — create dedicated `deploy` user in `docker` group per security best practice
- [01-01]: appleboy/ssh-action@v1 for GitHub Actions SSH test — major version pin, widely adopted
- [01-01]: ED25519 key with -a 100 KDF rounds and empty passphrase for unattended GitHub Actions use
- [01-01]: workflow_dispatch only on test-ssh.yml — SSH test is manual, not triggered on push
- [01-01]: No gh CLI secret-set — GitHub Secrets configured via UI per user requirement
- [01-01]: setup-deploy-ssh.sh captures fingerprint at runtime via ssh-keyscan; gracefully handles unreachable VPS

### Pending Todos

- User must run `bash scripts/setup-deploy-ssh.sh` to generate the ED25519 key pair
- User must create `deploy` user on VPS following Section 2 output of the script
- User must configure 4 GitHub Secrets (VPS_HOST, VPS_USER, VPS_SSH_KEY, VPS_FINGERPRINT) via GitHub UI
- User must trigger "Test SSH Connection" workflow manually to verify — this is the acceptance gate for Phase 1
- Plan 01-02 (human-step checkpoint) must be executed next to track manual steps

### Blockers/Concerns

- [Phase 1]: SSH test workflow cannot pass until user completes manual VPS + GitHub Secrets setup — plan 01-02 covers this checkpoint
- [Phase 2]: VPS RAM capacity unknown — must run `free -h` before finalizing `--parallel N` for `docker compose build`; conservative starting point is `--parallel 2`
- [Phase 4]: `NEXT_PUBLIC_*` variable inventory incomplete — each of the 4 Next.js frontends needs its API dependencies traced before Phase 4 begins

## Session Continuity

Last session: 2026-02-20T22:12:55Z
Stopped at: Completed 01-01-PLAN.md — SSH test workflow and setup helper script committed (1f3fba0)
Resume file: None
