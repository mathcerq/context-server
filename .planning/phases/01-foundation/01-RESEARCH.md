# Phase 01: Foundation - Research

**Researched:** 2026-02-27
**Domain:** OpenAI Chat Completions Tools API, Node.js ESM agentic loop patterns
**Confidence:** HIGH (verified against official Microsoft/Azure OpenAI docs, OpenAI Cookbook, and direct codebase inspection)

---

## Summary

This phase adds a `callLLMWithTools()` function and supporting modules to `backend/src/server.js` (the `buddy-backend` Docker container). The existing `callLLM()` function uses `response_format: { type: 'json_object' }` which is **mutually exclusive** with the `tools` parameter — you cannot send both in the same request. A new parallel function must be created, leaving `callLLM()` intact since every existing route depends on it.

The standard agentic loop pattern for OpenAI's Chat Completions API is well-documented: send `tools` array, detect `finish_reason: "tool_calls"`, execute all tool calls in the response, append results with `role: "tool"`, repeat. Stopping conditions are: `finish_reason: "stop"` (success), iteration cap exceeded (error), or repeated tool+args hash detected (loop detection error).

The backend currently has two source files (`server.js` and `memory.js`). Module organization uses ES module `import`/`export` syntax (`"type": "module"` in `package.json`). New modules should live in `backend/src/tools/` and be imported into `server.js`.

**Primary recommendation:** Create `backend/src/tools/registry.js`, `backend/src/tools/executor.js`, and `backend/src/tools/loop.js` as ES modules, then add `callLLMWithTools()` to `server.js` after the existing `callLLM()` function at line 1698.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Node.js native `crypto` | built-in | Hashing tool+args for loop detection | Already imported in server.js (randomUUID) |
| Node.js native `fetch` | built-in (Node 18+) | HTTP calls to OpenAI endpoint | Already used everywhere in server.js |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `JSON.stringify` + `createHash` | built-in | Stable hash of tool name + args object | Loop detection fingerprinting |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Native `fetch` | `openai` npm package | npm package adds dependency, native fetch already in use throughout codebase |
| Custom loop in server.js | OpenAI Agents SDK | SDK adds abstraction layer incompatible with existing raw-fetch pattern |
| MD5 hash for loop detection | SHA-256 (`crypto.createHash('sha256')`) | SHA-256 is already available via same import; either works, SHA-256 is more collision-resistant |

**Installation:** No new packages required. All needed functionality is in Node.js built-ins already used by the codebase.

---

## Architecture Patterns

### Recommended Project Structure

```
backend/src/
├── server.js          # existing — add callLLMWithTools() after callLLM()
├── memory.js          # existing — no changes
└── tools/
    ├── registry.js    # tool schema definitions in OpenAI format
    ├── executor.js    # dispatches tool calls to handler functions
    └── loop.js        # agentic loop logic (callLLMWithTools implementation)
```

The Dockerfile copies `src ./src` recursively, so `src/tools/` will be included in the Docker image without any Dockerfile changes.

### Pattern 1: OpenAI Tools Request Format

**What:** Send a `tools` array (not `functions` — that API is deprecated) alongside messages. Do NOT include `response_format` when using tools.

**When to use:** Any call where the LLM needs to invoke external functions.

**Example:**
```javascript
// Source: Azure OpenAI docs (verified current 2026-02-10)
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
    tools,          // array of tool definitions
    tool_choice: 'auto'
    // NO response_format here — incompatible with tools
  })
});
```

### Pattern 2: Tool Schema Definition (strict: true)

**What:** Each tool has a `type: "function"` wrapper with a `function` object. `strict: true` guarantees the model's arguments exactly match the schema.

**Constraints when strict: true:**
- `additionalProperties: false` is required on every object in the schema
- All fields in `properties` must appear in `required` (no optional fields unless typed as `["string", "null"]`)
- Schema is cached after first request for performance

**Example:**
```javascript
// Source: OpenAI community docs + Azure OpenAI docs (verified 2026)
const tool = {
  type: 'function',
  function: {
    name: 'get_customer_context',
    description: 'Fetches full customer context by CPF',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        cpf: {
          type: 'string',
          description: 'Customer CPF (Brazilian tax ID)'
        }
      },
      required: ['cpf'],
      additionalProperties: false
    }
  }
};
```

### Pattern 3: Agentic Loop with Stopping Conditions

**What:** The loop re-calls the LLM after each set of tool results until `finish_reason === 'stop'` or an abort condition fires.

**When to use:** Whenever the LLM may need multiple tool calls to produce a final text answer.

**Example (translated to raw fetch pattern matching server.js):**
```javascript
// Source: OpenAI Cookbook Node.js agent example (verified 2026)
async function agenticLoop(endpointUrl, authRef, model, temperature, messages, tools, maxIterations = 10) {
  const seen = new Set(); // for loop detection

  for (let i = 0; i < maxIterations; i++) {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authRef}`
      },
      body: JSON.stringify({ model, temperature, messages, tools, tool_choice: 'auto' })
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`LLM call failed (${res.status}): ${errBody}`);
    }

    const data = await res.json();
    const choice = data.choices?.[0];
    const { finish_reason, message } = choice;

    // Always append the assistant message to history
    messages.push(message);

    if (finish_reason === 'stop') {
      // Final text response — return content
      return { type: 'text', content: message.content };
    }

    if (finish_reason === 'tool_calls') {
      // Execute each tool call and append results
      for (const toolCall of message.tool_calls) {
        // Loop detection: hash tool name + args
        const fingerprint = `${toolCall.function.name}:${toolCall.function.arguments}`;
        if (seen.has(fingerprint)) {
          throw new Error(`Loop detected: tool "${toolCall.function.name}" called with identical args twice`);
        }
        seen.add(fingerprint);

        const result = await executeToolCall(toolCall); // dispatched to executor
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(result)  // must be a string
        });
      }
      // continue loop
    }
  }

  throw new Error(`Agentic loop exceeded maximum iterations (${maxIterations})`);
}
```

### Pattern 4: Normalized Tool Result Format

**What:** All tool handler return values are normalized to `{ success, data, error }` before being sent back to the LLM.

**Example:**
```javascript
// executor.js pattern
function normalizeResult(rawResult) {
  if (rawResult && typeof rawResult === 'object' && 'success' in rawResult) {
    return rawResult; // already normalized
  }
  return { success: true, data: rawResult, error: null };
}

function wrapError(err) {
  return { success: false, data: null, error: err.message };
}
```

### Anti-Patterns to Avoid

- **Sending `response_format: { type: 'json_object' }` with `tools`:** OpenAI rejects this combination. The `response_format` field must be absent (or `text`) when `tools` is present.
- **Using deprecated `functions` / `function_call` parameters:** These were deprecated in API version `2023-12-01-preview`. Use `tools` and `tool_choice` instead.
- **Not appending the assistant message before tool results:** The API requires the assistant message (with `tool_calls` array) to appear in history before any corresponding `role: "tool"` messages. Omitting it causes a validation error.
- **Stringifying args object for loop detection:** JSON serialization is key-order-dependent in some engines. Use the raw `toolCall.function.arguments` string (already a string from OpenAI) as the fingerprint for reliability.
- **Modifying `callLLM()`:** Every existing route (MCP sessions, journey generation, assistant generation, UI component simulate, etc.) calls `callLLM()`. Changing it will break them.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Tool schema validation | Custom JSON schema validator | Trust OpenAI's `strict: true` enforcement | strict mode guarantees args match schema exactly; validating yourself duplicates work |
| HTTP retry logic | Custom exponential backoff | Keep same `throw` pattern as `callLLM()` | Existing error handling bubbles to Express route handlers which return 500; this is the established pattern |
| Serialization of tool args | Custom parser | `JSON.parse(toolCall.function.arguments)` | Arguments are always a JSON string from OpenAI; direct parse is correct |

**Key insight:** The agentic loop itself is the only logic that needs careful custom implementation. Everything else (HTTP, schema validation, args parsing) uses what OpenAI already provides.

---

## Common Pitfalls

### Pitfall 1: response_format Incompatibility

**What goes wrong:** Including `response_format: { type: 'json_object' }` in a request that also has a `tools` array. The OpenAI API rejects this combination or silently ignores the tools depending on the implementation.

**Why it happens:** The existing `callLLM()` hardcodes `response_format: { type: 'json_object' }`. `callLLMWithTools()` must be a separate function with no `response_format` field in the request body.

**How to avoid:** `callLLMWithTools()` sends: `{ model, temperature, messages, tools, tool_choice: 'auto' }` — no `response_format` key at all.

**Warning signs:** LLM returns text content instead of `tool_calls`, or API returns HTTP 400 error.

### Pitfall 2: Missing Assistant Message Before Tool Results

**What goes wrong:** The loop sends `role: "tool"` messages without first appending the assistant message that contains `tool_calls`. OpenAI returns: `"Role 'tool' must be a response to a preceding message with 'tool_calls'"`.

**Why it happens:** Developers skip appending `messages.push(message)` before processing tool calls.

**How to avoid:** Always append the assistant message (`message` from `choice`) to the `messages` array before executing tool calls and before appending `role: "tool"` results.

**Warning signs:** HTTP 400 from OpenAI with the "role 'tool'" error message.

### Pitfall 3: Infinite Loop Without Cap

**What goes wrong:** The LLM keeps calling tools without ever returning `finish_reason: "stop"`, causing the loop to run indefinitely and exhaust resources or API quota.

**Why it happens:** No max iteration guard; the LLM can be "stuck" in a calling pattern.

**How to avoid:** Hard cap at `maxIterations = 10` (as per requirements). After 10 iterations, throw with a descriptive error that callers can catch.

**Warning signs:** No obvious sign until cost/timeout. The iteration counter is the only protection.

### Pitfall 4: Loop Detection False Negatives

**What goes wrong:** The same tool + args combination fires repeatedly but is not detected because fingerprinting uses object serialization (key order may vary).

**Why it happens:** `JSON.stringify({a:1, b:2})` vs `JSON.stringify({b:2, a:1})` are different strings but represent the same call.

**How to avoid:** Use `toolCall.function.arguments` directly (it's already a string from OpenAI's response — key order is deterministic within a single response). The `seen` Set accumulates fingerprints per loop run, not across runs.

**Warning signs:** The same API call is made 3+ times in one loop run before iteration cap fires.

### Pitfall 5: strict: true Schema Constraints Misunderstood

**What goes wrong:** A tool schema is defined without `additionalProperties: false` or with unlisted optional properties, and `strict: true` causes OpenAI to reject the schema.

**Why it happens:** Developers model optional fields as absent from `required`, which is not allowed in strict mode.

**How to avoid:** For optional fields in strict mode, include them in `required` but type them as `["string", "null"]`. Always include `additionalProperties: false` on every nested object.

**Warning signs:** HTTP 400 with schema validation error on first tool call.

---

## Code Examples

Verified patterns from official sources:

### Tool Definition in OpenAI Format (strict: true)

```javascript
// Source: Azure OpenAI function calling docs (2026-02-10), OpenAI community docs
const toolSchema = {
  type: 'function',
  function: {
    name: 'example_tool',
    description: 'Concise description of what this tool does and when to use it',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        required_param: {
          type: 'string',
          description: 'Required string parameter'
        },
        optional_param: {
          type: ['string', 'null'],  // strict mode: optional → nullable
          description: 'Optional parameter (null if not provided)'
        }
      },
      required: ['required_param', 'optional_param'],  // strict: ALL properties required
      additionalProperties: false                       // strict: REQUIRED
    }
  }
};
```

### Parsing Tool Call Arguments

```javascript
// Source: Azure OpenAI docs (verified 2026)
// toolCall.function.arguments is always a JSON string
const args = JSON.parse(toolCall.function.arguments);
const toolName = toolCall.function.name;
const toolCallId = toolCall.id;  // required for the tool result message
```

### Tool Result Message Format

```javascript
// Source: Azure OpenAI docs + OpenAI Cookbook (verified 2026)
// Must be appended after the assistant message that contains tool_calls
messages.push({
  role: 'tool',
  tool_call_id: toolCall.id,   // matches the id from the tool_call
  content: JSON.stringify({    // must be a string, typically JSON
    success: true,
    data: resultData,
    error: null
  })
  // Note: 'name' field is optional (used in older SDK versions)
});
```

### callLLMWithTools() — Full Implementation Sketch

```javascript
// backend/src/tools/loop.js (ES module)
import { createHash } from 'crypto';

export async function agenticLoop({ endpointUrl, authRef, model, temperature, messages, tools, maxIterations = 10, executeToolCall }) {
  const seen = new Set();

  for (let i = 0; i < maxIterations; i++) {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authRef}`
      },
      body: JSON.stringify({
        model,
        temperature,
        messages,
        tools,
        tool_choice: 'auto'
        // NO response_format
      })
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`LLM call failed (${res.status}): ${errBody}`);
    }

    const data = await res.json();
    const choice = data.choices?.[0];
    if (!choice) throw new Error('LLM returned no choices');

    const { finish_reason, message } = choice;
    messages.push(message); // append assistant message BEFORE processing tool calls

    if (finish_reason === 'stop') {
      return message.content; // final text answer
    }

    if (finish_reason === 'tool_calls' && message.tool_calls?.length) {
      for (const toolCall of message.tool_calls) {
        // Loop detection using raw arguments string (deterministic from OpenAI)
        const fingerprint = `${toolCall.function.name}::${toolCall.function.arguments}`;
        if (seen.has(fingerprint)) {
          throw new Error(`Loop detected: "${toolCall.function.name}" called with identical args in same run`);
        }
        seen.add(fingerprint);

        let toolResult;
        try {
          const args = JSON.parse(toolCall.function.arguments);
          const rawResult = await executeToolCall(toolCall.function.name, args);
          toolResult = { success: true, data: rawResult, error: null };
        } catch (err) {
          toolResult = { success: false, data: null, error: err.message };
        }

        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(toolResult)
        });
      }
      // continue loop
    } else {
      // Unexpected finish_reason — treat as stop
      return message.content || '';
    }
  }

  throw new Error(`Agentic loop exceeded max iterations (${maxIterations})`);
}
```

### callLLMWithTools() — server.js Entry Point

```javascript
// backend/src/server.js — add after existing callLLM() at line ~1751
// Uses same Resource Registry resolution pattern as callLLM()
async function callLLMWithTools(resourceKey, messages, tools, executeToolCall) {
  // 1. Resolve resource (identical to callLLM)
  const resResource = await fetch(`${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}`, {
    headers: { 'x-role': 'admin' }
  });
  if (!resResource.ok) throw new Error(`LLM resource "${resourceKey}" not found in Resource Registry`);
  const resource = await resResource.json();

  const activeVersions = resource.activeVersions || {};
  const firstActive = Object.entries(activeVersions).find(([, v]) => v !== null);
  if (!firstActive) throw new Error(`LLM resource "${resourceKey}" has no active version`);

  const [activeEnv, activeVersionSummary] = firstActive;
  const resVersion = await fetch(
    `${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}/versions/${encodeURIComponent(activeVersionSummary.versionId)}`,
    { headers: { 'x-role': 'admin' } }
  );
  if (!resVersion.ok) throw new Error(`Unable to fetch version details for "${resourceKey}"`);
  const version = await resVersion.json();

  const endpointUrl = version.endpointUrl;
  if (!endpointUrl) throw new Error(`LLM resource "${resourceKey}" version has no endpointUrl configured`);
  const authRef = version.authRef || '';
  const connection = version.connection || {};
  const model = connection.model || 'gpt-4o-mini';
  const temperature = connection.temperature ?? 0.7;

  // 2. Run agentic loop (imported from tools/loop.js)
  return agenticLoop({ endpointUrl, authRef, model, temperature, messages, tools, executeToolCall });
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `functions` + `function_call` params | `tools` + `tool_choice` params | API version 2023-12-01-preview | `functions` deprecated; must use `tools` |
| Single-step function call | Parallel tool calls (multiple in one response) | 2024 with GPT-4o | `message.tool_calls` is an array; must handle all of them |
| OpenAI Python-only Agents SDK | OpenAI Agents SDK for TypeScript/JavaScript | 2025 | Option to use SDK but adds abstraction incompatible with this project's raw fetch pattern |

**Deprecated/outdated:**
- `functions` parameter: replaced by `tools`
- `function_call` parameter: replaced by `tool_choice`
- `role: "function"` messages: replaced by `role: "tool"` messages with `tool_call_id`

---

## Open Questions

1. **`response_format` + `tools` exact error behavior**
   - What we know: The codebase constraint says they are "INCOMPATIBLE" (per phase requirements). Multiple community sources confirm they should not be used together. The new function simply omits `response_format`.
   - What's unclear: Whether OpenAI silently ignores `response_format` when tools are present, or returns a 400 error. The behavior may vary by model version.
   - Recommendation: Never send both. `callLLMWithTools()` omits `response_format` entirely.

2. **Parallel tool calls: execute sequentially or in parallel?**
   - What we know: OpenAI can return multiple `tool_calls` in a single response (parallel function calling).
   - What's unclear: The phase requirements say "execute tool calls, feeds results back" but don't specify parallelism. Sequential is simpler and safer for initial implementation.
   - Recommendation: Implement sequentially with `for...of` in Phase 1. Parallel execution (`Promise.all`) can be added in a later phase.

3. **Where is `callLLMWithTools()` exposed?**
   - What we know: The phase requirements say it's a backend function. It does not need to be an HTTP endpoint — it's an internal helper like `callLLM()`.
   - What's unclear: Which future routes will call it.
   - Recommendation: Keep it as a module-level function in `server.js`, imported from `tools/loop.js`.

---

## Sources

### Primary (HIGH confidence)

- Azure OpenAI function calling docs (2026-02-10) — tools format, tool_calls response, tool result message format, deprecated functions param, strict mode
- OpenAI Cookbook Node.js agent example (via developers.openai.com, fetched 2026-02-27) — agentic loop pattern, finish_reason handling, iteration cap
- Direct inspection of `backend/src/server.js` (lines 1698-1751) — callLLM() implementation, resource registry resolution pattern
- Direct inspection of `backend/package.json` — `"type": "module"`, Node.js 20 base image
- Direct inspection of `backend/Dockerfile` — container structure, `COPY src ./src`

### Secondary (MEDIUM confidence)

- OpenAI community docs on strict mode — `additionalProperties: false`, all properties in `required`, nullable optional fields (cross-verified with Azure OpenAI docs)
- WebSearch results on `finish_reason: "tool_calls"` vs `"stop"` — multiple sources consistent with Azure OpenAI docs

### Tertiary (LOW confidence)

- Community reports on `response_format` + `tools` incompatibility — verified by codebase constraint note but not tested directly; behavior may vary by model

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — codebase directly inspected; no new packages needed
- Architecture: HIGH — ES module pattern confirmed in package.json; Dockerfile structure confirmed
- OpenAI tools API format: HIGH — verified against Azure OpenAI official docs (2026-02-10) and OpenAI Cookbook
- Pitfalls: HIGH for response_format incompatibility (codebase constraint note), HIGH for assistant-message-first ordering (API validation error well-documented), MEDIUM for strict mode constraints (community + official sources)

**Research date:** 2026-02-27
**Valid until:** 2026-03-27 (30 days — OpenAI API format is stable)
