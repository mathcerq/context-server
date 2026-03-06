/**
 * tools/handlers/render_ui_component.js
 *
 * Resolves and returns a UI component from the UIComponentRegistry based on
 * the current context (domain, journey, stage, capability). The LLM uses this
 * to send rich visual components to the operator's workspace.
 *
 * Supports two modes:
 * 1. Single-capability — capability_key is set, data_json is the output
 * 2. Composite — capability_key is "" (empty), data_json is a map of
 *    capability_key → output. Each section in the ui_contract references
 *    its data via the "data_source" field matching a key in the map.
 *
 * The resolver uses a scoring algorithm in the registry that picks the
 * best-matching active component version based on binding specificity.
 *
 * Errors propagate — executor.js does NOT catch them.
 * agenticLoop normalizes to { success: false, data: null, error: <msg> }.
 */

const VALID_LAYOUTS = ['stacked', 'split-horizontal', 'split-vertical', 'tabs', 'grid'];

/**
 * Resolve a UI component and return its schema + data for frontend rendering.
 *
 * @param {Object} args
 * @param {string} args.capability_key - Capability key (empty string for composite)
 * @param {string} args.data_json      - JSON string with data
 * @param {Object} context             - Runtime context
 * @returns {Promise<Object>} Resolved component with schema, contract, and data
 */
export async function renderUiComponent(args, context) {
  const { services, pool, sessionId, appId, domainCode } = context;

  // 1. Load session for journey/stage context
  const sessionResult = await pool.query(
    'SELECT current_journey_id, journey_code, current_stage_key FROM mcp_sessions WHERE id = $1 AND app_id = $2',
    [sessionId, appId]
  );

  if (!sessionResult.rows.length) {
    throw new Error(`Session not found: ${sessionId} (app: ${appId})`);
  }

  const session = sessionResult.rows[0];

  // 2. Parse data payload
  let data;
  try {
    data = JSON.parse(args.data_json);
  } catch {
    throw new Error(`data_json is not valid JSON: ${args.data_json}`);
  }

  const isComposite = !args.capability_key;

  // 3. Call UIComponentRegistry resolver
  const params = new URLSearchParams({
    domain_code: domainCode || '',
    capability_code: args.capability_key || '',
    journey_code: session.journey_code || '',
    stage_code: session.current_stage_key || ''
  });

  const resolveRes = await fetch(
    `${services.uicomponents}/api/ui/resolve?${params}`,
    { signal: AbortSignal.timeout(10000) }
  );

  if (!resolveRes.ok) {
    const errBody = await resolveRes.json().catch(() => ({}));

    // For composite mode with no registered component, build an auto-layout
    if (isComposite && resolveRes.status === 404) {
      return buildAutoComposite(data, sessionId, pool);
    }

    throw new Error(`UI component resolve failed: ${errBody.message || resolveRes.status}`);
  }

  const resolved = await resolveRes.json();

  // The resolve endpoint returns a single best match (not items array)
  if (!resolved.component_code) {
    if (isComposite) {
      return buildAutoComposite(data, sessionId, pool);
    }
    return {
      type: 'ui_render',
      component: null,
      fallback: true,
      message: `No UI component bound for capability "${args.capability_key}" in this context.`,
      data
    };
  }

  const best = resolved;

  // 4. For composite mode, map data to sections via data_source
  let finalData = data;
  let enrichedContract = best.ui_contract || best.ui_contract_json;

  if (isComposite && enrichedContract?.sections) {
    enrichedContract = {
      ...enrichedContract,
      sections: enrichedContract.sections.map(section => {
        if (section.data_source && data[section.data_source]) {
          return { ...section, _resolved_data: data[section.data_source] };
        }
        return section;
      })
    };
  }

  // 5. Persist last UI component to session for frontend hydration
  const uiPayload = {
    component_code: best.component_code,
    component_name: best.component_name,
    version: best.component_version,
    schema: best.schema_json,
    ui_contract: enrichedContract,
    data: finalData,
    composite: isComposite,
    capability_key: args.capability_key || null,
    rendered_at: new Date().toISOString()
  };

  await pool.query(
    'UPDATE mcp_sessions SET last_ui_json = $2, updated_at = NOW() WHERE id = $1',
    [sessionId, JSON.stringify(uiPayload)]
  );

  return {
    type: 'ui_render',
    component: {
      code: best.component_code,
      name: best.component_name,
      category: best.category,
      version: best.component_version
    },
    schema: best.schema_json,
    ui_contract: enrichedContract,
    actions: best.actions || [],
    data: finalData,
    composite: isComposite,
    fallback: false
  };
}

/**
 * Build an auto-layout composite component when no registered component
 * matches the context. Infers sections from the data map keys.
 *
 * @param {Object} dataMap  - Map of capability_key → output data
 * @param {string} sessionId
 * @param {Object} pool
 * @returns {Object} Auto-generated composite UI render payload
 */
async function buildAutoComposite(dataMap, sessionId, pool) {
  const sections = Object.entries(dataMap).map(([capKey, capData]) => {
    // Infer section type from data shape
    const isArray = Array.isArray(capData) ||
      (capData && typeof capData === 'object' && Object.values(capData).some(Array.isArray));

    return {
      type: isArray ? 'TABLE' : 'DETAIL',
      title: capKey.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      data_source: capKey,
      _resolved_data: capData
    };
  });

  const autoContract = {
    layout: 'split-horizontal',
    sections
  };

  const uiPayload = {
    component_code: '_auto_composite',
    component_name: 'Auto Composite',
    version: 'auto',
    schema: {},
    ui_contract: autoContract,
    data: dataMap,
    composite: true,
    rendered_at: new Date().toISOString()
  };

  try {
    await pool.query(
      'UPDATE mcp_sessions SET last_ui_json = $2, updated_at = NOW() WHERE id = $1',
      [sessionId, JSON.stringify(uiPayload)]
    );
  } catch {} // Non-critical

  return {
    type: 'ui_render',
    component: {
      code: '_auto_composite',
      name: 'Auto Composite',
      category: 'COMPOSITE',
      version: 'auto'
    },
    schema: {},
    ui_contract: autoContract,
    actions: [],
    data: dataMap,
    composite: true,
    fallback: true
  };
}
