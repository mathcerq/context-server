# BUDDY - Context Server for Call Center

Stack inicial com 12 serviços:
- `resource-registry`: Resource Registry (resources, versions, bindings, resolve, audit)
- `governance-insight`: Console executivo-operacional (Next.js) para governança e observabilidade
- `journey-designer-web`: Frontend Next.js + Tailwind para desenho e simulação de jornadas
- `orchestrator-web`: Frontend Next.js para operação e monitoramento de execution plans
- `buddy-agent-web`: Frontend Next.js do operador para atendimento em tempo real via MCP/BFF
- `journey-designer`: Definition Engine de jornadas (graph DSL, validate, publish, resolve, simulate)
- `orchestrator`: Execution Brain (resolve intent, cria plano, executa steps, persiste estado)
- `capability-registry`: Catálogo governado de capabilities + versões + execução + auditoria + AI jobs
- `ops-mock`: APIs operacionais mockadas (CRM, Ticketing, Billing, Sales, CDP/Analytics)
- `db`: PostgreSQL + pgvector (auditoria no BFF)
- `backend`: Context API (modelo canônico + regras de risco/lifecycle/NBA)
- `bff`: MCP facade com RBAC, data masking e audit trail

## Subir o projeto

```bash
docker compose up --build
```

## Comandos rapidos (Makefile)

```bash
make up
make ps
make health
make test-mcp
make test-registry
make test-resource-registry
make test-resource-ui
make test-orchestrator
make test-journey
make test-web
make test-governance
make test-orchestrator-web
make test-agent-web
make logs
make down
```

## Documentacao da plataforma

Arquitetura consolidada da Buddy Platform v2:
- `BuddyPlatform/README.md`
- `BuddyPlatform/blueprint.v2.json`
- `BuddyPlatform/architecture.mmd`
- `BuddyPlatform/platform-diagram.txt`

## Endpoints

### Health
- Governance Insight Console: `GET http://localhost:3100`
- Journey Designer Web: `GET http://localhost:3000`
- Orchestrator Web: `GET http://localhost:3200`
- Buddy Agent Web: `GET http://localhost:3300`
- Journey Designer: `GET http://localhost:4400/health`
- Orchestrator: `GET http://localhost:4300/health`
- Capability Registry: `GET http://localhost:4200/health`
- Resource Registry: `GET http://localhost:4500/health`
- Ops Mock: `GET http://localhost:4100/health`
- Backend: `GET http://localhost:4000/health`
- BFF: `GET http://localhost:5000/health`

### MCP via BFF
Use header `x-role: AGENT|SUPERVISOR|ADMIN`.

```bash
curl -X POST http://localhost:5000/mcp/getCustomerContext \
  -H "Content-Type: application/json" \
  -H "x-role: AGENT" \
  -d '{"cpf":"12345678901"}'
```

```bash
curl -X POST http://localhost:5000/mcp/getLifecycleStage \
  -H "Content-Type: application/json" \
  -H "x-role: SUPERVISOR" \
  -d '{"cpf":"12345678901"}'
```

```bash
curl -X POST http://localhost:5000/mcp/getRiskScore \
  -H "Content-Type: application/json" \
  -H "x-role: AGENT" \
  -d '{"cpf":"12345678901"}'
```

```bash
curl -X POST http://localhost:5000/mcp/recommendNextBestAction \
  -H "Content-Type: application/json" \
  -H "x-role: AGENT" \
  -d '{"cpf":"12345678901"}'
```

## Dados seed
CPFs disponíveis para teste:
- `12345678901`
- `98765432100`

## APIs mockadas (operacionais)
- `GET /crm/customers/:cpf`
- `GET /ticketing/customers/:cpf/tickets`
- `GET /billing/customers/:cpf/invoices`
- `GET /sales/customers/:cpf/offers`
- `GET /analytics/customers/:cpf/events`

## Capability Registry (MVP)
Use headers `x-role` (`admin|dev|agent`) e opcionalmente `x-actor-id`.

- `GET /capabilities`
- `POST /capabilities`
- `GET /capabilities/{capability_key}`
- `PATCH /capabilities/{capability_key}`
- `GET /capabilities/{capability_key}/versions`
- `POST /capabilities/{capability_key}/versions`
- `GET /capabilities/{capability_key}/versions/{version}`
- `PATCH /capabilities/{capability_key}/versions/{version}`
- `POST /capabilities/{capability_key}/versions/{version}:publish`
- `POST /execute`
- `GET /executions`
- `GET /executions/{execution_id}`
- `GET /audit`
- `POST /ai/jobs`
- `GET /ai/jobs/{job_id}`

## Orchestrator (MVP)
- `POST /orchestrate`
- `GET /plans`
- `GET /plans/{plan_id}`
- `GET /plans/{plan_id}/steps`
- `POST /plans/{plan_id}/retry`

## Journey Designer (Solution 4 - MVP)
Base path: `/api`

- `POST /journeys`
- `GET /journeys`
- `GET /journeys/{journeyId}`
- `POST /journeys/{journeyId}/versions`
- `GET /journeys/{journeyId}/versions`
- `GET /journeys/{journeyId}/versions/{versionId}`
- `PUT /journeys/{journeyId}/versions/{versionId}`
- `POST /journeys/{journeyId}/versions/{versionId}/validate`
- `POST /journeys/{journeyId}/versions/{versionId}/publish`
- `POST /journey/resolve`
- `POST /journey/simulate`
- `GET /capabilities/catalog`

## Journey Designer Web (Frontend - MVP)

- `GET /journeys`
- `GET /journeys/{journeyId}`
- `GET /journeys/{journeyId}/versions/{versionId}/designer`
- `GET /journeys/{journeyId}/versions/{versionId}/simulate`
- `GET /audit`

## Resource Registry (Solution 5 - MVP)
Base path: `/api`
Contrato OpenAPI: `ResourceRegistry/openapi.yaml`

- `POST /resources`
- `GET /resources`
- `GET /resources/{resourceKey}` (resource + activeVersions)
- `PUT /resources/{resourceKey}`
- `POST /resources/{resourceKey}/versions`
- `GET /resources/{resourceKey}/versions`
- `GET /resources/{resourceKey}/versions/{versionId}`
- `PUT /resources/{resourceKey}/versions/{versionId}`
- `POST /resources/{resourceKey}/versions/{versionId}/validate`
- `POST /resources/{resourceKey}/versions/{versionId}/publish`
- `POST /resources/{resourceKey}/disable`
- `POST /bindings`
- `GET /bindings`
- `DELETE /bindings/{bindingId}`
- `POST /resolve`
- `GET /audit`

## Governance & Insight Console (Frontend - MVP)

- `GET /login`
- `GET /dashboard`
- `GET /insights`
- `GET /execution/plans`
- `GET /execution/plans/{planId}`
- `GET /execution/traces`
- `GET /capabilities/catalog`
- `GET /capabilities/catalog/{capabilityKey}`
- `GET /capabilities/executions`
- `GET /capabilities/executions/{executionId}`
- `GET /journeys`
- `GET /journeys/{journeyId}`
- `GET /journeys/analytics`
- `GET /governance/audit`
- `GET /governance/policies`
- `GET /admin/tenants`
- `GET /admin/rbac`
- `GET /admin/users`
- `GET /admin/resources`
- `GET /admin/resources/{resourceKey}`
- `GET /admin/resources/{resourceKey}/versions/{versionId}`
- `GET /admin/bindings`
- `GET /admin/settings`

Auth MVP:
- login em `/login`
- usuario inicial: `admin@buddy.local` / `admin123`
- cadastro/gestao de usuarios em `/admin/users` com perfis por aplicacao

## Orchestrator Web (Frontend - MVP)

- `GET /plans`
- `GET /plans/{planId}`
- `GET /run`

## Buddy Agent Web (Frontend - MVP)

- `GET /call`

## Smoke test
Valida health, MCP tools, masking por role e RBAC:

```bash
make test-mcp
```

Valida fluxo do Capability Registry (create -> version -> publish -> execute -> logs/audit):

```bash
make test-registry
```

Valida fluxo do Resource Registry (resource -> version -> validate -> publish -> bindings -> resolve):

```bash
make test-resource-registry
```

Valida render das rotas do Resource Registry no Governance Console:

```bash
make test-resource-ui
```

Valida fluxo do Orchestrator (prepare capability -> orchestrate -> plans/steps -> retry):

```bash
make test-orchestrator
```

Valida fluxo do Journey Designer (create -> version -> validate -> publish -> resolve/simulate):

```bash
make test-journey
```

Valida render basico do frontend:

```bash
make test-web
```

Valida render basico do Governance Console:

```bash
make test-governance
```

Valida render basico do Orchestrator Web:

```bash
make test-orchestrator-web
```

Valida render basico do Buddy Agent Web:

```bash
make test-agent-web
```
