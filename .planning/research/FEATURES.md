# Feature Research

**Domain:** LLM tool-calling agent systems for customer service / workflow navigation
**Researched:** 2026-02-27
**Confidence:** HIGH (multiple authoritative sources; Anthropic official docs, OpenAI API docs, verified cross-sources)

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features that make the agent system minimally functional. Missing any of these means the agent cannot operate reliably.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Structured tool definitions with typed schemas | LLMs cannot reliably call tools with ambiguous contracts; strict schemas prevent wrong arguments | LOW | OpenAI strict mode (`"strict": true`, `additionalProperties: false`, all fields required) is the production default as of 2025. JSON Mode is now considered legacy. |
| Tool descriptions that explain when and why to use the tool | Model selects the wrong tool or skips tools entirely without usage guidance | LOW | Description is part of context on every LLM call — keep concise but specific. Vague descriptions directly increase misfire rate. |
| Tool result returned to LLM for observation | The agent loop (thought → action → observation) requires the LLM to see what happened | LOW | Returning structured results (not just strings) lets LLM reason about success/failure. Mandatory for multi-step workflows. |
| Deterministic tool execution on the backend | Tool side effects (DB writes, API calls) must not depend on LLM non-determinism | LOW | The LLM decides; the backend executes. Validation and execution are deterministic even if tool selection is probabilistic. |
| Structured error responses from tools | LLM must distinguish transient failures, permanent errors, and validation errors to recover | LOW-MED | Return error objects with a type/code field, not plain strings. Enables LLM to retry, rephrase, or escalate appropriately. |
| Session/conversation state persistence | Customer service is stateful — user is mid-journey across turns | MED | State must persist between turns. Without this, agent re-discovers the current journey stage on every message. |
| System prompt that declares available tools and behavior | LLM needs orientation: what app is it in, what can it do, how should it behave | LOW | Dynamic system prompt per app — not hardcoded. Replaces static prompt injection. |
| Tool call input validation before execution | Prevent invalid arguments from reaching downstream services | LOW | Wrap all tool executions in schema validation. Return structured error to LLM if invalid. |
| Meaningful error messages for agent recovery | When tools fail, the LLM needs enough signal to decide: retry, use a different tool, or escalate | LOW | "Error: network timeout" is insufficient. "Error: capability_id X not found in stage Y" gives the LLM something to act on. |

**Mapping to this project's planned tools:**

| Tool | Table Stakes Category |
|------|-----------------------|
| `get_app_context` | Tool definition + description + system prompt |
| `list_journeys` | Tool definition + description |
| `get_journey` | Tool definition + description + structured result |
| `list_capabilities` | Tool definition + description + structured result |
| `execute_capability` | Deterministic execution + structured error response + validation |
| `advance_stage` | Deterministic execution + state persistence |
| `get_session_context` | Session state persistence |

---

### Differentiators (Competitive Advantage)

Features that significantly improve agent quality beyond basic functionality. These separate a reliable production agent from a demo.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Tool result normalization before re-injection | Prevents context drift when tool results vary in shape/verbosity — keeps LLM reasoning stable | LOW | Normalize tool responses to a consistent shape before feeding back into context. Large or noisy results degrade reasoning quality. |
| Tool-scoping per app context | Each MCP App only exposes the tools relevant to it — reduces token cost and wrong tool selection | MED | Anthropic testing showed 58 tools consumed ~55k tokens. Dynamic scoping per app keeps context lean. 85% token reduction reported with dynamic loading vs full catalog. |
| Parallel tool execution (where supported) | Reduces response latency when multiple independent tools can run simultaneously | MED | Reduces total time from sum-of-all-calls to longest-single-call. Valuable when `list_journeys` + `get_session_context` can be called together. Requires identifying independent tool calls in the agent loop. |
| Structured journey state in tool results | LLM knows current stage, available transitions, and what has already been executed — reduces redundant tool calls | MED | Include `current_stage`, `available_next_stages`, and `already_executed_capabilities` in `get_journey` response. |
| Capability instruction surfacing | `list_capabilities` returns not just names/schemas but execution instructions for the LLM | LOW | Instructions tell the LLM how to use the capability, what inputs to expect from the user, and what the output means. Reduces trial-and-error tool use. |
| Idempotent capability execution | Safe to retry `execute_capability` without duplicating side effects | MED | Critical for customer service where double-execution (e.g., submit same request twice) causes real harm. Use idempotency keys on capability calls. |
| Tool call audit trail in session memory | Every tool call, its arguments, and its result is logged to operational events | MED | Enables debugging, replay, and per-session observability. The `get_session_context` tool becomes more valuable when it can surface "what has already been done." |
| Graceful degradation: tool failure → fallback behavior | When a tool is unavailable, agent has a defined path (try alternative, surface partial info, escalate) | MED | Prevents agent getting stuck in an error loop. Circuit breaker pattern: after N retries, agent stops trying and informs user. |
| Context-aware tool selection guidance in system prompt | System prompt hints at which tools to call first (e.g., "always call get_app_context before list_journeys") | LOW | Reduces unnecessary tool calls. Guides LLM through the standard discovery flow without hardcoding it. |

---

### Anti-Features (Commonly Requested, Often Problematic)

Features that seem like improvements but introduce real costs or failure modes at this stage.

| Anti-Feature | Why Requested | Why Problematic | Alternative |
|--------------|---------------|-----------------|-------------|
| Tool call caching (memoizing tool results across turns) | Seems like a performance win; avoid re-fetching journey details every message | Journey state changes mid-conversation (stage advances). Stale cache causes agent to navigate from wrong state. | Lightweight: include a `ttl` or `etag` on tool results; let LLM re-call `get_journey` on stage change. |
| Giving every tool to every app (one global tool set) | Simpler to maintain a single tool registry | Token cost scales with number of tools. Model reliability drops when too many irrelevant tools are present. At 58 tools, ~55k tokens consumed. Wrong tool selection increases. | App-scoped tool sets. Each MCP App declares which tools are available. Backend resolves per-request. |
| Autonomous multi-step planning without human checkpoints | Agent plans and executes a full multi-step journey silently | Irreversible actions (e.g., submit a support ticket, process a refund) should not be chained without user confirmation. Compound errors are harder to recover from. | Human-in-the-loop checkpoints at irreversible capability boundaries. Stage transitions can prompt for confirmation. |
| Prompt injection of journey data alongside tools | "Just add the journey context to the system prompt" — feels like an easy migration step | Re-creates the original problem (static context injection). Defeats the purpose of tool-driven discovery. Junk in context degrades tool selection. | Tools only. `get_app_context` and `list_journeys` are the discovery path. No static entity data in system prompt. |
| Full conversation history in every tool call context | Seems necessary for the LLM to have full context | Context bloat degrades reasoning quality and increases cost. History grows unbounded in long sessions. | Summarized session state via `get_session_context`. Tool returns relevant state, not raw conversation history. |
| Vector search / semantic tool discovery at this stage | Sounds like a scalable architecture for large tool catalogs | Unnecessary complexity for ≤20 tools. Adds infrastructure (vector DB), latency, and embedding overhead. Problem doesn't exist at this scale. | Direct tool listing via `list_capabilities`. Dynamic scoping per app handles tool count. Revisit at >50 tools. |
| LLM-as-judge evaluation in prod path | Appealing for automated quality assessment | Slow, expensive, non-deterministic. Unsuitable as a gate in the real-time response path. | Use deterministic mocks + trajectory evaluation offline in CI. LLM-as-judge is a development/evals tool, not runtime. |
| Streaming partial tool results | Reduces perceived latency | Significantly increases implementation complexity. Tool results need to be complete to be useful for the agent loop's next decision. | Stream the LLM's final text response to the user. Keep tool call → result cycle synchronous and complete. |

---

## Feature Dependencies

```
[System prompt with tool declarations]
    └──required by──> All tool calls (LLM needs orientation first)

[get_app_context]
    └──required by──> [list_journeys] (need app_id to scope journeys)

[list_journeys]
    └──required by──> [get_journey] (need journey_id to get details)

[get_journey]
    └──required by──> [list_capabilities] (need stage_id to list capabilities)
                   └──required by──> [execute_capability] (need capability_id)
                   └──required by──> [advance_stage] (need stage_id and transition info)

[get_session_context]
    └──enhances──> All tools (LLM can skip redundant discovery if context has current state)

[Tool audit trail in session memory]
    └──enhances──> [get_session_context] (context becomes more useful when it includes history)

[App-scoped tool sets]
    └──required by──> Production reliability (wrong tools in context degrade selection)

[Structured error responses]
    └──required by──> [execute_capability] reliability (capabilities can fail; agent needs recovery path)

[Idempotent capability execution]
    └──required by──> [execute_capability] (retry safety)
```

### Dependency Notes

- **`get_app_context` must be discoverable without prior context:** The LLM's first move. It needs to work from a cold start with only the system prompt.
- **`get_session_context` short-circuits discovery:** If session already has `current_journey_id` and `current_stage_id`, LLM can skip `list_journeys` and `get_journey`. Include this in tool description.
- **`advance_stage` depends on journey state being accurate:** Stale stage state causes advance_stage to navigate to the wrong place. `get_journey` must always return current state, not cached.
- **`execute_capability` depends on structured error response:** Without typed errors, agent cannot distinguish "capability not found" from "upstream service timeout" — recovery logic requires this distinction.
- **App-scoped tool sets conflict with global tool registry:** These are mutually exclusive design approaches. App-scoped is the right choice at this scale.

---

## MVP Definition

### Launch With (v1)

Minimum required for the tool-driven pipeline to function end-to-end.

- [ ] `get_app_context` — LLM entry point; without it, agent has no orientation
- [ ] `list_journeys` — Discovery without this requires static injection (defeats the purpose)
- [ ] `get_journey` — Stage/capability details; LLM cannot know what to execute without it
- [ ] `execute_capability` — Without execution, the agent is read-only; no value delivered
- [ ] `advance_stage` — Without stage navigation, journeys are stuck at stage 1
- [ ] `get_session_context` — Without session state, agent re-discovers on every turn (unusable for multi-turn conversations)
- [ ] Structured tool schemas with strict mode — Without this, tool calls are unreliable (wrong args, missing fields)
- [ ] Structured error responses from all tools — Without typed errors, agent cannot recover from failures
- [ ] Dynamic system prompt per MCP App — Without this, agent has no orientation; static prompt defeats the point

### Add After Validation (v1.x)

Features to add once core loop is proven working end-to-end.

- [ ] `list_capabilities` as a standalone tool — Initially, `get_journey` can return capabilities inline. Separate tool enables capability discovery without full journey reload.
- [ ] Tool call audit trail in session memory — Add once basic flow is working; improves debuggability significantly
- [ ] Parallel tool execution — Add after measuring latency; only worth adding if response time is measurably impacted
- [ ] Idempotency keys on `execute_capability` — Critical before going to production with real customers (double-submit prevention)

### Future Consideration (v2+)

Features to defer until tool system is stable and usage patterns are understood.

- [ ] App-level tool configuration in MCP App schema — Defer until multi-app tool scoping is needed
- [ ] Dynamic tool discovery via vector search — Defer until tool catalog exceeds ~30 tools
- [ ] Graceful degradation / circuit breaker on capability failures — Defer; handle manually for now, add when failure modes are understood from real usage
- [ ] Human-in-the-loop confirmation gates at irreversible capabilities — Defer until irreversible capabilities are introduced; validate flow first

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| `get_app_context` tool | HIGH | LOW | P1 |
| `list_journeys` tool | HIGH | LOW | P1 |
| `get_journey` tool | HIGH | LOW | P1 |
| `execute_capability` tool | HIGH | MED | P1 |
| `advance_stage` tool | HIGH | MED | P1 |
| `get_session_context` tool | HIGH | MED | P1 |
| Strict mode + typed schemas | HIGH | LOW | P1 |
| Structured error responses | HIGH | LOW | P1 |
| Dynamic system prompt per app | HIGH | LOW | P1 |
| `list_capabilities` as standalone tool | MEDIUM | LOW | P2 |
| Tool audit trail in session | MEDIUM | MED | P2 |
| Idempotent capability execution | HIGH | MED | P2 |
| Parallel tool execution | LOW | MED | P3 |
| Dynamic tool scoping per app | MEDIUM | MED | P3 |
| Graceful degradation / circuit breaker | MEDIUM | HIGH | P3 |

**Priority key:**
- P1: Must have for v1 — agent does not function without it
- P2: Should have — add before going to production with real customers
- P3: Nice to have — future consideration after validating core flow

---

## Competitor Feature Analysis

Relevant comparisons are against production tool-calling agent implementations, not product competitors.

| Feature | OpenAI Assistants API | LangGraph agents | This project's approach |
|---------|----------------------|------------------|-------------------------|
| Tool definition format | JSON Schema with strict mode | Python functions with type hints | JSON Schema strict mode via OpenAI API |
| State management | Thread + messages (append-only) | State machine with reducers | Journey state in session memory + `get_session_context` |
| Tool discovery | All tools injected at start | All tools injected at start | Dynamic scoping per MCP App via system prompt |
| Error handling | Tool call returns error message | Exception caught and returned | Structured error object with type/code |
| Workflow navigation | Not built-in | Graph nodes/edges | `advance_stage` tool driving stage transitions |
| Context persistence | Thread persists all messages | Checkpointing | Session memory with 4 tables |

The key differentiator for this project: workflow navigation is a first-class tool (`advance_stage`). Most agent frameworks treat navigation as metadata, not an LLM action. Making it a tool means the LLM actively participates in the journey progression rather than having it happen behind the scenes.

---

## Sources

- [Anthropic: Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — HIGH confidence; official Anthropic guidance
- [OpenAI: Function Calling API Guide](https://developers.openai.com/api/docs/guides/function-calling/) — HIGH confidence; official OpenAI API docs
- [OpenAI: Structured Outputs Guide](https://developers.openai.com/api/docs/guides/structured-outputs/) — HIGH confidence; official OpenAI docs; source for strict mode recommendation
- [AI Agents in 2026: Practical Architecture](https://andriifurmanets.com/blogs/ai-agents-2026-practical-architecture-tools-memory-evals-guardrails) — MEDIUM confidence; practitioner write-up, verified against official sources
- [Vellum: The Ultimate LLM Agent Build Guide](https://www.vellum.ai/blog/the-ultimate-llm-agent-build-guide) — MEDIUM confidence; practitioner guide
- [Prompt Engineering Guide: Function Calling in AI Agents](https://www.promptingguide.ai/agents/function-calling) — MEDIUM confidence; well-established reference site
- [Error Handling & Retries: Making LLM Calls Reliable](https://medium.com/@sonitanishk2003/error-handling-retries-making-llm-calls-reliable-ee7722fc2ea9) — LOW-MEDIUM confidence; practitioner, cross-verified with error handling patterns
- [Agentic AI in Customer Service: 2025 Implementation Guide](https://collabnix.com/agentic-ai-in-customer-service-the-complete-technical-implementation-guide-for-2025/) — MEDIUM confidence; implementation-focused guide
- [Optimizing Tool Calling — Paragon](https://www.useparagon.com/learn/rag-best-practices-optimizing-tool-calling/) — MEDIUM confidence (content not directly accessible but pattern verified from multiple sources)
- [MCP Registry: Infrastructure for Production LLM Agents](https://www.truefoundry.com/blog/what-is-mcp-registry-and-why-you-cant-run-agents-without-one) — MEDIUM confidence; MCP-specific architecture patterns
- [Best Practices to Build LLM Tools in 2025](https://techinfotech.tech.blog/2025/06/09/best-practices-to-build-llm-tools-in-2025/) — MEDIUM confidence; practitioner patterns

---

*Feature research for: LLM tool-calling agent system (Buddy Platform core tools)*
*Researched: 2026-02-27*
