/**
 * tools/handlers/get_app_context.js
 *
 * Returns the current MCP App configuration from the mcp_apps table.
 * Uses the pool and appId injected via context.
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

/**
 * Fetch the current MCP app record and return its configuration fields.
 *
 * @param {Object} args    - Tool arguments (none required for this tool)
 * @param {Object} context - Runtime context
 * @param {import('pg').Pool} context.pool  - PostgreSQL connection pool
 * @param {string}           context.appId  - UUID of the current MCP app
 * @returns {Promise<Object>} App configuration object
 */
export async function getAppContext(args, context) {
  const { pool, appId } = context;

  const result = await pool.query(
    'SELECT * FROM mcp_apps WHERE id = $1',
    [appId]
  );

  if (!result.rows.length) {
    throw new Error(`MCP app not found: ${appId}`);
  }

  const app = result.rows[0];

  return {
    app_id: app.id,
    name: app.name,
    description: app.description,
    domain: app.domain,
    product_key: app.product_key,
    default_domain_code: app.default_domain_code,
    config: app.config_json,
    status: app.status
  };
}
