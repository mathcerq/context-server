/**
 * agent-card.js
 *
 * Generates A2A Agent Cards dynamically from domain capabilities.
 * Each domain in the platform maps to one A2A Agent with skills
 * derived from its ACTIVE capabilities.
 */

const CAPABILITY_REGISTRY_URL = process.env.CAPABILITY_REGISTRY_BASE_URL || 'http://capability-registry:4200';
const PLATFORM_NAME = process.env.PLATFORM_NAME || 'Contex Platform';
const PLATFORM_URL = process.env.PLATFORM_URL || 'https://localhost:4900';
const A2A_VERSION = '1.0';

/**
 * Build an A2A Agent Card for a given domain.
 *
 * @param {string} domainCode - Domain code (e.g. "telecom", "banking")
 * @param {Object} domainInfo - Domain row from DB { name, label, description }
 * @param {string} baseUrl - Public base URL for this gateway
 * @returns {Object} A2A Agent Card JSON
 */
export async function buildAgentCard(domainCode, domainInfo, baseUrl) {
  const skills = await fetchDomainSkills(domainCode);

  return {
    name: domainInfo.label || domainCode,
    description: domainInfo.description || `AI agent for the ${domainCode} domain`,
    url: `${baseUrl}/a2a/${domainCode}`,
    version: A2A_VERSION,
    provider: {
      organization: PLATFORM_NAME,
      url: PLATFORM_URL
    },
    capabilities: {
      streaming: false,       // Phase 4
      pushNotifications: true,
      stateTransitionHistory: true
    },
    skills,
    defaultInputModes: ['application/json', 'text/plain'],
    defaultOutputModes: ['application/json', 'text/plain'],
    securitySchemes: {
      apiKey: {
        type: 'apiKey',
        in: 'header',
        name: 'x-api-key'
      },
      bearer: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    },
    security: [{ apiKey: [] }, { bearer: [] }]
  };
}

/**
 * Fetch ACTIVE capabilities for a domain and convert to A2A skills.
 */
async function fetchDomainSkills(domainCode) {
  try {
    const url = `${CAPABILITY_REGISTRY_URL}/capabilities?domain=${encodeURIComponent(domainCode)}&status=ACTIVE&pageSize=200`;
    const res = await fetch(url, {
      headers: { 'x-role': 'admin', 'x-actor-id': 'a2a-gateway' },
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return [];

    const data = await res.json();
    const capabilities = data.items || [];

    return capabilities.map(cap => ({
      id: cap.capability_key,
      name: cap.display_name || cap.capability_key,
      description: cap.description || `Capability: ${cap.capability_key}`,
      tags: cap.tags || [],
      inputModes: ['application/json'],
      outputModes: ['application/json']
    }));
  } catch (err) {
    console.error(`[AgentCard] Failed to fetch skills for domain ${domainCode}:`, err.message);
    return [];
  }
}

/**
 * Build a root-level Agent Card that lists all available domain agents.
 */
export async function buildRootAgentCard(domains, baseUrl) {
  return {
    name: PLATFORM_NAME,
    description: 'Multi-domain AI agent platform. Each domain exposes an independent A2A agent.',
    url: baseUrl,
    version: A2A_VERSION,
    provider: {
      organization: PLATFORM_NAME,
      url: PLATFORM_URL
    },
    capabilities: {
      streaming: false,
      pushNotifications: false
    },
    skills: domains.map(d => ({
      id: d.name,
      name: d.label || d.name,
      description: d.description || `Agent for ${d.name} domain`,
      tags: ['domain'],
      inputModes: ['application/json'],
      outputModes: ['application/json']
    })),
    defaultInputModes: ['application/json'],
    defaultOutputModes: ['application/json'],
    securitySchemes: {
      apiKey: { type: 'apiKey', in: 'header', name: 'x-api-key' }
    },
    security: [{ apiKey: [] }]
  };
}
