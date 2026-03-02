/**
 * tools/handlers/advance_stage.js
 *
 * Advances the session to a new journey stage by calling the journey-designer
 * POST /api/journey/resolve endpoint with stageHint, then persists the
 * resolved stage back to the mcp_sessions table.
 *
 * CRITICAL: The DB UPDATE after resolve is essential — without it,
 * get_session_context returns stale stage data on subsequent calls.
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

/**
 * Resolve and advance to a target journey stage.
 *
 * @param {Object} args
 * @param {string} args.target_stage_key - The stage key to navigate to
 * @param {Object} context               - Runtime context
 * @param {Object}          context.services          - Microservice base URLs
 * @param {string}          context.services.journey  - Base URL for journey-designer
 * @param {import('pg').Pool} context.pool             - PostgreSQL connection pool
 * @param {string}          context.sessionId         - Active session ID
 * @param {string}          context.appId             - MCP app UUID
 * @param {string}          context.domainCode        - Domain code (e.g. 'crm-v2')
 * @param {string}          context.channel           - Channel (e.g. 'web', 'whatsapp')
 * @param {string}          [context.productKey]      - Product key fallback
 * @returns {Promise<Object>} Resolved stage with capabilities and transitions
 */
export async function advanceStage(args, context) {
  const { services, pool, sessionId, appId, domainCode, channel } = context;

  // 1. Load current session for context data
  const sessionResult = await pool.query(
    'SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2',
    [sessionId, appId]
  );

  if (!sessionResult.rows.length) {
    throw new Error(`Session not found: ${sessionId} (app: ${appId})`);
  }

  const session = sessionResult.rows[0];

  // 2. Call journey-designer to resolve the target stage
  const resolveRes = await fetch(`${services.journey}/api/journey/resolve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-role': context.userRole || 'operator',
      'x-actor-id': context.userId || 'mcp-tool'
    },
    body: JSON.stringify({
      domain: domainCode,
      productKey: session.context_json?._last_product_key || context.productKey || 'ALL',
      actorRole: 'agent',
      channel,
      stageHint: args.target_stage_key,
      context: {
        cpf: session.customer_cpf,
        ...(session.context_json || {})
      }
    }),
    signal: AbortSignal.timeout(10000)
  });

  if (!resolveRes.ok) {
    const errBody = await resolveRes.json().catch(() => ({}));
    throw new Error(
      `Journey resolve failed: ${errBody.message || resolveRes.status}`
    );
  }

  const journeyResult = await resolveRes.json();

  // 3. CRITICAL — persist resolved stage to DB so get_session_context stays current
  const newStageKey = journeyResult.stage?.stageKey || args.target_stage_key;
  await pool.query(
    'UPDATE mcp_sessions SET current_stage_key = $2, current_journey_id = $3, journey_code = $4, updated_at = NOW() WHERE id = $1',
    [
      sessionId,
      newStageKey,
      journeyResult.journey?.id || session.current_journey_id,
      journeyResult.journey?.journeyCode || journeyResult.journey?.code || session.journey_code
    ]
  );

  return {
    stage: journeyResult.stage,
    capabilities: journeyResult.executionBlueprint?.steps || [],
    transitions: journeyResult.executionBlueprint?.transitionCandidates || []
  };
}
