# Runbook

## 1. Subir stack

```bash
make up
make health
```

## 2. Testes de smoke

```bash
make test-mcp
make test-registry
make test-resource-registry
make test-resource-ui
make test-orchestrator
make test-journey
make test-web
make test-governance
```

## 3. Health endpoints

- `GET http://localhost:5000/health` (MCP/BFF)
- `GET http://localhost:4000/health` (Context Server)
- `GET http://localhost:4100/health` (Ops Mock)
- `GET http://localhost:4200/health` (Capability Registry)
- `GET http://localhost:4500/health` (Resource Registry)
- `GET http://localhost:4300/health` (Orchestrator)
- `GET http://localhost:4400/health` (Journey Designer)
- `GET http://localhost:3000` (Journey Designer Web)
- `GET http://localhost:3100` (Governance Insight Console)

## 4. Fluxo alvo (intent)

1. Publicar capability no registry
2. Chamar `POST /orchestrate`
3. Consultar `GET /plans/{plan_id}` e `GET /plans/{plan_id}/steps`
4. Se necessario, `POST /plans/{plan_id}/retry`
