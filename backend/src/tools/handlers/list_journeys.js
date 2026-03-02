/**
 * tools/handlers/list_journeys.js
 *
 * Lists available journeys for the current app domain by querying the
 * journey-designer service.
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

/**
 * Fetch journey list from journey-designer for the current domain.
 *
 * @param {Object} args    - Tool arguments (none required for this tool)
 * @param {Object} context - Runtime context
 * @param {Object} context.services              - Microservice base URLs
 * @param {string} context.services.journey      - Base URL for journey-designer
 * @param {string} context.domainCode            - Domain code to filter journeys by
 * @returns {Promise<Object>} Object with journeys array
 */
export async function listJourneys(args, context) {
  const { services, domainCode } = context;

  const url = `${services.journey}/api/journeys?domain=${encodeURIComponent(domainCode)}`;

  const response = await fetch(url, {
    headers: {
      'x-role': context.userRole || 'operator',
      'x-actor-id': context.userId || 'mcp-tool'
    },
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(
      `list_journeys: journey-designer responded ${response.status} ${response.statusText}${text ? ` — ${text}` : ''}`
    );
  }

  const data = await response.json();

  return { journeys: data.items };
}
