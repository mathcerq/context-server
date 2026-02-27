# Phase 3: Handler Refactor - Research

**Researched:** 2026-02-27
**Domain:** Node.js / Express handler refactoring — dynamic system prompt construction, feature flag hygiene, hardcoded text removal
**Confidence:** HIGH (all findings from direct codebase inspection)

---

## Summary

Phase 3 is not a library or framework research problem — it is a surgical codebase refactor. The technology stack is already locked (Node.js/Express, OpenAI tool-calling, PostgreSQL). There are no new dependencies to install. Research was conducted entirely through direct inspection of `backend/src/server.js` and the `backend/src/tools/` directory.

The Phase 2 delivery in `02-02` already wired `callLLMWithTools` behind `USE_TOOL_LOOP === 'true'` at server.js line 3154. The system prompt at line 3167 is the primary gap for REFAC-02. The hardcoded greeting at line 3339 is the primary gap for REFAC-03. REFAC-05 requires removing the classificationPrompt block (lines 3257–3270) and associated hardcoded entity strings from the OLD handler path — these strings are in the PROMPT-DRIVEN block that executes when the flag is OFF, and they stay there by design (the old handler must not break).

The key insight: Phase 3 has two separate scopes of work. (1) Improve the TOOL-DRIVEN path (lines 3154–3202): replace the basic system prompt with a dynamic, per-app generator function. (2) Gate behavior on the feature flag cleanly so the greeting/fallback comes from the LLM in the tool-driven path. The old handler path (lines 3204–3714) is NOT being rewritten — REFAC-05 means the TOOL-DRIVEN path contains no hardcoded entity knowledge, not that the old path is cleaned up.

**Primary recommendation:** Extract a `buildSystemPrompt(mcpApp, toolSchemas)` function that produces a rich dynamic prompt from DB columns, place it adjacent to the `USE_TOOL_LOOP` block, and let the LLM's first tool call (`get_session_context` or `get_app_context`) drive all greeting/context behavior — no hardcoded strings in the tool-driven block.

---

## Standard Stack

No new dependencies for Phase 3. All work is pure JS refactoring within the existing stack.

### Core (already present)
| Component | Location | Purpose |
|-----------|----------|---------|
| `callLLMWithTools` | server.js:1758 | Entry point to agentic loop — already wired |
| `toolSchemas` | tools/registry.js | 7 schemas; available for dynamic prompt generation |
| `executeTool` | tools/executor.js | Dispatches to handlers |
| `agenticLoop` | tools/loop.js | Runs iterations, feeds tool results back |
| `USE_TOOL_LOOP` env flag | server.js:3154 | Feature flag — strict `=== 'true'` check |

### MCP App DB Columns Available for Dynamic Prompt
| Column | Type | Current Usage |
|--------|------|---------------|
| `system_prompt` | TEXT | Used as fallback in line 3167 `mcpApp.system_prompt \|\| ...` |
| `intent_prompt_template` | TEXT | Used in OLD path at line 3256 |
| `name` | VARCHAR(200) | App name — usable in prompt identity |
| `description` | TEXT | App description — usable in prompt purpose |
| `domain` | TEXT | Domain code (e.g. 'telecom') |
| `default_domain_code` | TEXT | Preferred domain code (falls back to `domain`) |
| `product_key` | TEXT | Default product scope |
| `fallback_journey_code` | TEXT | Journey to use if intent unknown |
| `intent_confidence_threshold` | NUMERIC | Confidence gate (not needed in tool path) |
| `config_json` | JSONB | Freeform config — extensible |

All of these columns already exist in the DB (confirmed at server.js line 2413–2416 INSERT, line 2441–2458 UPDATE). The `CREATE TABLE mcp_apps` at line 48 only includes `system_prompt` and `config_json`, but migrations and INSERT statements confirm the other columns exist (added by ALTER TABLE statements in the migration layer not shown in CREATE TABLE).

**IMPORTANT: DB Migration needed for `intent_prompt_template`, `default_domain_code`, `intent_confidence_threshold`, `fallback_journey_code`, `ui_theme`, `app_version`** — these columns are used in INSERT/UPDATE at line 2414 but NOT in the CREATE TABLE at line 48. The server already uses them (and seeds/stores them), so they must exist in production — but there is no ALTER TABLE migration block for mcp_apps in the startup code. This is a pre-existing gap, not something Phase 3 introduces. Phase 3 should add an explicit migration block for safety.

---

## Architecture Patterns

### Current Tool-Driven Block (lines 3154–3202) — AS-IS

```js
if (process.env.USE_TOOL_LOOP === 'true') {
  const toolContext = {
    appId: mcpApp.id,
    sessionId: session.id,
    pool,
    services: INTERNAL_SERVICE_MAP,
    domainCode: mcpApp.default_domain_code || mcpApp.domain,
    channel: session.channel || 'web',
    productKey: session.context_json?._last_product_key || mcpApp.product_key || 'ALL',
  };

  // CURRENT (basic prompt — Phase 3 replaces this):
  const systemPrompt = mcpApp.system_prompt || `You are an AI assistant for the ${mcpApp.name} application. Use the available tools to discover context, journeys, and capabilities. Help the user by executing the appropriate actions. IMPORTANT: Use the get_session_context tool to retrieve current session state, customer information, and journey context when you need it.`;

  const toolMessages = [
    { role: 'system', content: systemPrompt },
    ...history.map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: message }
  ];

  try {
    const llmResponse = await callLLMWithTools(
      mcpApp.llm_resource_key,
      toolMessages,
      toolSchemas,
      (toolName, toolArgs) => executeTool(toolName, toolArgs, toolContext)
    );
    // ... persist history, return response
  } catch (toolErr) { ... }
}
```

### Target Tool-Driven Block — Phase 3 TO-BE

The system prompt must:
1. Identify the agent by app name/domain (no hardcoded "Olá! Sou o assistente MCP...")
2. List available tool names and their purpose (drawn from `toolSchemas`)
3. Instruct first action: call `get_session_context` to discover current state
4. Mention `get_app_context` for discovering domain/product context
5. Define agent behavior contract: how to handle greetings, unknown intents, missing context
6. Be language-aware if the app targets Portuguese speakers (but sourced from `mcpApp.system_prompt` or generated from domain, not hardcoded)

### Pattern: `buildToolDrivenSystemPrompt(mcpApp, toolSchemas)` Function

Extract a pure function that generates the system prompt. This should be placed in server.js near `callLLMWithTools` (around line 1790), or in a new file `backend/src/tools/prompt-builder.js`.

```js
// Source: codebase inspection — pattern synthesized from existing mcpApp columns
function buildToolDrivenSystemPrompt(mcpApp, toolSchemas) {
  // Base: use app's stored system_prompt if it exists (operator-configured)
  if (mcpApp.system_prompt) {
    return mcpApp.system_prompt;
  }

  // Generate dynamic prompt from app metadata + tool list
  const toolList = toolSchemas
    .map(t => `- ${t.function.name}: ${t.function.description}`)
    .join('\n');

  return [
    `You are an AI assistant for the "${mcpApp.name}" application (domain: ${mcpApp.default_domain_code || mcpApp.domain}).`,
    mcpApp.description ? `Purpose: ${mcpApp.description}` : '',
    '',
    'Available tools:',
    toolList,
    '',
    'Behavior contract:',
    '- Always call get_session_context first to understand the current session state.',
    '- Use get_app_context to understand the application domain and configuration.',
    '- Use list_journeys and get_journey to discover what journeys are available.',
    '- Use execute_capability and advance_stage to take actions on behalf of the user.',
    '- Respond naturally based on what you discover — do not use hardcoded greetings or scripts.',
    '- If the user greets you, respond by calling get_session_context to learn context, then craft a personalized response.',
  ].filter(Boolean).join('\n');
}
```

### Anti-Patterns to Avoid

- **Hardcoding "Olá! Sou o assistente MCP..." in the tool-driven path:** The greeting in the OLD handler (line 3339) is in the PROMPT-DRIVEN path. Do NOT copy it to the tool-driven block. The LLM generates greetings itself using tools.
- **Including `response_format` in tool calls:** Already guarded by `agenticLoop` design (line 59 in loop.js). Do NOT add `response_format` when calling `callLLMWithTools`.
- **Removing the old handler path:** REFAC-04 says the feature flag must allow rollback. The old handler (lines 3204–3714) must remain intact when `USE_TOOL_LOOP` is OFF.
- **Trying to share the system prompt function between old and new paths:** The `classificationPrompt` (old path, line 3257) and the new `buildToolDrivenSystemPrompt` serve different LLM invocation patterns. Keep them separate.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Tool list in prompt | Parse registry manually each time | `toolSchemas.map(t => ...)` | Already imported at top of server.js |
| App-specific prompt | Hardcoded strings per domain | `mcpApp.system_prompt` DB column | Operator-configurable; already exists |
| Feature flag check | Complex env parsing | `process.env.USE_TOOL_LOOP === 'true'` | Already established in 02-02; strict equality is intentional |
| Greeting generation | Hardcoded greeting strings | Let LLM use `get_session_context` + generate | The whole point of Phase 3 |

**Key insight:** The `system_prompt` column already exists on `mcp_apps` and operators can configure it per app. Phase 3 only needs to use it properly (not fall back to a hardcoded string) and provide a good default generation function when it's null.

---

## Common Pitfalls

### Pitfall 1: Confusing REFAC-05 scope

**What goes wrong:** Developer removes hardcoded entity strings (CPF format hints, "suporte_fibra" examples, "Olá! Sou o assistente MCP...") from the OLD prompt-driven handler.

**Why it happens:** REFAC-05 says "remove all hardcoded entity knowledge from handler code," which reads as "from server.js." But the old handler MUST continue to work for teams not using `USE_TOOL_LOOP=true`.

**How to avoid:** REFAC-05 applies only to the TOOL-DRIVEN path (lines 3154–3202). The system prompt generated in `buildToolDrivenSystemPrompt` must contain zero CPF format examples, zero domain-specific entity references, zero product names. The old path is untouched.

**Warning signs:** If you grep the `USE_TOOL_LOOP === 'true'` block and find "CPF", "suporte_fibra", "fibra", or "Olá" — REFAC-05 is violated.

### Pitfall 2: System prompt regression when `mcpApp.system_prompt` is null

**What goes wrong:** The existing seeded app at line 234–249 was inserted with a hardcoded `system_prompt` that includes "telecom" and "Brazilian Portuguese." If future apps are created without `system_prompt`, the generated fallback prompt determines behavior.

**Why it happens:** The fallback in `buildToolDrivenSystemPrompt` must be generic and tool-focused.

**How to avoid:** The generated fallback must reference no domain-specific entities. It should be derived entirely from `mcpApp.name`, `mcpApp.description`, `mcpApp.domain`, and the tool list.

**Warning signs:** Generated fallback contains "telecom", "CPF", product names, or language-specific greetings.

### Pitfall 3: History mapping drops assistant `meta` field

**What goes wrong:** The current tool-driven path maps history as `h => ({ role: h.role, content: h.content })` (line 3170). The old handler persists history with a `meta` field (line 3658). When a session was previously driven by the OLD handler, the history messages have `meta`. When switching to `USE_TOOL_LOOP=true`, this is fine — `content` is extracted. BUT: if the LLM emits tool_calls (not just content), agenticLoop appends the assistant message object directly (line 79 in loop.js). This message has `tool_calls`, not just `content`. Persisting `{ role: 'assistant', content: llmResponse }` where `llmResponse` is a string is correct — `agenticLoop` returns the FINAL text content string (line 83). This is safe.

**How to avoid:** No change needed. The existing history persist at line 3183–3191 stores `{ role: 'user', content: message }` and `{ role: 'assistant', content: llmResponse }` where `llmResponse` is always a string from `agenticLoop`. This is correct.

### Pitfall 4: DB migration gap for mcp_apps columns

**What goes wrong:** Columns like `intent_prompt_template`, `default_domain_code`, `app_version`, `ui_theme`, `fallback_journey_code`, `intent_confidence_threshold` are referenced in INSERT/UPDATE queries but NOT in the `CREATE TABLE IF NOT EXISTS mcp_apps` block (line 48). If a fresh DB is spun up, `CREATE TABLE` runs but those columns don't exist. INSERTs then fail.

**Why it happens:** The columns were added after the initial CREATE TABLE, via ALTER TABLE statements that aren't present in the startup migration block.

**How to avoid:** Phase 3 should add a DO $$ BEGIN ... ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS ... END $$ migration block alongside the existing `mcp_sessions` channel column migration. This is a pre-existing gap but Phase 3 touches the mcp_apps schema context (reading `system_prompt`, `intent_prompt_template`, etc.), making it the right time to fix.

**Warning signs:** Fresh DB spinup fails with "column intent_prompt_template does not exist."

### Pitfall 5: REFAC-04 is not purely about adding a flag — it is about CLEAN SWITCH

**What goes wrong:** The flag block currently wraps only the tool-driven path and falls through to the old handler. But if the return paths are not symmetric (e.g., the old handler returns `session_id` + `chat_message` + `ui`, while the tool-driven path returns `response` + `sessionId` + `mode`), the frontend may break when toggling.

**How to avoid:** Verify the response shape from the tool-driven path is compatible with what the frontend (EOIW) expects. Current tool-driven response (line 3193–3197):
```js
{ response: llmResponse, sessionId: session.id, mode: 'tool-driven' }
```
Old handler response (line 3699–3710):
```js
{ session_id: session.id, chat_message: chatMessage, ui: uiBlock, journey_state: journeyState, debug: {...} }
```
These are DIFFERENT field names (`response` vs `chat_message`, `sessionId` vs `session_id`). Phase 3 must align the response schema OR document that the frontend is designed to handle both. The Phase 3 objective is to make the tool-driven path "production-quality" — response compatibility is part of that.

---

## Code Examples

Verified patterns from direct codebase inspection:

### Current Feature Flag Block (lines 3154–3202)

```js
// Source: backend/src/server.js lines 3154–3202
if (process.env.USE_TOOL_LOOP === 'true') {
  const toolContext = {
    appId: mcpApp.id,
    sessionId: session.id,
    pool,
    services: INTERNAL_SERVICE_MAP,
    domainCode: mcpApp.default_domain_code || mcpApp.domain,
    channel: session.channel || 'web',
    productKey: session.context_json?._last_product_key || mcpApp.product_key || 'ALL',
  };

  const systemPrompt = mcpApp.system_prompt || `You are an AI assistant for the ${mcpApp.name} application...`;
  // ^ Phase 3 replaces this with buildToolDrivenSystemPrompt(mcpApp, toolSchemas)

  const toolMessages = [
    { role: 'system', content: systemPrompt },
    ...history.map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: message }
  ];

  try {
    const llmResponse = await callLLMWithTools(
      mcpApp.llm_resource_key,
      toolMessages,
      toolSchemas,
      (toolName, toolArgs) => executeTool(toolName, toolArgs, toolContext)
    );
    // Persist history
    const updatedHistory = [
      ...history,
      { role: 'user', content: message },
      { role: 'assistant', content: llmResponse }
    ];
    await pool.query(
      'UPDATE mcp_sessions SET history_json = $2, updated_at = NOW() WHERE id = $1',
      [session.id, JSON.stringify(updatedHistory)]
    );
    return res.json({
      response: llmResponse,
      sessionId: session.id,
      mode: 'tool-driven'
    });
  } catch (toolErr) {
    console.error('[V2 tool-driven] Error:', toolErr.message);
    return res.status(500).json({ message: 'Tool-driven processing failed', error: toolErr.message });
  }
}
```

### Hardcoded Greeting to Replace (lines 3337–3350 in OLD handler path)

```js
// Source: backend/src/server.js lines 3337–3350 — OLD handler only
// This block STAYS in old handler. Tool-driven path must NOT replicate this logic.
if (!intentResult.intent || intentResult.confidence < confidenceThreshold || intentResult.intent === 'greeting') {
  const clarifyMsg = intentResult.intent === 'greeting'
    ? 'Olá! Sou o assistente MCP. Informe o CPF do cliente e descreva o motivo do atendimento.'
    : 'Não entendi com clareza. Pode reformular sua pergunta?';
  // ...
}
```

### Hardcoded Entity Knowledge to Keep OUT of Tool-Driven Path (classificationPrompt, lines 3257–3270)

```js
// Source: backend/src/server.js lines 3257–3270 — OLD handler path only
// These strings ("suporte_fibra", "consulta_fatura", CPF format, Portuguese instructions)
// MUST NOT appear anywhere in the USE_TOOL_LOOP === 'true' block.
const classificationPrompt = `Você é um classificador de intenções...
  "intent": "string (ex: suporte_fibra, consulta_fatura, segunda_via, cancelamento...)",
  "entities": { "cpf": "se mencionado", "protocolo": "se mencionado"... }
...`;
```

### DB Migration Pattern to Add (modeled on existing eoiw_users migration, lines 99–103)

```js
// Source: server.js lines 99–103 — pattern for mcp_apps migration block
await pool.query(`
  DO $$ BEGIN
    ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS intent_prompt_template TEXT;
    ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS default_domain_code TEXT;
    ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS intent_confidence_threshold NUMERIC DEFAULT 0.4;
    ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS fallback_journey_code TEXT;
    ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS ui_theme TEXT DEFAULT 'default';
    ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS app_version TEXT DEFAULT 'v2';
  EXCEPTION WHEN OTHERS THEN NULL;
  END $$;
`).catch(() => {});
```

---

## State of the Art

| Old Approach | Current Approach | Impact for Phase 3 |
|--------------|------------------|-------------------|
| Static classificationPrompt with hardcoded entity examples | Dynamic prompt from mcpApp columns | Tool path uses `buildToolDrivenSystemPrompt()` — no hardcoded strings |
| Single LLM call (callLLM) for intent classification | agenticLoop with tool_calls | Already in place; Phase 3 improves prompt quality |
| `mcpApp.system_prompt \|\| fallback string` | `buildToolDrivenSystemPrompt(mcpApp, toolSchemas)` | New function generates from app metadata + tool list |
| Hardcoded greeting "Olá! Sou o assistente MCP..." | LLM generates greeting after calling get_session_context | No greeting code in tool-driven path |
| Response shape: `{ response, sessionId, mode }` | Should be: `{ session_id, chat_message, ... }` | Phase 3 should align response schema with old handler |

---

## Open Questions

1. **Response schema alignment**
   - What we know: Tool-driven returns `{ response, sessionId, mode: 'tool-driven' }`. Old handler returns `{ session_id, chat_message, ui, journey_state, debug }`.
   - What's unclear: Does the EOIW frontend handle both shapes? Or does it only read `chat_message`?
   - Recommendation: Grep the EOIW frontend for `chat_message` and `response` field access. If the frontend reads `chat_message`, the tool-driven path must match. If the frontend already handles `response`, leave as-is.

2. **Should `buildToolDrivenSystemPrompt` be in server.js or a separate file?**
   - What we know: server.js is 5558 lines. The tools/ directory is the right home for tool-related infrastructure.
   - What's unclear: Is the function too simple to warrant a new file?
   - Recommendation: Add as a named function in `backend/src/tools/prompt-builder.js` and import it in server.js. Keeps server.js from growing further and makes the prompt logic unit-testable in Phase 4.

3. **Should the DB migration for mcp_apps columns be in Phase 3?**
   - What we know: The columns are already used in production (INSERT/UPDATE queries reference them). The gap only manifests on fresh DB spinup.
   - What's unclear: Whether there is an existing migration mechanism outside server.js.
   - Recommendation: Add the migration block to Phase 3 Plan 01 as a defensive measure. It is zero-risk (IF NOT EXISTS) and closes the gap.

4. **Is `echo` tool still needed?**
   - What we know: Registry comment says "Will be removed after Phase 1 verification." Phase 2 is complete.
   - What's unclear: Is it causing confusion in the LLM context?
   - Recommendation: Remove `echo` from toolSchemas and executor in Phase 3 (clean housekeeping), unless Phase 4 needs it for regression fixtures.

---

## Sources

### Primary (HIGH confidence)
- `backend/src/server.js` — Direct inspection of lines 3154–3202 (tool-driven block), 3257–3270 (classificationPrompt), 3337–3350 (greeting block), 3167 (current system prompt), 48–73 (mcp_apps CREATE TABLE), 2413–2416 (INSERT with all columns)
- `backend/src/tools/registry.js` — 7 tool schemas verified
- `backend/src/tools/executor.js` — handler dispatch verified
- `backend/src/tools/loop.js` — agenticLoop return value is final string (line 83 `return message.content`)
- `backend/src/tools/handlers/get_app_context.js` — available fields confirmed
- `backend/src/tools/handlers/get_session_context.js` — session state fields confirmed
- `.planning/STATE.md` — prior decisions confirmed
- `.planning/phases/02-core-tools/02-02-SUMMARY.md` — Phase 2 deliverables confirmed

### Secondary (MEDIUM confidence)
- None applicable — all research was codebase-internal

### Tertiary (LOW confidence)
- None applicable

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — codebase inspection, no external libraries
- Architecture patterns: HIGH — code read directly from server.js
- Pitfalls: HIGH — identified from actual code gaps (response shape mismatch, DB migration gap)
- Open questions: MEDIUM — some require frontend inspection to fully resolve

**Research date:** 2026-02-27
**Valid until:** Indefinite (codebase-internal research; valid until server.js changes)
