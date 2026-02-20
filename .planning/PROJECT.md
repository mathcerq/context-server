# Buddy Platform — Deploy & CI/CD

## What This Is

Pipeline completo de CI/CD para deployar a plataforma Buddy (11 microserviços + banco PostgreSQL) no servidor 72.61.52.70 usando Docker Compose, com GitHub Actions disparando deploy automático a cada push na main. Nginx como reverse proxy, acesso via IP.

## Core Value

Push na main deploya automaticamente todos os serviços no servidor, sem intervenção manual.

## Requirements

### Validated

- ✓ 11 serviços com Dockerfiles individuais — existing
- ✓ docker-compose.yml orquestrando todos os containers — existing
- ✓ Makefile com comandos de conveniência (up, down, logs) — existing
- ✓ PostgreSQL 16 com pgvector como banco de dados — existing
- ✓ Rede interna Docker para comunicação entre serviços — existing
- ✓ Health checks configurados nos containers — existing
- ✓ Repositório GitHub (maxcardoso-git/context-server) — existing

### Active

- [ ] GitHub Actions workflow para build e deploy automático na main
- [ ] Conexão SSH segura do GitHub Actions para o servidor (SSH keys/secrets)
- [ ] Build dos 11 containers no servidor via docker-compose
- [ ] Nginx configurado como reverse proxy para todos os serviços
- [ ] Variáveis de ambiente configuradas em produção (.env no servidor)
- [ ] Script de deploy idempotente (pull, build, restart sem downtime desnecessário)
- [ ] Inicialização do banco de dados (schema migration no primeiro deploy)
- [ ] Mapeamento de portas via Nginx (frontends nas rotas públicas, APIs internas)
- [ ] Monitoramento básico de saúde dos containers pós-deploy
- [ ] Rollback strategy em caso de falha no deploy

### Out of Scope

- Domínio e SSL/HTTPS — acesso por IP por enquanto, domínio será configurado depois
- Kubernetes/Swarm — Docker Compose é suficiente para este estágio
- Registry de imagens (Docker Hub/ECR) — build diretamente no servidor para simplificar
- Multi-ambiente (staging/production) — apenas produção no servidor por agora
- Monitoramento avançado (Prometheus, Grafana) — pode ser adicionado depois
- Auto-scaling — servidor único, escala vertical por enquanto

## Context

- **Servidor:** VPS em 72.61.52.70, acesso SSH como root
- **Infraestrutura existente no servidor:** Docker e Nginx já instalados
- **Codebase:** 11 microserviços (4 Next.js frontends + 6 Express.js backends + 1 mock API)
- **Serviços frontend:** GovernanceInsight (:3100), JourneyDesignerWeb (:3000), OrchestratorWeb (:3200), BuddyAgentWeb (:3300)
- **Serviços backend:** Backend (:4000), BFF (:5000), Orchestrator (:4300), CapabilityRegistry (:4200), JourneyDesigner (:4400), ResourceRegistry (:4500), OpsMock (:4100)
- **Banco:** PostgreSQL 16 com pgvector, schema em `db/init.sql`
- **GitHub:** github.com/maxcardoso-git/context-server, branch main

## Constraints

- **Servidor:** IP fixo 72.61.52.70, acesso root via SSH — sem domínio por enquanto
- **Runtime:** Docker Compose — todos os serviços como containers
- **CI/CD:** GitHub Actions — trigger no push da main
- **Proxy:** Nginx já instalado no servidor — usar como reverse proxy
- **Build:** No servidor (sem registry de imagens) — simplifica pipeline

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Build no servidor vs registry | Simplicidade, menos infraestrutura, sem custo de registry | — Pending |
| Nginx no host vs container | Nginx já instalado no host, reusar ao invés de containerizar | — Pending |
| Deploy via SSH do GitHub Actions | Direto, sem intermediários, servidor já tem SSH | — Pending |
| Single docker-compose vs split | Um compose para todos os serviços, mais simples de gerenciar | — Pending |

---
*Last updated: 2026-02-20 after initialization*
