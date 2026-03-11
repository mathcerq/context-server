/**
 * tools/handlers/execute_capability.js
 *
 * Executes a capability via the capability-registry POST /execute endpoint.
 * Includes:
 *   1. Fuzzy key resolution (LLM invents names → match to real capability)
 *   2. Input field remapping (LLM sends "cpf" → schema expects "idOrCpf")
 */

const SENSITIVE_FIELDS = ['cpf', 'idOrCpf', 'password', 'token', 'secret', 'card', 'cvv', 'pin', 'cnpj'];

/**
 * Redacts sensitive fields from an object before logging.
 * Prevents PII (CPF, passwords, tokens, etc.) from appearing in server logs.
 */
function redactSensitive(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const result = { ...obj };
  for (const key of Object.keys(result)) {
    if (SENSITIVE_FIELDS.some(f => key.toLowerCase().includes(f.toLowerCase()))) {
      result[key] = '[REDACTED]';
    } else if (typeof result[key] === 'object' && result[key] !== null && !Array.isArray(result[key])) {
      result[key] = redactSensitive(result[key]);
    }
  }
  return result;
}

export async function executeCapability(args, context) {
  const { services, sessionId, pool, domainCode } = context;

  let inputJson;
  try {
    inputJson = JSON.parse(args.input_json);
  } catch {
    throw new Error(`input_json is not valid JSON: ${args.input_json}`);
  }

  let capabilityKey = args.capability_key;

  // ── Step 1: Resolve capability_key (fuzzy match if needed) ──
  if (pool) {
    try {
      // Check if exact key exists
      const exactCheck = await pool.query(
        `SELECT capability_key FROM capabilities WHERE capability_key = $1`,
        [capabilityKey]
      );

      if (!exactCheck.rowCount) {
        // Fuzzy match: find best matching capability
        console.log(`[execute_capability] Key "${capabilityKey}" not found, fuzzy matching...`);
        const domainFilter = domainCode ? 'AND domain = $1' : '';
        const params = domainCode ? [domainCode] : [];
        const allCaps = await pool.query(
          `SELECT capability_key, display_name FROM capabilities WHERE status = 'ACTIVE' ${domainFilter}`,
          params
        );

        // Build search terms from capability key + input field names for better matching
        const keyTerms = capabilityKey.replace(/[-_.]/g, ' ').split(/\s+/).filter(t => t.length > 2);
        const inputFieldTerms = Object.keys(inputJson).flatMap(k => k.replace(/[-_.]/g, ' ').split(/\s+/).filter(t => t.length > 2));
        const searchTerms = [...new Set([...keyTerms, ...inputFieldTerms])];

        let bestMatch = null;
        let bestScore = 0;

        for (const row of allCaps.rows) {
          let score = 0;
          const keyLower = row.capability_key.toLowerCase();
          const nameLower = (row.display_name || '').toLowerCase();
          for (const term of searchTerms) {
            const t = term.toLowerCase();
            if (keyLower.includes(t)) score += 2;
            if (nameLower.includes(t)) score += 1;
          }
          if (score > bestScore) { bestScore = score; bestMatch = row.capability_key; }
        }

        if (bestMatch && bestScore >= 3) {
          console.log(`[execute_capability] Fuzzy: "${capabilityKey}" → "${bestMatch}" (score: ${bestScore})`);
          capabilityKey = bestMatch;
        } else if (bestMatch) {
          console.log(`[execute_capability] Fuzzy: "${capabilityKey}" best="${bestMatch}" score=${bestScore} — below threshold, keeping original key`);
        }
      }
    } catch {}
  }

  // ── Step 2: Remap input fields to match schema ──
  if (pool) {
    try {
      const schemaResult = await pool.query(
        `SELECT cv.input_schema_json FROM capabilities c
         JOIN capability_versions cv ON cv.capability_id = c.capability_id
         LEFT JOIN capability_active_version cav
           ON cav.capability_id = c.capability_id
           AND cav.capability_version_id = cv.capability_version_id
         WHERE c.capability_key = $1
         ORDER BY cav.activated_at DESC NULLS LAST, cv.created_at DESC LIMIT 1`,
        [capabilityKey]
      );

      if (schemaResult.rows.length > 0) {
        const schema = schemaResult.rows[0].input_schema_json;
        const required = schema?.required || [];
        const inputKeys = Object.keys(inputJson);

        for (const reqField of required) {
          if (inputJson[reqField] !== undefined) continue;

          // Try to fill the missing required field from LLM's input
          const lowerReq = reqField.toLowerCase();
          for (const inputKey of inputKeys) {
            const lowerInput = inputKey.toLowerCase();
            if (lowerReq.includes(lowerInput) || lowerInput.includes(lowerReq)) {
              console.log(`[execute_capability] Input remap: "${inputKey}" → "${reqField}"`);
              inputJson[reqField] = inputJson[inputKey];
              break;
            }
          }

          // Last resort: if still missing and there's only one input value, use it
          if (inputJson[reqField] === undefined && inputKeys.length === 1) {
            console.log(`[execute_capability] Input remap (single value): "${inputKeys[0]}" → "${reqField}"`);
            inputJson[reqField] = inputJson[inputKeys[0]];
          }
        }
      }
    } catch (remapErr) {
      console.error(`[execute_capability] Input remap error:`, remapErr.message);
    }
  }

  // ── Step 3: Execute ──
  console.log(`[execute_capability] Executing: ${capabilityKey}`, JSON.stringify(redactSensitive(inputJson)));

  const res = await fetch(`${services.registry}/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-role': context.userRole || 'operator',
      'x-actor-id': context.userId || 'mcp-tool'
    },
    body: JSON.stringify({
      capability_key: capabilityKey,
      invocation_source: 'mcp-tool',
      correlation_id: sessionId,
      input_json: inputJson,
      requested_by: 'mcp-app-v2'
    }),
    signal: AbortSignal.timeout(15000)
  });

  const data = await res.json();

  // For downstream errors (e.g. 404 Customer not found), return the output
  // to the LLM so it can interpret and respond naturally instead of crashing
  if (!res.ok) {
    const downstreamBody = data.output_json?.body;
    const downstreamStatus = data.output_json?.httpStatus;

    // If we have a meaningful downstream response, let the LLM handle it
    if (downstreamBody && downstreamStatus) {
      return {
        execution_id: data.execution_id,
        capability_key: capabilityKey,
        status: 'FAILED',
        duration_ms: data.duration_ms,
        error: downstreamBody.message || data.error_message || 'Downstream error',
        http_status: downstreamStatus,
        output: downstreamBody
      };
    }

    throw new Error(
      `Capability execution failed: ${data.error_message || data.message || res.status}`
    );
  }

  return {
    execution_id: data.execution_id,
    capability_key: capabilityKey,
    status: data.status,
    duration_ms: data.duration_ms,
    output: data.output_json
  };
}
