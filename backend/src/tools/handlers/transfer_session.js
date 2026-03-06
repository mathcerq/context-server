/**
 * tools/handlers/transfer_session.js
 *
 * Transfers/escalates the current session to another operator, supervisor,
 * or a different MCP App. Persists transfer metadata, generates a context
 * handoff package, and marks the session status accordingly.
 *
 * Transfer types:
 * - "agent"      → Transfer to another human operator (same app)
 * - "supervisor"  → Escalate to supervisor
 * - "app"        → Transfer to a different MCP App (cross-app handoff)
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

/**
 * Transfer the session to another operator or MCP App.
 *
 * @param {Object} args
 * @param {string} args.transfer_type - "agent", "supervisor", or "app"
 * @param {string} args.reason        - Reason for transfer (shown to receiving party)
 * @param {string} args.target_info   - Target identifier (agent name, supervisor queue, or app ID)
 * @param {Object} context            - Runtime context
 * @returns {Promise<Object>} Transfer confirmation with handoff context
 */
export async function transferSession(args, context) {
  const { pool, sessionId, appId } = context;

  const VALID_TYPES = ['agent', 'supervisor', 'app'];
  if (!VALID_TYPES.includes(args.transfer_type)) {
    throw new Error(`Invalid transfer_type "${args.transfer_type}". Valid: ${VALID_TYPES.join(', ')}`);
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

  // 2. Build handoff context — a compact package for the receiving party
  let recentTurns = [];
  try {
    const turnsResult = await pool.query(
      `SELECT role, content, intent, journey_stage
       FROM memory_conversational
       WHERE session_id = $1
       ORDER BY turn_index DESC LIMIT 5`,
      [sessionId]
    );
    recentTurns = turnsResult.rows.reverse();
  } catch {} // Non-critical

  let capabilitiesExecuted = [];
  try {
    const capResult = await pool.query(
      `SELECT capabilities_executed, stage_key, stage_name
       FROM memory_journey_state
       WHERE session_id = $1
       ORDER BY created_at DESC LIMIT 3`,
      [sessionId]
    );
    capabilitiesExecuted = capResult.rows;
  } catch {} // Non-critical

  const handoffContext = {
    session_id: sessionId,
    customer_cpf: session.customer_cpf || null,
    journey_code: session.journey_code || null,
    current_stage: session.current_stage_key || null,
    channel: session.channel || 'web',
    recent_conversation: recentTurns,
    recent_capabilities: capabilitiesExecuted,
    accumulated_context: session.context_json || {},
    transfer_reason: args.reason,
    transferred_at: new Date().toISOString()
  };

  // 3. Persist transfer in context_json
  const existingContext = session.context_json || {};
  const transfers = existingContext._transfers || [];
  transfers.push({
    type: args.transfer_type,
    reason: args.reason,
    target: args.target_info,
    at: new Date().toISOString()
  });

  const updatedContext = {
    ...existingContext,
    _transfers: transfers,
    _last_transfer: {
      type: args.transfer_type,
      reason: args.reason,
      target: args.target_info,
      at: new Date().toISOString()
    }
  };

  await pool.query(
    `UPDATE mcp_sessions
     SET context_json = $2, updated_at = NOW()
     WHERE id = $1`,
    [sessionId, JSON.stringify(updatedContext)]
  );

  // 4. Log as operational event
  try {
    await pool.query(
      `INSERT INTO memory_operational_events (session_id, event_type, event_data)
       VALUES ($1, 'session_transfer', $2)`,
      [sessionId, JSON.stringify({
        transfer_type: args.transfer_type,
        reason: args.reason,
        target: args.target_info
      })]
    );
  } catch {} // Non-critical

  return {
    type: 'session_transfer',
    transfer_type: args.transfer_type,
    reason: args.reason,
    target: args.target_info,
    session_id: sessionId,
    handoff_context: handoffContext
  };
}
