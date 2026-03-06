/**
 * tools/handlers/summarize_session.js
 *
 * Generates a structured session summary (wrap-up) from conversational memory,
 * journey state, and capability execution history. The summary is persisted
 * in the session's context_json and can optionally close the session.
 *
 * Useful for post-call wrap-up, supervisor review, and cross-session continuity.
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

/**
 * Summarize the current session and optionally close it.
 *
 * @param {Object} args
 * @param {string} args.summary       - LLM-generated summary text of the session
 * @param {string} args.outcome       - Session outcome: resolved, escalated, abandoned, pending
 * @param {string} args.close_session - "true" to mark session as COMPLETED
 * @param {Object} context            - Runtime context
 * @returns {Promise<Object>} Summary confirmation with session metadata
 */
export async function summarizeSession(args, context) {
  const { pool, sessionId, appId } = context;

  const VALID_OUTCOMES = ['resolved', 'escalated', 'abandoned', 'pending'];
  if (!VALID_OUTCOMES.includes(args.outcome)) {
    throw new Error(`Invalid outcome "${args.outcome}". Valid: ${VALID_OUTCOMES.join(', ')}`);
  }

  // 1. Load session
  const sessionResult = await pool.query(
    'SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2',
    [sessionId, appId]
  );

  if (!sessionResult.rows.length) {
    throw new Error(`Session not found: ${sessionId} (app: ${appId})`);
  }

  const session = sessionResult.rows[0];

  // 2. Gather stats from memory tables
  const [turnCount, stageCount, capCount] = await Promise.all([
    pool.query(
      'SELECT COUNT(*)::int AS cnt FROM memory_conversational WHERE session_id = $1',
      [sessionId]
    ).then(r => r.rows[0]?.cnt || 0).catch(() => 0),
    pool.query(
      'SELECT COUNT(*)::int AS cnt FROM memory_journey_state WHERE session_id = $1',
      [sessionId]
    ).then(r => r.rows[0]?.cnt || 0).catch(() => 0),
    pool.query(
      `SELECT COUNT(*)::int AS cnt FROM memory_operational_events
       WHERE session_id = $1 AND event_type = 'tool_call'`,
      [sessionId]
    ).then(r => r.rows[0]?.cnt || 0).catch(() => 0)
  ]);

  // 3. Build summary object
  const summaryData = {
    summary: args.summary,
    outcome: args.outcome,
    stats: {
      total_turns: turnCount,
      stages_visited: stageCount,
      capabilities_executed: capCount
    },
    journey_code: session.journey_code || null,
    customer_cpf: session.customer_cpf || null,
    summarized_at: new Date().toISOString()
  };

  // 4. Persist summary in context_json
  const existingContext = session.context_json || {};
  const updatedContext = {
    ...existingContext,
    _session_summary: summaryData
  };

  const shouldClose = args.close_session === 'true';
  const newStatus = shouldClose ? 'COMPLETED' : session.status;

  await pool.query(
    `UPDATE mcp_sessions
     SET context_json = $2, status = $3, updated_at = NOW()
     WHERE id = $1`,
    [sessionId, JSON.stringify(updatedContext), newStatus]
  );

  // 5. Log as operational event
  try {
    await pool.query(
      `INSERT INTO memory_operational_events (session_id, event_type, event_data)
       VALUES ($1, 'session_summary', $2)`,
      [sessionId, JSON.stringify(summaryData)]
    );
  } catch {} // Non-critical

  return {
    type: 'session_summary',
    session_id: sessionId,
    outcome: args.outcome,
    session_closed: shouldClose,
    summary: args.summary,
    stats: summaryData.stats
  };
}
