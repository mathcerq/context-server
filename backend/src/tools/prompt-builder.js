/**
 * tools/prompt-builder.js
 *
 * Builds the system prompt for the LLM based on app metadata and available tools.
 * Pure function — no imports, no DB calls, no side effects.
 */

/**
 * Build a tool-driven system prompt from app metadata and tool schemas.
 *
 * If the app has a custom system_prompt configured by the operator, return it
 * verbatim — no generated content is appended.
 *
 * Otherwise, generate a dynamic prompt that includes the app name, domain,
 * and a list of available tools derived from toolSchemas.
 *
 * @param {Object} mcpApp - The MCP app row from the database
 * @param {string} mcpApp.name - Application name
 * @param {string} [mcpApp.description] - Application description
 * @param {string} [mcpApp.domain] - Application domain
 * @param {string} [mcpApp.default_domain_code] - Preferred domain code (takes precedence over domain)
 * @param {string} [mcpApp.system_prompt] - Operator-configured custom system prompt
 * @param {Array} toolSchemas - Array of tool schema objects in OpenAI format
 * @returns {string} The system prompt string
 */
export function buildToolDrivenSystemPrompt(mcpApp, toolSchemas, sessionHints = {}) {
  // Operator-configured prompt — return verbatim, no modifications
  if (mcpApp.system_prompt) {
    return mcpApp.system_prompt;
  }

  const lines = [];

  // Identity
  lines.push(`You are an AI assistant for the "${mcpApp.name}" application.`);

  if (mcpApp.description) {
    lines.push(`Purpose: ${mcpApp.description}`);
  }

  const domain = mcpApp.default_domain_code || mcpApp.domain;
  if (domain) {
    lines.push(`Domain: ${domain}`);
  }

  // Separator
  lines.push('');

  // Available tools — filter out echo as a safety net for old deploys
  const toolLines = toolSchemas
    .filter(t => t.function.name !== 'echo')
    .map(t => `- ${t.function.name}: ${t.function.description}`);

  if (toolLines.length > 0) {
    lines.push('Available tools:');
    lines.push(...toolLines);
  }

  // Separator
  lines.push('');

  // Behavior contract — generic, no domain-specific terms
  lines.push('Behavior:');
  lines.push('- On your first turn, call get_session_context to understand the current session state.');
  lines.push('- Use get_app_context to learn about the application domain and configuration.');
  lines.push('- Use list_journeys to discover available journeys, then get_journey for details.');
  lines.push('- Use execute_capability and advance_stage to perform actions.');
  lines.push('- Generate all responses naturally based on discovered context. Do not use scripted greetings.');
  lines.push('- If you lack information to help the user, ask a clarifying question.');

  // Journey hint — when a specific journey is pre-selected for the session
  if (sessionHints.journey_code) {
    lines.push('');
    lines.push('Active journey:');
    lines.push(`- The user selected journey "${sessionHints.journey_code}" for this session.`);
    lines.push('- Call get_journey with the journey ID to load stages and capabilities.');
    lines.push('- Do NOT call list_journeys — the journey is already determined.');
    lines.push('- Proceed directly with this journey flow.');
  }

  return lines.filter(line => line !== undefined).join('\n');
}
