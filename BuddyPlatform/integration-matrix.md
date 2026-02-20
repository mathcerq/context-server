# Integration Matrix

| From | To | Purpose | Contract |
|---|---|---|---|
| Governance Insight Console | Orchestrator / Registry / Journey | Observabilidade e governança operacional | `GET /plans`, `GET /capabilities`, `GET /executions`, `GET /api/journeys` |
| Governance Insight Console | Resource Registry | Governança de recursos, versões e bindings | `GET/POST /api/resources`, `GET/POST /api/bindings`, `POST /api/resolve` |
| Journey Designer Web | Journey Designer API | UI de design, validate, publish, resolve e simulate | `GET/POST/PUT /api/*` |
| Buddy UI | MCP/BFF | Atendimento e invocacao de tools | `POST /mcp/*` |
| MCP/BFF | Context Server | Contexto consolidado por cliente | `GET /context/:id` |
| MCP/BFF | Orchestrator | Execucao por intent | `POST /orchestrate` |
| MCP/BFF | Journey Designer | Resolucao/simulacao de jornada | `POST /api/journey/resolve`, `POST /api/journey/simulate` |
| Context Server | Ops Mock | Dados operacionais | `GET /crm/*`, `/ticketing/*`, `/billing/*`, `/sales/*`, `/analytics/*` |
| Orchestrator | Capability Registry | Resolver capability e executar steps | `GET /capabilities`, `POST /execute` |
| Orchestrator | Resource Registry | Resolver recursos concretos por capability/env | `POST /api/resolve` |
| Orchestrator | Journey Designer | Resolver blueprint de jornada antes do planBuilder | `POST /api/journey/resolve` |
| Journey Designer | Capability Registry | Validar e resolver capabilities por selector | `GET /capabilities`, `GET /capabilities/{key}/versions` |
| Journey Designer | Context Server | Carregar contexto para resolve (opcional) | `GET /context/:id` |
| Capability Registry | Resource Registry | Validar bindings e resolução para execução | `POST /api/resolve` |
| Capability Registry | PostgreSQL | Catalogo, versoes, execucoes, auditoria | tabelas `capability_*`, `audit_events`, `ai_assist_jobs` |
| Resource Registry | PostgreSQL | Recursos, versões, bindings e auditoria | schema `resource_registry.*` |
| Orchestrator | PostgreSQL | Estado do plano e eventos | `execution_plans`, `execution_plan_steps`, `execution_plan_events` |
| Journey Designer | PostgreSQL | Jornadas, versoes, grafo e auditoria | `journeys`, `journey_versions`, `journey_stages`, `journey_transitions`, `stage_capabilities`, `journey_audit_events` |
| MCP/BFF | PostgreSQL | Trilha de auditoria MCP | `audit_trail` |
