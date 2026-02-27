# Requirements: Buddy Platform — Core Tools Architecture

**Defined:** 2026-02-27
**Core Value:** O LLM opera com consciência do contexto e capacidade de agir via tool-calling, sem texto hardcoded no prompt.

## v1 Requirements

### Tool Infrastructure

- [ ] **INFRA-01**: Backend exposes `callLLMWithTools()` function that sends tools to OpenAI and handles the agentic loop (call → tool_calls → execute → re-call → stop)
- [ ] **INFRA-02**: Agentic loop has hard iteration cap (max 10) with loop detection (repeated tool+args hashing)
- [ ] **INFRA-03**: Tool registry module that defines all tool schemas in OpenAI format with `strict: true`
- [ ] **INFRA-04**: Tool executor module that dispatches tool calls to handler functions and returns structured results
- [ ] **INFRA-05**: All tool results follow a normalized response format with `success`, `data`, and `error` fields

### Core Tools

- [ ] **TOOL-01**: `get_app_context` tool — LLM queries MCP App config (domain, description, available tools, app context)
- [ ] **TOOL-02**: `list_journeys` tool — LLM lists available journeys for the current app with name, description, domain
- [ ] **TOOL-03**: `get_journey` tool — LLM gets journey details including stages, capabilities per stage, transition rules
- [ ] **TOOL-04**: `execute_capability` tool — LLM executes a capability with input parameters and receives structured result
- [ ] **TOOL-05**: `advance_stage` tool — LLM navigates to next stage in a journey, receives new stage context
- [ ] **TOOL-06**: `get_session_context` tool — LLM queries session state (current journey, stage, memory, customer info if identified)

### Handler Refactor

- [ ] **REFAC-01**: V2 message handler uses `callLLMWithTools` instead of prompt injection for intent classification
- [ ] **REFAC-02**: System prompt is dynamic per MCP App — describes available tools and agent behavior, no hardcoded data
- [ ] **REFAC-03**: Greeting/fallback behavior driven by LLM using tools (no hardcoded "Olá! Sou o assistente MCP...")
- [ ] **REFAC-04**: Feature flag to switch between old prompt-driven handler and new tool-driven handler
- [ ] **REFAC-05**: Remove all hardcoded entity knowledge (CPF format, product references, domain-specific text) from handler

### Quality & Safety

- [ ] **QUAL-01**: Tool call input validation before execution — invalid args return structured error to LLM
- [ ] **QUAL-02**: Tool results sanitize user-provided content to prevent prompt injection
- [ ] **QUAL-03**: Tool call audit trail persisted to session memory (which tools called, with what args, what results)
- [ ] **QUAL-04**: Regression test fixtures: (user message, expected tool call sequence) for critical journey paths

## v2 Requirements

### Enhanced Tools

- **TOOL-07**: `search_journeys` tool — semantic search across journeys by description/keywords
- **TOOL-08**: `get_customer_context` tool — LLM queries customer data after identification (products, financial, tickets)
- **TOOL-09**: `render_ui_component` tool — LLM explicitly requests UI component rendering

### Advanced Features

- **ADV-01**: Per-app tool scoping — MCP App config defines which tools are enabled
- **ADV-02**: Tool result caching with TTL for read-only tools (list_journeys, get_app_context)
- **ADV-03**: Shadow mode — run both handlers in parallel, compare results, log differences
- **ADV-04**: Token budget monitoring — measure and alert on context window usage per conversation

## Out of Scope

| Feature | Reason |
|---------|--------|
| Rewrite microservices (journey-designer, capability-registry) | Already working, tools bridge to existing APIs |
| Custom LLM provider support | Stick with OpenAI API for now, abstract later |
| Vector search for tool discovery | Unnecessary at <20 tools, revisit at >50 |
| Streaming partial tool results | Tool results must be complete before agent decides next action |
| Multi-agent orchestration | Single agent with tools is sufficient for v1 |
| Frontend EOIW changes | Backend-only change, frontend stays as-is |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| INFRA-01 | Phase 1 | Complete |
| INFRA-02 | Phase 1 | Complete |
| INFRA-03 | Phase 1 | Complete |
| INFRA-04 | Phase 1 | Complete |
| INFRA-05 | Phase 1 | Complete |
| TOOL-01 | Phase 2 | Complete |
| TOOL-02 | Phase 2 | Complete |
| TOOL-03 | Phase 2 | Complete |
| TOOL-04 | Phase 2 | Complete |
| TOOL-05 | Phase 2 | Complete |
| TOOL-06 | Phase 2 | Complete |
| REFAC-01 | Phase 3 | Complete |
| REFAC-02 | Phase 3 | Complete |
| REFAC-03 | Phase 3 | Complete |
| REFAC-04 | Phase 3 | Complete |
| REFAC-05 | Phase 3 | Complete |
| QUAL-01 | Phase 4 | Complete |
| QUAL-02 | Phase 4 | Complete |
| QUAL-03 | Phase 4 | Complete |
| QUAL-04 | Phase 4 | Complete |

**Coverage:**
- v1 requirements: 20 total
- Mapped to phases: 20
- Unmapped: 0 ✓

---
*Requirements defined: 2026-02-27*
*Last updated: 2026-02-27 — QUAL-01..04 marked Complete after Phase 4 verification*
