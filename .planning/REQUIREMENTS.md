# Requirements: Buddy Platform — Deploy & CI/CD

**Defined:** 2026-02-20
**Core Value:** Push na main deploya automaticamente todos os serviços no servidor, sem intervenção manual.

## v1 Requirements

### SSH & Secrets

- [x] **SSH-01**: Deploy SSH key pair (ED25519) criado e armazenado no GitHub Secrets
- [x] **SSH-02**: Usuário deploy dedicado no servidor com acesso ao grupo docker
- [x] **SSH-03**: GitHub Actions consegue autenticar via SSH no servidor 72.61.52.70

### Pipeline

- [x] **PIPE-01**: GitHub Actions workflow dispara automaticamente ao push na main
- [x] **PIPE-02**: Workflow executa git pull no servidor via SSH
- [x] **PIPE-03**: Workflow executa docker compose build no servidor
- [x] **PIPE-04**: Workflow executa docker compose up -d no servidor
- [x] **PIPE-05**: Deploy idempotente — re-executar não quebra nada

### Server Config

- [x] **SERV-01**: Arquivo .env de produção no servidor com credenciais reais
- [x] **SERV-02**: Variáveis de ambiente corretas para comunicação entre serviços
- [x] **SERV-03**: PostgreSQL inicializado com schema (db/init.sql) no primeiro deploy

### Hardening

- [ ] **HARD-01**: Dockerfiles dos frontends Next.js usam `next build` + `next start` (não `npm run dev`)
- [ ] **HARD-02**: Variáveis `NEXT_PUBLIC_*` configuradas com URLs de produção (IP do servidor)
- [x] **HARD-03**: Containers reiniciam automaticamente em caso de falha (restart: unless-stopped)

## v2 Requirements

### Nginx Reverse Proxy

- **NGINX-01**: Nginx configurado como reverse proxy na porta 80 para todos os serviços
- **NGINX-02**: Roteamento path-based ou subdomain-based para cada serviço

### Pipeline Enhancements

- **PIPE-06**: Concurrency control — cancela deploys anteriores se novo push chegar
- **PIPE-07**: Manual trigger via workflow_dispatch
- **PIPE-08**: Health check automático pós-deploy
- **PIPE-09**: Smoke tests integrados no pipeline

### Security

- **SEC-01**: Known hosts validation (sem StrictHostKeyChecking=no)
- **SEC-02**: Credenciais de banco parametrizadas (não hardcoded)

### Operations

- **OPS-01**: Docker prune agendado para limpar imagens antigas
- **OPS-02**: Rollback strategy documentada
- **OPS-03**: Monitoramento básico de saúde dos containers

## Out of Scope

| Feature | Reason |
|---------|--------|
| Kubernetes/Docker Swarm | Docker Compose suficiente para servidor único |
| Docker Registry (GHCR/ECR) | Build no servidor é mais simples, sem custo extra |
| Multi-ambiente (staging/prod) | Apenas produção por enquanto |
| Domínio e SSL/HTTPS | Acesso por IP, domínio será configurado depois |
| Auto-scaling | Servidor único, escala vertical |
| Monitoramento avançado (Prometheus/Grafana) | Complexidade desnecessária para MVP |
| Zero-downtime deploy (blue-green) | Brief downtime aceitável neste estágio |
| Database migration runner | init.sql suficiente para v1, migrações depois |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| SSH-01 | Phase 1 | Complete |
| SSH-02 | Phase 1 | Complete |
| SSH-03 | Phase 1 | Complete |
| PIPE-01 | Phase 3 | Complete |
| PIPE-02 | Phase 3 | Complete |
| PIPE-03 | Phase 3 | Complete |
| PIPE-04 | Phase 3 | Complete |
| PIPE-05 | Phase 3 | Complete |
| SERV-01 | Phase 2 | Complete |
| SERV-02 | Phase 2 | Complete |
| SERV-03 | Phase 2 | Complete |
| HARD-01 | Phase 4 | Pending |
| HARD-02 | Phase 4 | Pending |
| HARD-03 | Phase 2 | Complete |

**Coverage:**
- v1 requirements: 14 total
- Mapped to phases: 14
- Unmapped: 0

---
*Requirements defined: 2026-02-20*
*Last updated: 2026-02-20 after Phase 3 completion*
