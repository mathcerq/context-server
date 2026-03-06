/**
 * tools/handlers/start_journey.js
 *
 * Starts a journey in the current session by resolving it via journey-designer
 * and persisting the initial stage to mcp_sessions.
 *
 * Differs from advance_stage: this tool sets the journey from scratch (or
 * switches to a new one), while advance_stage navigates within an already-active
 * journey.
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

/**
 * Start (or switch to) a journey in the current session.
 *
 * @param {Object} args
 * @param {string} args.journey_id - UUID of the journey to start
 * @param {Object} context         - Runtime context
 * @returns {Promise<Object>} Resolved journey with initial stage and capabilities
 */
export async function startJourney(args, context) {
  const { services, pool, sessionId, appId, domainCode, channel } = context;

  // 1. Load session
  const sessionResult = await pool.query(
    'SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2',
    [sessionId, appId]
  );

  if (!sessionResult.rows.length) {
    throw new Error(`Session not found: ${sessionId} (app: ${appId})`);
  }

  const session = sessionResult.rows[0];

  // 2. Fetch journey details from journey-designer
  const journeyRes = await fetch(
    `${services.journey}/api/journeys/${encodeURIComponent(args.journey_id)}`,
    {
      headers: {
        'x-role': context.userRole || 'operator',
        'x-actor-id': context.userId || 'mcp-tool'
      },
      signal: AbortSignal.timeout(10000)
    }
  );

  if (!journeyRes.ok) {
    const errBody = await journeyRes.json().catch(() => ({}));
    throw new Error(`Failed to fetch journey: ${errBody.message || journeyRes.status}`);
  }

  const journey = await journeyRes.json();

  // 3. Resolve the first stage via journey-designer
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
      journeyId: args.journey_id,
      context: {
        cpf: session.customer_cpf,
        ...(session.context_json || {})
      }
    }),
    signal: AbortSignal.timeout(10000)
  });

  if (!resolveRes.ok) {
    const errBody = await resolveRes.json().catch(() => ({}));
    throw new Error(`Journey resolve failed: ${errBody.message || resolveRes.status}`);
  }

  const resolved = await resolveRes.json();

  // 4. Persist journey and initial stage to session
  const stageKey = resolved.stage?.stageKey || 'START';
  const journeyCode = resolved.journey?.journeyCode || resolved.journey?.code || journey.code || null;

  await pool.query(
    `UPDATE mcp_sessions
     SET current_journey_id = $2, journey_code = $3, current_stage_key = $4, updated_at = NOW()
     WHERE id = $1`,
    [sessionId, args.journey_id, journeyCode, stageKey]
  );

  return {
    journey: {
      id: args.journey_id,
      name: journey.name || resolved.journey?.name,
      code: journeyCode,
      description: journey.description || null
    },
    initial_stage: resolved.stage || null,
    capabilities: resolved.executionBlueprint?.steps || [],
    transitions: resolved.executionBlueprint?.transitionCandidates || []
  };
}
