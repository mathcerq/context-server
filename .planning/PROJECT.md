# Buddy Platform — Core Tools Architecture

## What This Is

Transformar o pipeline V2 do EOIW (Employee Operational Interactive Workspace) de uma arquitetura prompt-driven (onde jornadas, capabilities e contexto são injetados como texto estático no prompt do LLM) para uma arquitetura tool-driven (onde o LLM descobre, consulta e age dinamicamente via function-calling/tool-use). O sistema se torna genérico — não sabe sobre entidades de negócio — e inteligente — descobre o que pode fazer e conduz interações usando tools.

## Core Value

O LLM opera com consciência do contexto e capacidade de agir: consulta MCP Apps, descobre jornadas disponíveis, entra em jornadas, descobre capabilities com suas instruções, e executa ações — tudo via tool-calling, sem texto hardcoded no prompt.

## Requirements

### Validated

- ✓ Pipeline V2 de mensagens com 11 etapas — existing
- ✓ Intent classification via LLM com JSON response — existing (prompt-driven, será substituído)
- ✓ Journey resolution via Journey Designer API — existing
- ✓ Capability execution via Capability Registry API — existing
- ✓ Memory system com 4 tabelas (conversational, journey_state, operational_events, customer) — existing
- ✓ Stage transitions (auto-advance + LLM-assisted) — existing
- ✓ UI Component resolution via UIComponentRegistry — existing
- ✓ Session management (create, load, state persistence) — existing
- ✓ Customer identification via CPF binding — existing
- ✓ Cross-session memory via CPF — existing
- ✓ MCP Apps V2 com configuração de domínio, threshold, fallback — existing
- ✓ Microservices: backend, journey-designer, capability-registry, ui-component-registry, orchestrator — existing
- ✓ EOIW workspace com chat, side panels (insights, timeline, notes) — existing

### Active

- [ ] Tool `get_app_context` — LLM consulta o MCP App atual (domínio, configurações, contexto do app)
- [ ] Tool `list_journeys` — LLM lista jornadas disponíveis no app com descrição e stages
- [ ] Tool `get_journey` — LLM consulta detalhes de uma jornada (stages, capabilities, instruções)
- [ ] Tool `list_capabilities` — LLM lista capabilities de um stage com instruções e parâmetros
- [ ] Tool `execute_capability` — LLM executa uma capability com input e recebe resultado
- [ ] Tool `advance_stage` — LLM navega entre stages de uma jornada
- [ ] Tool `get_session_context` — LLM consulta contexto da sessão (memória, estado da jornada, histórico)
- [ ] Refatorar handler V2 para usar tool-calling em vez de prompt injection
- [ ] Remover hardcoded: greeting message, intent classification prompt, fallback behavior
- [ ] Remover conhecimento de entidades de negócio do sistema base (CPF, produtos, etc.)
- [ ] System prompt dinâmico que instrui o LLM sobre as tools disponíveis
- [ ] Backend tool registry que registra e resolve tools disponíveis por app/contexto

### Out of Scope

- Reescrever microserviços existentes (journey-designer, capability-registry) — já funcionam, tools fazem bridge
- Mudar frontend EOIW — mantém chat/panels, só muda o que backend retorna
- Implementar novo LLM provider — mantém OpenAI/callLLM existente, adiciona tool-calling
- Multi-tenancy / isolamento por organização — não é o foco desta iteração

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
| Tool-driven em vez de prompt-driven | Escalabilidade, genericidade, LLM com autonomia real | — Pending |
| Tools no backend V2 handler | Centralizar tool execution no handler que já tem contexto | — Pending |
| Bridge para microserviços existentes | Tools chamam APIs existentes — não reescrever serviços | — Pending |
| Remover todo hardcoded do handler | Greeting, fallback, entity knowledge — tudo via tools | — Pending |
| System prompt dinâmico por app | Cada MCP App define quais tools estão disponíveis | — Pending |

---
*Last updated: 2026-02-27 after initialization*
