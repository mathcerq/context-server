/**
 * tools/handlers/get_session_context.js
 *
 * Returns the current session state from the mcp_sessions table, including
 * journey position, customer CPF, context memory, and timestamps.
 *
 * This is the primary tool for the LLM to understand "where we are" in a
 * conversation — which journey, which stage, what context has been accumulated.
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

/**
 * Query current session state from the database.
 *
 * @param {Object} args    - Tool arguments (none required for this tool)
 * @param {Object} context - Runtime context
 * @param {import('pg').Pool} context.pool      - PostgreSQL connection pool
 * @param {string}           context.sessionId  - Active session ID
 * @param {string}           context.appId      - MCP app UUID
 * @returns {Promise<Object>} Session state with journey, stage, context, and metadata
 */
export async function getSessionContext(args, context) {
  const { pool, sessionId, appId } = context;

  const result = await pool.query(
    'SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2',
    [sessionId, appId]
  );

  if (!result.rows.length) {
    throw new Error(`Session not found: ${sessionId} (app: ${appId})`);
  }

  const session = result.rows[0];

  return {
    session_id: session.id,
    app_id: session.app_id,
    status: session.status,
    customer_cpf: session.customer_cpf || null,
    current_journey_id: session.current_journey_id || null,
    current_stage_key: session.current_stage_key || null,
    journey_code: session.journey_code || null,
    context: session.context_json || {},
    channel: session.channel || null,
    created_at: session.created_at,
    updated_at: session.updated_at
  };
}
