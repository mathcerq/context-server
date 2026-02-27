# Stack Research

**Domain:** LLM Tool-Calling / Agent Tool Architecture — Node.js/Express backend
**Researched:** 2026-02-27
**Confidence:** HIGH (core API format verified against official OpenAI docs and SDK examples)

---

## Context: What We're Adding To

The existing backend (`server.js`) already:
- Uses raw `fetch` to call OpenAI-compatible endpoints (no `openai` npm package installed)
- Has a `callLLM(resourceKey, messages)` helper that resolves endpoint/auth from Resource Registry and posts to `/chat/completions`
- Forces `response_format: { type: 'json_object' }` on every call
- Returns `JSON.parse(content)` — always expects a JSON object back

The change needed: extend `callLLM` (or create `callLLMWithTools`) to support the `tools` parameter, handle `tool_calls` in responses, and execute an agentic loop before returning a final result.

---

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| Node.js | 18+ (already in use) | Runtime | Already in use; native `fetch` is built-in from Node 18 |
| Express | 4.x (already in use) | HTTP server | Already in use; no change needed |
| OpenAI Chat Completions API | Current (tool-calling added 2023, stable) | LLM tool dispatch | Already calling this endpoint; tool-calling is an additive parameter change |
| `openai` npm package | 6.x (latest: 6.25.0) | Official SDK — optional but recommended | Provides type safety, `runTools` helper, retry handling; avoids manual HTTP plumbing |

**On the `openai` npm package:** The current codebase uses raw `fetch`. For adding tool-calling, you have two valid paths:

1. **Continue with raw `fetch` + extend `callLLM`** — lower adoption cost, works well, requires manual agentic loop management. Appropriate if OpenAI-compatible proxy endpoints (non-OpenAI providers) must remain supported.
2. **Install `openai` npm package** — adds `runTools()` helper, TypeScript types, auto-retry. Appropriate if the team wants less boilerplate and the endpoint is always openai.com.

**Recommendation for this project:** Extend `callLLM` with a companion `callLLMWithTools()` using raw `fetch`. Rationale: the existing `callLLM` resolves endpoints dynamically from Resource Registry (supporting multiple providers/environments). The `openai` SDK hardcodes to openai.com. Keep raw fetch to preserve provider agnosticism. This is a LOW-risk, LOW-effort path.

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `zod` | 3.x | Runtime schema validation for tool arguments | Use when tool arguments need to be validated before execution to prevent bad data reaching microservices |
| `@openai/agents` | 0.x (beta) | Full agent orchestration framework | Only if project grows to multi-agent handoffs; overkill for single-agent tool loop |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Node 18+ built-in `fetch` | HTTP calls to OpenAI | Already used in `callLLM`; no changes needed |
| `dotenv` | Environment variable loading | Already installed |
| Existing PostgreSQL (`pg`) | Persisting tool execution state, session context | Already in use for sessions/memory |

---

## The OpenAI Tool-Calling API (Chat Completions)

This section documents the exact API parameters and patterns for tool-calling within the Chat Completions API — the same endpoint `callLLM` already calls.

### Confidence: HIGH
Verified against [OpenAI function-calling documentation](https://developers.openai.com/api/docs/guides/function-calling/) and multiple code examples from [OpenAI Cookbook](https://developers.openai.com/cookbook/examples/how_to_build_an_agent_with_the_node_sdk) and [Cloudflare Workers tutorial](https://developers.cloudflare.com/workers/tutorials/openai-function-calls-workers/).

### Step 1: Tool Definition Schema

A tool is an object with `type: "function"` and a nested `function` descriptor:

```javascript
const tools = [
  {
    type: "function",
    function: {
      name: "list_journeys",
      description: "List all journeys available for the current app and domain. Call this when you need to know what the user can do.",
      parameters: {
        type: "object",
        properties: {
          domain: {
            type: "string",
            description: "The domain code to filter journeys (e.g. 'telecom')"
          }
        },
        required: ["domain"],
        additionalProperties: false   // REQUIRED when strict: true
      },
      strict: true   // Guarantees schema adherence — always enable in production
    }
  },
  {
    type: "function",
    function: {
      name: "execute_capability",
      description: "Execute a capability within the current journey stage. Returns the result data.",
      parameters: {
        type: "object",
        properties: {
          capability_key: {
            type: "string",
            description: "The capability key to execute"
          },
          input: {
            type: ["object", "null"],
            description: "Input parameters for the capability"
          }
        },
        required: ["capability_key", "input"],
        additionalProperties: false
      },
      strict: true
    }
  }
];
```

**Key rules for `strict: true` (always use in production):**
- `additionalProperties` MUST be `false` on all objects
- All properties MUST be in the `required` array
- Optional fields are expressed as `type: ["string", "null"]` (union with null)
- Nested objects must also follow these rules recursively

**Why `strict: true`:** Without it, the model uses "best effort" schema adherence — it may return malformed arguments that break your JSON.parse or downstream service calls. With strict mode, arguments are guaranteed to match the schema. The slight cost is more rigid schema definition.

### Step 2: API Request with Tools

The `tools` parameter is additive — add it alongside `model` and `messages`:

```javascript
// Raw fetch pattern (matches existing callLLM architecture)
const response = await fetch(endpointUrl, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${authRef}`
  },
  body: JSON.stringify({
    model,
    temperature,
    messages,
    tools,                           // Add this
    tool_choice: 'auto',             // Add this
    parallel_tool_calls: false       // Add this — see rationale below
    // NOTE: Do NOT include response_format: { type: 'json_object' }
    // when using tools — the two are mutually exclusive
  })
});
```

**`tool_choice` options:**
- `"auto"` — model decides whether to call a tool or respond with text (use this)
- `"required"` — model MUST call at least one tool (use to force tool invocation)
- `{ type: "function", function: { name: "list_journeys" } }` — force a specific tool
- `"none"` — no tool calls allowed (equivalent to no tools parameter)

**`parallel_tool_calls`:**
- Default is `true` — model may call multiple tools simultaneously
- Set to `false` for this project. Rationale: tools like `execute_capability` have side effects; parallel calls create race conditions and make debugging hard. Sequential execution is safer for a stateful journey system.

**CRITICAL: Remove `response_format: { type: 'json_object' }`** when tools are present. The current `callLLM` forces JSON mode unconditionally. You cannot combine JSON mode with tool-calling — when the model wants to call a tool, it returns no `content`, only `tool_calls`. JSON mode tries to parse `content` as JSON and either breaks or returns `{}`. This is the single most important change to `callLLM`.

### Step 3: Detecting Tool Calls in the Response

```javascript
const data = await response.json();
const choice = data.choices[0];
const message = choice.message;

if (choice.finish_reason === 'tool_calls' && message.tool_calls?.length > 0) {
  // Model wants to call tools — do NOT parse message.content here
  // message.content will be null or empty when tools are called
  for (const toolCall of message.tool_calls) {
    const toolName = toolCall.function.name;           // e.g. "list_journeys"
    const toolArgs = JSON.parse(toolCall.function.arguments);  // e.g. { domain: "telecom" }
    const toolCallId = toolCall.id;                    // e.g. "call_abc123xyz"
    // ... execute tool ...
  }
} else if (choice.finish_reason === 'stop') {
  // Model gave a final text response — no more tool calls
  return message.content;
}
```

**`finish_reason` values to handle:**
- `"tool_calls"` — model wants to execute tools; loop continues
- `"stop"` — model gave a final answer; loop ends
- `"length"` — response was cut off (max_tokens); treat as error
- `"content_filter"` — content policy triggered; treat as error

### Step 4: Returning Tool Results to the LLM

After executing a tool, append TWO messages to the `messages` array:
1. The assistant's message that contained the tool call (must be included)
2. A `role: "tool"` message with the result

```javascript
// 1. Append the assistant's tool-calling message verbatim
messages.push(message);  // The full message object from choices[0].message

// 2. Append the result for each tool called
messages.push({
  role: 'tool',
  tool_call_id: toolCall.id,   // Must match the id from the tool_call
  content: JSON.stringify(toolResult)  // Always stringify — content must be a string
});
```

**Why you must include the assistant message:** The API requires the full conversation history including the model's tool-calling "turn". If you skip the assistant message and only send tool results, the API rejects the request with a 400 error about missing context.

**Content serialization:** The `content` field in a `role: "tool"` message must be a string. Always `JSON.stringify()` your result, even if it's a simple string. This avoids type errors and gives the model structured data it can reason about.

### Step 5: The Agentic Loop (Multi-Turn Tool Calling)

The model may call multiple tools across multiple turns before giving a final answer. The pattern is a bounded loop:

```javascript
async function callLLMWithTools(resourceKey, messages, tools, maxIterations = 10) {
  // Resolve endpoint/auth same as callLLM
  const { endpointUrl, authRef, model, temperature } = await resolveResource(resourceKey);

  const conversationMessages = [...messages];  // Don't mutate caller's array

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const llmRes = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authRef}`
      },
      body: JSON.stringify({
        model,
        temperature,
        messages: conversationMessages,
        tools,
        tool_choice: 'auto',
        parallel_tool_calls: false
        // No response_format here
      })
    });

    if (!llmRes.ok) {
      const errBody = await llmRes.text();
      throw new Error(`LLM call failed (${llmRes.status}): ${errBody}`);
    }

    const llmData = await llmRes.json();
    const choice = llmData.choices[0];
    const assistantMessage = choice.message;

    if (choice.finish_reason === 'stop') {
      // Model gave a final answer — return it
      return { content: assistantMessage.content, messages: conversationMessages };
    }

    if (choice.finish_reason === 'tool_calls' && assistantMessage.tool_calls?.length > 0) {
      // Append assistant's tool-calling message
      conversationMessages.push(assistantMessage);

      // Execute each tool and collect results
      for (const toolCall of assistantMessage.tool_calls) {
        const toolName = toolCall.function.name;
        const toolArgs = JSON.parse(toolCall.function.arguments);

        let toolResult;
        try {
          toolResult = await executeToolByName(toolName, toolArgs);
        } catch (err) {
          toolResult = { error: err.message };
        }

        conversationMessages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(toolResult)
        });
      }
      // Continue loop — model will process results and decide next step
      continue;
    }

    // Unexpected finish_reason
    throw new Error(`Unexpected finish_reason: ${choice.finish_reason}`);
  }

  throw new Error(`Tool-calling loop exceeded maxIterations (${maxIterations})`);
}
```

**`maxIterations` rationale:** Without a bound, a misbehaving model or buggy tool can create an infinite loop consuming tokens indefinitely. 10 iterations is sufficient for a journey with 5-7 tool calls per turn plus retries. Set lower (5) if tools are expensive; higher (15) only if complex multi-step flows require it.

### Step 6: Tool Dispatch (The Registry Pattern)

Map tool names to handler functions in a registry object:

```javascript
// In the V2 message handler, build tools and registry per request
function buildToolRegistry(appContext, sessionContext) {
  return {
    get_app_context: async () => {
      return { app: appContext.name, domain: appContext.domain, product_key: appContext.product_key };
    },
    list_journeys: async ({ domain }) => {
      const res = await fetch(`${INTERNAL_SERVICE_MAP.journey}/api/journeys?domain=${domain}`, ...);
      return await res.json();
    },
    execute_capability: async ({ capability_key, input }) => {
      const res = await fetch(`${INTERNAL_SERVICE_MAP.capability}/api/execute`, {
        method: 'POST',
        body: JSON.stringify({ capability_key, input, session_id: sessionContext.id })
      });
      return await res.json();
    }
    // ... other tools
  };
}

async function executeToolByName(name, args) {
  const registry = currentRegistry;  // Passed via closure or context
  const handler = registry[name];
  if (!handler) throw new Error(`Unknown tool: ${name}`);
  return await handler(args);
}
```

---

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Raw `fetch` + extend `callLLM` | Install `openai` npm package (6.x) | Use the npm package if the project will always use openai.com directly and you want TypeScript types and `runTools()` helper; avoid if multi-provider support (Azure, self-hosted) is needed |
| Chat Completions API (current) | Responses API (new in 2025) | Responses API is OpenAI's future direction and offers better cache efficiency (40-80% improvement) and built-in state management; migrate when the project is ready to adopt `store: true` stateless patterns; Chat Completions is "supported indefinitely" so no urgency |
| Bounded agentic loop (manual) | `@openai/agents` SDK | Use Agents SDK for multi-agent handoffs, complex orchestration, voice agents; it's overkill for a single-agent tool loop on an existing Express backend |
| `parallel_tool_calls: false` | Default parallel calls | Enable parallel calls only for read-only tools with no side effects (e.g., lookup tools); never for tools that write state like `execute_capability` or `advance_stage` |
| Tool `strict: true` | No strict mode | Only skip strict mode if using an OpenAI-compatible provider that doesn't support it (some self-hosted models); always use with gpt-4o / gpt-4.1 |

---

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `response_format: { type: 'json_object' }` with tools | Mutually exclusive with tool-calling; when model returns `tool_calls`, `content` is null — JSON.parse fails | Remove from requests that include `tools` parameter; use `strict: true` on tool definitions instead for reliable JSON argument schemas |
| `functions` / `function_call` parameters | Deprecated as of 2023; replaced by `tools` / `tool_choice` | Use `tools` array with `type: "function"` objects |
| `role: "function"` for tool results | Deprecated alongside `functions` parameter | Use `role: "tool"` with `tool_call_id` |
| OpenAI Assistants API | Deprecated; scheduled for sunset August 2026 | Use Chat Completions with manual tool loop, or Responses API |
| Unbounded agentic loop | Risk of infinite loops, runaway token cost | Always use `maxIterations` cap (recommend 10 for this project) |
| Calling tools outside the loop | Tool results must be sent back to the LLM in the same loop iteration they were requested | Execute tools immediately, append `role: "tool"` messages, then call LLM again |
| Omitting the assistant message from history | OpenAI API returns 400 error if tool result messages lack the preceding assistant tool-call message | Always push `assistantMessage` to history before pushing `role: "tool"` messages |
| `JSON.parse` on tool arguments without try/catch | Even with `strict: true`, defensive parsing prevents crashes from edge cases | Wrap `JSON.parse(toolCall.function.arguments)` in try/catch |

---

## Stack Patterns by Variant

**If the tool loop needs to return a structured object (not just a string):**
- After `finish_reason === 'stop'`, parse `assistantMessage.content` as JSON
- Add a final `role: "system"` instruction to the system prompt: "Respond with JSON matching this schema: {...}"
- Or use `response_format: { type: 'json_schema', json_schema: {...} }` on the final LLM call (after tool loop resolves)
- Do NOT use `response_format: json_object` during the tool-calling phase

**If the project needs to support non-OpenAI models (Azure, self-hosted Llama, etc.):**
- Keep raw `fetch` pattern; do not switch to `openai` npm package
- Test `tool_choice` and `strict` compatibility per provider
- Some providers return `"function_call"` in `finish_reason` instead of `"tool_calls"` — handle both

**If parallel tool execution is needed for read-only tools:**
- Remove `parallel_tool_calls: false` restriction
- Execute all `message.tool_calls` concurrently: `await Promise.all(toolCalls.map(tc => executeToolByName(tc.function.name, JSON.parse(tc.function.arguments))))`
- Only safe for idempotent, read-only tools (`get_app_context`, `list_journeys`, `get_journey`)

**If implementing the Buddy tool set specifically:**
The seven planned tools map cleanly to tool definition objects:
- `get_app_context` — no required params (or `session_id`)
- `list_journeys` — `required: ["domain"]`
- `get_journey` — `required: ["journey_code"]`
- `list_capabilities` — `required: ["journey_code", "stage_key"]`
- `execute_capability` — `required: ["capability_key", "input"]`
- `advance_stage` — `required: ["journey_code", "target_stage_key"]`
- `get_session_context` — no required params (or `session_id`)

---

## Installation

```bash
# The existing backend has no openai npm package — and doesn't need it.
# Tool-calling is achievable with the existing raw fetch pattern.

# If you decide to add the official SDK:
npm install openai   # installs 6.x (latest as of 2026-02-27)

# No other new dependencies are required for tool-calling.
# zod is optional but useful for tool argument validation:
npm install zod
```

---

## Version Compatibility

| Component | Compatible With | Notes |
|-----------|-----------------|-------|
| `tools` parameter | `gpt-4o`, `gpt-4o-mini`, `gpt-4-turbo`, `gpt-4.1`, `gpt-4.1-mini` | All current gpt-4 series support tool-calling |
| `strict: true` | `gpt-4o` and later | Confirmed supported; verify with specific model version in Resource Registry |
| `parallel_tool_calls: false` | All tool-supporting models | Safe to set on any model |
| Chat Completions `/v1/chat/completions` | Permanent — supported indefinitely | Not being deprecated; safe to build on |
| Responses API `/v1/responses` | New (2025); OpenAI future direction | Optional upgrade path; not required now |

---

## API Flow Diagram

```
User message arrives at V2 handler
         |
         v
callLLMWithTools(resourceKey, systemPrompt + history + userMessage, toolDefinitions)
         |
         v
POST /v1/chat/completions { model, messages, tools, tool_choice: "auto", parallel_tool_calls: false }
         |
         +-- finish_reason: "tool_calls" --> execute tool(s) --> append to messages --> loop back
         |
         +-- finish_reason: "stop" ------> return assistantMessage.content
         |
         v
Handler receives final LLM response (tool-driven, no hardcoded logic)
```

---

## Sources

- [OpenAI Function Calling Guide](https://developers.openai.com/api/docs/guides/function-calling/) — tool definition schema, strict mode, `parallel_tool_calls`, multi-turn flow (HIGH confidence — official docs)
- [OpenAI Cookbook: How to Build an Agent with the Node.js SDK](https://developers.openai.com/cookbook/examples/how_to_build_an_agent_with_the_node_sdk) — agentic loop pattern, finish_reason handling (HIGH confidence — official cookbook)
- [Cloudflare Workers Tutorial: OpenAI Function Calls](https://developers.cloudflare.com/workers/tutorials/openai-function-calls-workers/) — raw fetch implementation, `role: "tool"` message format (HIGH confidence — official Cloudflare docs with working code)
- [Vellum AI: Function Calling vs Structured Outputs vs JSON Mode](https://www.vellum.ai/blog/when-should-i-use-function-calling-structured-outputs-or-json-mode) — rationale for why `response_format: json_object` conflicts with tool-calling (MEDIUM confidence — verified with community discussion)
- [OpenAI Community: tool_calls response format](https://community.openai.com/t/function-calling-in-node-js/267742) — finish_reason "tool_calls" vs "stop" behavior (MEDIUM confidence — community, consistent with docs)
- [Simon Willison: Responses vs Chat Completions](https://simonwillison.net/2025/Mar/11/responses-vs-chat-completions/) — Responses API vs Chat Completions comparison, migration guidance (MEDIUM confidence — expert analysis, consistent with OpenAI migration guide)
- [OpenAI npm package (npmjs.com)](https://www.npmjs.com/package/openai) — current version 6.25.0, SDK capabilities (HIGH confidence — official registry)
- [MYGOM: Build Your First OpenAI Agent in Node.js 2025](https://mygom.tech/articles/how-to-build-ai-agents-with-openai-in-nodejs-2025-tutorial) — `maxIterations` pattern, agent loop structure (MEDIUM confidence — community blog, consistent with official patterns)

---

*Stack research for: LLM Tool-Calling Architecture — Buddy Platform V2 handler*
*Researched: 2026-02-27*
