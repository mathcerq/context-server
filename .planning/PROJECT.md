# Buddy Platform

## What This Is

Plataforma de assistentes AI operacionais (EOIW) com arquitetura tool-driven: o LLM descobre, consulta e age via function-calling contra microserviços (journey-designer, capability-registry, etc.). O backend orquestra sessões, memória e execução de capabilities. O frontend Governance Console gerencia apps, jornadas e configurações.

## Core Value

O LLM opera com consciência do contexto e capacidade de agir via tool-calling, sem texto hardcoded — e o sistema é seguro: endpoints autenticados, serviços isolados, inputs validados.

## Current Milestone: v1.1 Security Hardening

**Goal:** Resolver vulnerabilidades identificadas na análise de segurança — autenticação, isolamento de rede, prevenção SSRF, hardening HTTP e proteção de dados.

**Target features:**
- Autenticação global em todos os endpoints do backend
- Isolamento de rede Docker (serviços internos não expostos)
- Prevenção de SSRF em endpoints que fazem fetch de URLs externas
- Middleware de segurança HTTP (helmet, CORS, rate limiting)
- Hardening de tools (fuzzy matching, input validation, prompt injection)
- Proteção de dados (PII, tokens, error messages)

## Requirements

### Validated

- ✓ Pipeline V2 de mensagens com 11 etapas — v1.0
- ✓ Tool-driven pipeline com 6 tools (get_app_context, list_journeys, get_journey, execute_capability, advance_stage, get_session_context) — v1.0
- ✓ Agentic loop com iteration cap e loop detection — v1.0
- ✓ Feature flag USE_TOOL_LOOP para migração segura — v1.0
- ✓ System prompt dinâmico por MCP App — v1.0
- ✓ AJV input validation nos tools — v1.0
- ✓ Sanitização de prompt injection (denylist) — v1.0
- ✓ Audit trail de tool calls em session memory — v1.0
- ✓ Regression test fixtures com node:test — v1.0

### Active

See `.planning/REQUIREMENTS.md` for v1.1 Security Hardening requirements.

### Out of Scope

- Multi-tenancy / isolamento por organização — não é o foco desta iteração
- Reescrever microserviços — tools fazem bridge para APIs existentes
- WAF / firewall aplicacional — usar solução de infraestrutura separada
- Penetration testing automatizado — escopo é hardening de código, não pentest

## Context

**Arquitetura Atual (Prompt-Driven):**
O handler V2 (server.js linhas ~3084-3619) funciona assim:
1. Carrega MCP App e suas jornadas do banco
2. Monta um prompt de classificação injetando jornadas como texto
3. LLM recebe texto estático e retorna JSON {intent, confidence}
4. Backend resolve jornada via HTTP POST ao journey-designer
5. Backend executa capabilities silenciosamente — LLM não participa
6. LLM recebe resultado e gera resposta final

**Problemas:**
- LLM é "cego" — recebe texto estático, não pode consultar
- Capabilities são invisíveis ao LLM — executadas pelo backend sem participação
- Greeting/fallback hardcoded ("Olá! Sou o assistente MCP...")
- Sistema "sabe" sobre CPF, produtos — deveria ser genérico
- Intent classification por prompt injection não escala com muitas jornadas

**Arquitetura Alvo (Tool-Driven):**
1. LLM recebe system prompt com tools disponíveis (não dados estáticos)
2. LLM chama `get_app_context()` para entender onde está
3. LLM chama `list_journeys()` para descobrir o que pode fazer
4. Baseado na mensagem do usuário, LLM escolhe a jornada certa
5. LLM chama `get_journey()` para ver stages e capabilities
6. LLM chama `execute_capability()` para agir
7. LLM chama `advance_stage()` para navegar o fluxo
8. LLM conduz toda a interação — backend só executa tools

**Infraestrutura:**
- VPS: 72.61.52.70 (SSH key: ~/.ssh/id_ed25519)
- Backend: Docker `buddy-backend` port 4600→4000
- Journey Designer: Docker `buddy-journey-designer` port 4400
- Capability Registry: Docker `buddy-capability-registry` port 4200
- UI Component Registry: Docker `buddy-ui-component-registry` port 4800
- DB: Docker `buddy-db` (PostgreSQL 16 + pgvector)
- Frontend EngMultiAgentMCP: PM2 at /opt/context-server/EngMultiAgentMCP
- Frontend EOIW: PM2 at /opt/EOIW

## Constraints

- **Backend**: Modificações no `server.js` dentro do container Docker `buddy-backend` — deploy via rebuild ou exec
- **LLM Provider**: OpenAI API via `callLLM()` existente — precisa suportar function-calling/tool-use
- **Compatibilidade**: Tools devem funcionar com as APIs existentes dos microserviços (journey-designer, capability-registry)
- **Dados**: Schema PostgreSQL existente — adicionar tabelas/colunas se necessário, não quebrar existente

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Tool-driven em vez de prompt-driven | Escalabilidade, genericidade, LLM com autonomia real | ✓ Good — v1.0 |
| Tools no backend V2 handler | Centralizar tool execution no handler que já tem contexto | ✓ Good — v1.0 |
| Bridge para microserviços existentes | Tools chamam APIs existentes — não reescrever serviços | ✓ Good — v1.0 |
| Remover todo hardcoded do handler | Greeting, fallback, entity knowledge — tudo via tools | ✓ Good — v1.0 |
| System prompt dinâmico por app | Cada MCP App define quais tools estão disponíveis | ✓ Good — v1.0 |

---
*Last updated: 2026-03-01 after milestone v1.1 start*
