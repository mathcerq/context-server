# Buddy Governance & Insight Console

Frontend executivo-operacional da Buddy Platform v2.1.

- Stack: Next.js 14 (App Router) + TypeScript + Tailwind
- Port: `3100`
- Data sources: `orchestrator`, `capability-registry`, `journey-designer`

## Rotas MVP

- `/login`
- `/dashboard`
- `/insights`
- `/execution/plans`
- `/execution/plans/[planId]`
- `/execution/traces`
- `/capabilities/catalog`
- `/capabilities/catalog/[capabilityKey]`
- `/capabilities/executions`
- `/capabilities/executions/[executionId]`
- `/journeys`
- `/journeys/[journeyId]`
- `/journeys/analytics`
- `/governance/audit`
- `/governance/policies`
- `/admin/tenants`
- `/admin/rbac`
- `/admin/users`
- `/admin/settings`

## Guards de role (MVP)

- `/admin/*` -> apenas `admin`
- `/governance/*` -> `admin`, `auditor`, `tech_lead`

## Auth MVP

- Sessao por cookie: `gi_session`
- Endpoints:
  - `POST /api/auth/login`
  - `POST /api/auth/logout`
  - `GET /api/auth/me`
  - `GET /api/auth/users` (admin)
  - `POST /api/auth/users` (admin)
  - `PATCH /api/auth/users/:userId` (admin)
- Usuario inicial:
  - email: `admin@buddy.local`
  - senha: `admin123`
- Perfis por aplicacao:
  - campo `appProfiles` por usuario, com escopos `READ`, `WRITE`, `ADMIN`

## Executar

```bash
make up
make health
make test-governance
```
