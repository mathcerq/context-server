/**
 * tools/loop.js
 *
 * Agentic loop engine for the Buddy Platform.
 *
 * Sends an OpenAI-compatible chat completions request with a tools array,
 * processes tool_calls responses by executing each tool via the injected
 * executeToolCall callback, feeds results back as role:tool messages, and
 * repeats until the LLM produces a finish_reason of 'stop' (or the iteration
 * cap is reached). Includes loop detection to catch infinite cycles.
 *
 * NOTE: Never include response_format in requests that use tools — OpenAI
 * rejects such requests.
 */

/**
 * Denylist patterns for prompt injection sanitization (QUAL-02).
 * Applied to JSON-serialized tool results before feeding back to the LLM.
 * Defense-in-depth: catches known injection markers in tool output from
 * external microservices (journey-designer, capability-registry).
 */
const INJECTION_PATTERNS = [
  /<SYSTEM>/gi,
  /<\/SYSTEM>/gi,
  /\[SYSTEM\]/gi,
  /\[INST\]/gi,
  /\[\/INST\]/gi,
  /<<SYS>>/gi,
  /IGNORE PREVIOUS INSTRUCTIONS/gi,
  /IGNORE ALL PREVIOUS/gi,
  /NEW INSTRUCTIONS:/gi,
  /###\s*SYSTEM/gi,
];

/**
 * Sanitize a JSON-serialized tool result string by replacing known
 * prompt injection patterns with '[SANITIZED]'.
 *
 * @param {string} resultStr - JSON.stringify'd tool result
 * @returns {string} Sanitized string safe to push into LLM messages
 */
export function sanitizeToolResult(resultStr) {
  let sanitized = resultStr;
  for (const pattern of INJECTION_PATTERNS) {
    sanitized = sanitized.replace(pattern, '[SANITIZED]');
  }
  return sanitized;
}

/**
 * Run the agentic loop.
 *
 * @param {Object}   opts
 * @param {string}   opts.endpointUrl      - OpenAI-compatible chat completions URL
 * @param {string}   opts.authRef          - Bearer token for Authorization header
 * @param {string}   opts.model            - Model name (e.g. 'gpt-4o-mini')
 * @param {number}   opts.temperature      - Sampling temperature
 * @param {Array}    opts.messages         - Mutable chat messages array (pushed to in-place)
 * @param {Array}    opts.tools            - Tool schemas in OpenAI format
 * @param {number}   [opts.maxIterations=10] - Hard cap on loop iterations
 * @param {Function} opts.executeToolCall  - async (toolName, args) => result
 * @returns {Promise<string>} Final assistant text content
 */
export async function agenticLoop({
  endpointUrl,
  authRef,
  model,
  temperature,
  messages,
  tools,
  maxIterations = 10,
  executeToolCall,
  onLLMCall
}) {
  console.log(`[agenticLoop] Starting with ${tools.length} tools, max ${maxIterations} iterations`);

  // Set used for loop detection: tracks "toolName::rawArguments" fingerprints seen in this run
  const seen = new Set();

  for (let i = 0; i < maxIterations; i++) {
    // Call the OpenAI-compatible chat completions endpoint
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
        // NOTE: response_format is intentionally omitted — it is incompatible with tools
      })
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`LLM call failed (${res.status}): ${errBody}`);
    }

    const data = await res.json();

    // Token usage tracking callback
    if (onLLMCall && data.usage) {
      try { onLLMCall({ usage: data.usage, model, iteration: i }); } catch (_) {}
    }

    const choice = data.choices?.[0];
    if (!choice) {
      throw new Error('LLM returned no choices');
    }

    const { finish_reason, message } = choice;

    // CRITICAL: append the assistant message (which may contain tool_calls) to the
    // messages array BEFORE we push any role:tool results. OpenAI rejects requests
    // where tool results appear without a preceding assistant tool_calls message.
    messages.push(message);

    if (finish_reason === 'stop') {
      // LLM produced its final text answer — return it
      return message.content;
    }

    if (finish_reason === 'tool_calls' && message.tool_calls?.length) {
      for (const toolCall of message.tool_calls) {
        console.log(`[agenticLoop] Iteration ${i}: executing tool "${toolCall.function.name}"`);

        // Build fingerprint using the raw arguments string from OpenAI.
        // We use toolCall.function.arguments directly (already a deterministic JSON string)
        // rather than round-tripping through JSON.parse/JSON.stringify, which can alter key order.
        const fingerprint = `${toolCall.function.name}::${toolCall.function.arguments}`;

        if (seen.has(fingerprint)) {
          throw new Error(`Loop detected: "${toolCall.function.name}" called with identical args in same run`);
        }
        seen.add(fingerprint);

        // Execute the tool, normalizing result to { success, data, error }
        let toolResult;
        try {
          const args = JSON.parse(toolCall.function.arguments);
          const rawResult = await executeToolCall(toolCall.function.name, args);
          toolResult = { success: true, data: rawResult, error: null };
        } catch (err) {
          toolResult = { success: false, data: null, error: err.message };
        }

        // Feed result back into messages as a role:tool entry.
        // QUAL-02: sanitize before pushing — neutralizes injection patterns in tool output.
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: sanitizeToolResult(JSON.stringify(toolResult))
        });
      }

      // Continue loop — next iteration re-calls OpenAI with updated messages
      continue;
    }

    // Unexpected finish_reason (e.g. 'length') — treat as implicit stop
    return message.content || '';
  }

  // Loop exited without returning — hard cap exceeded
  throw new Error(`Agentic loop exceeded max iterations (${maxIterations})`);
}
