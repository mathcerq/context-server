/**
 * tools/handlers/get_journey.js
 *
 * Returns full journey graph for a given journey ID via 3 sequential HTTP
 * calls to journey-designer:
 *   1. GET /api/journeys/:id          — journey metadata
 *   2. GET /api/journeys/:id/versions — find the ACTIVE version (or first)
 *   3. GET /api/journeys/:id/versions/:versionId — full graph_json
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

/**
 * Shared fetch helper with admin headers and 10s timeout.
 *
 * @param {string} url
 * @returns {Promise<any>} Parsed JSON body
 */
async function fetchJourney(url, headers) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(
      `get_journey: request to ${url} failed with ${response.status} ${response.statusText}${text ? ` — ${text}` : ''}`
    );
  }

  return response.json();
}

/**
 * Fetch full journey graph (metadata + stages + transitions) for a journey ID.
 *
 * @param {Object} args
 * @param {string} args.journey_id - UUID of the journey to inspect
 * @param {Object} context         - Runtime context
 * @param {Object} context.services          - Microservice base URLs
 * @param {string} context.services.journey  - Base URL for journey-designer
 * @returns {Promise<Object>} Journey with stages, transitions, and start_stage_key
 */
export async function getJourney(args, context) {
  const { services } = context;
  const base = services.journey;
  const { journey_id } = args;

  const headers = {
    'x-role': context.userRole || 'operator',
    'x-actor-id': context.userId || 'mcp-tool'
  };

  // Call 1: journey metadata
  const journey = await fetchJourney(`${base}/api/journeys/${journey_id}`, headers);

  // Call 2: versions list — find the ACTIVE version or fall back to first
  const versionsData = await fetchJourney(`${base}/api/journeys/${journey_id}/versions`, headers);
  const versions = versionsData.items ?? versionsData;

  if (!versions || !versions.length) {
    throw new Error(`get_journey: no versions found for journey ${journey_id}`);
  }

  const activeVersion =
    versions.find(v => v.status === 'ACTIVE') || versions[0];

  // Call 3: full graph for the active version
  const versionDetail = await fetchJourney(
    `${base}/api/journeys/${journey_id}/versions/${activeVersion.id}`, headers
  );

  // graph_json may be a string or already parsed
  let graph = versionDetail.graph_json;
  if (typeof graph === 'string') {
    graph = JSON.parse(graph);
  }

  return {
    journey: {
      id: journey.id,
      name: journey.name,
      domain: journey.domain,
      product_key: journey.product_key,
      description: journey.description
    },
    stages: graph.stages,
    transitions: graph.transitions,
    start_stage_key: graph.startStageKey
  };
}
