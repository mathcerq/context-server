# Requirements: Buddy Platform — Security Hardening

**Defined:** 2026-03-01
**Core Value:** Sistema seguro — endpoints autenticados, serviços isolados, inputs validados, dados protegidos.

## v1.1 Requirements

### Network Isolation

- [x] **NET-01**: Serviços internos (capability-registry, journey-designer, orchestrator, resource-registry, ui-component-registry, bff, ops-mock, whisper) não expõem portas para o host no docker-compose
- [x] **NET-02**: Apenas serviços front-facing (eng-multi-agent-mcp:3100, eoiw:3200, backend:4600) têm port mappings públicos

### Authentication

- [x] **AUTH-01**: Backend tem auth middleware global — todos endpoints CRUD requerem JWT válido (exceto /auth/login, /auth/refresh, /health)
- [x] **AUTH-02**: JWT_SECRET não tem fallback hardcoded — servidor falha ao iniciar se env var não estiver setada
- [x] **AUTH-03**: Seed users são desabilitados em produção ou exigem troca de senha no primeiro login
- [x] **AUTH-04**: authenticateApiKey rejeita requests sem x-api-key em endpoints públicos (não retorna null como "success")
- [x] **AUTH-05**: Next.js API routes (branding, domains, upload) verificam session cookie antes de proxiar para backend
- [x] **AUTH-06**: Next.js middleware verifica session em rotas /api/proxy/* (não pula todas as /api/*)

### Authorization

- [x] **AUTHZ-01**: Proxy Next.js usa role do JWT (não aceita x-role do cliente) — `headers.set('x-role', userRole)` sem fallback para header do request
- [x] **AUTHZ-02**: Tool handlers passam o role real do usuário nos headers inter-serviço (não hardcodam x-role: admin)
- [x] **AUTHZ-03**: Endpoints de session (MCP e EOIW) verificam que o usuário autenticado é dono da session

### SSRF Prevention

- [x] **SSRF-01**: /api/test-connection valida URL contra allowlist — bloqueia IPs privados (10.x, 172.16-31.x, 192.168.x, 127.x, 169.254.x) e hostnames internos Docker
- [x] **SSRF-02**: /api/api-catalog/discover aplica a mesma validação de URL
- [x] **SSRF-03**: CapabilityRegistry /execute valida execution_config_json.endpoint — bloqueia URLs para IPs privados e metadata endpoints

### HTTP Security

- [x] **HTTP-01**: Backend usa helmet middleware com configuração padrão (X-Content-Type-Options, X-Frame-Options, HSTS, etc.)
- [x] **HTTP-02**: CORS configurado com allowlist de origens (não wildcard *) nos endpoints V2 e API
- [x] **HTTP-03**: Rate limiting em endpoints críticos — /auth/login (max 5/min), endpoints LLM (max 20/min), CRUD (max 100/min)
- [x] **HTTP-04**: express.json() configurado com limit explícito (100KB padrão, 2MB para knowledge-base uploads)

### Tool Hardening

- [x] **TOOL-01**: Fuzzy matching no execute_capability tem score mínimo (>=3), filtro por domínio do app atual, exclui capabilities DRAFT
- [x] **TOOL-02**: Schemas AJV dos tools incluem pattern constraints — journey_id e session_id validam formato UUID, capability_key valida alphanumeric-dash
- [x] **TOOL-03**: Custom system_prompt (mcpApp.system_prompt) recebe guardrails de segurança appended (não retorna verbatim sem proteção)

### Data Protection

- [x] **DATA-01**: Refresh tokens hashados com SHA-256 antes de armazenar no banco (mesmo padrão dos API keys)
- [x] **DATA-02**: Error responses em produção usam mensagens genéricas — error.message não é retornado ao cliente
- [x] **DATA-03**: Cookies de sessão (gi_session, gi_refresh) incluem flag secure: true
- [x] **DATA-04**: Console.log de tool calls redacta campos sensíveis (CPF, input_json com dados de cliente)

## v2 Requirements

### Enhanced Security

- **SEC-01**: Segregação de rede Docker com networks separadas (frontend, backend, data)
- **SEC-02**: Validação de UUID em todos os parâmetros de rota antes de chegar ao SQL
- **SEC-03**: Audit logging para operações destrutivas (DELETE, cleanup, user management)
- **SEC-04**: Prompt injection sanitization expandida (ChatML, Unicode homoglyphs, base64)
- **SEC-05**: Rate limiting per-user (não apenas per-endpoint)
- **SEC-06**: CPF movido de URL path para request body nas rotas de customer

## Out of Scope

| Feature | Reason |
|---------|--------|
| WAF / Web Application Firewall | Infraestrutura separada, não código |
| mTLS entre microserviços | Complexidade excessiva para Docker compose local |
| OAuth / OIDC provider externo | JWT atual é suficiente, adicionar depois |
| Encryption at rest no PostgreSQL | Handled pela infraestrutura Docker volume |
| Penetration testing automatizado | Escopo é hardening de código |
| CSP (Content Security Policy) avançado | Frontend-specific, não neste milestone |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| NET-01 | Phase 5 | Complete |
| NET-02 | Phase 5 | Complete |
| AUTH-01 | Phase 6 | Complete |
| AUTH-02 | Phase 6 | Complete |
| AUTH-03 | Phase 6 | Complete |
| AUTH-04 | Phase 6 | Complete |
| AUTH-05 | Phase 6 | Complete |
| AUTH-06 | Phase 6 | Complete |
| AUTHZ-01 | Phase 6 | Complete |
| AUTHZ-02 | Phase 6 | Complete |
| AUTHZ-03 | Phase 6 | Complete |
| SSRF-01 | Phase 7 | Complete |
| SSRF-02 | Phase 7 | Complete |
| SSRF-03 | Phase 7 | Complete |
| HTTP-01 | Phase 7 | Complete |
| HTTP-02 | Phase 7 | Complete |
| HTTP-03 | Phase 7 | Complete |
| HTTP-04 | Phase 7 | Complete |
| TOOL-01 | Phase 8 | Complete |
| TOOL-02 | Phase 8 | Complete |
| TOOL-03 | Phase 8 | Complete |
| DATA-01 | Phase 8 | Complete |
| DATA-02 | Phase 8 | Complete |
| DATA-03 | Phase 8 | Complete |
| DATA-04 | Phase 8 | Complete |

**Coverage:**
- v1.1 requirements: 25 total
- Mapped to phases: 25
- Unmapped: 0

---
*Requirements defined: 2026-03-01*
*Last updated: 2026-03-02 — Phase 8 complete (TOOL-01..03, DATA-01..04) — All v1.1 requirements complete*
