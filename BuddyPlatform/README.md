# Buddy Platform v2

Plataforma modular com 5 solucoes integradas:

- Solution 1: Context Server + MCP/BFF
- Solution 2: Capability Registry
- Solution 3: Orchestrator Engine
- Solution 4: Journey Designer (Definition Engine)
- Solution 5: Resource Registry

## Servicos e portas

- `governance-insight` -> `3100`
- `journey-designer-web` -> `3000`
- `bff` -> `5000`
- `backend` -> `4000`
- `ops-mock` -> `4100`
- `capability-registry` -> `4200`
- `orchestrator` -> `4300`
- `journey-designer` -> `4400`
- `resource-registry` -> `4500`
- `db` -> `5432`

## Artefatos desta pasta

- `blueprint.v2.json`: definicao funcional e arquitetural consolidada
- `architecture.mmd`: diagrama da plataforma (Mermaid)
- `integration-matrix.md`: contratos e dependencias entre servicos
- `runbook.md`: como subir e validar a plataforma

## Fluxos principais

1. Customer Service Flow
UI -> MCP/BFF -> Context Server -> Ops APIs -> Snapshot -> RBAC/Masking -> UI

2. Capability Governance Flow
Admin -> Registry (create/version/publish) -> execute test -> audit/logs

3. Intent Orchestration Flow
MCP/BFF -> Orchestrator -> load context -> resolve capability -> execute steps -> persist events -> return

4. Resource Resolution Flow
Registry/Orchestrator -> Resource Registry -> resolve active/pinned versions -> apply runtime config -> audit
