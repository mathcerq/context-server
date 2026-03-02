/**
 * SSRF URL Validator
 *
 * Validates user-supplied URLs before the server makes outbound HTTP requests.
 * Blocks private IP ranges, loopback, Docker internal hostnames, cloud metadata
 * endpoints, and non-HTTP protocols.
 *
 * Pattern: ipaddr.js range check + dns.promises.lookup
 * Reference: OWASP SSRF Prevention Cheat Sheet
 *
 * Note: DNS rebinding race condition exists (validate-then-fetch uses two lookups).
 * Acceptable risk given Docker network topology — internal services are also blocked
 * by BLOCKED_HOSTNAMES before DNS resolution is even attempted.
 */

import ipaddr from 'ipaddr.js';
import dns from 'node:dns';

const { lookup } = dns.promises;

// Private/reserved IP ranges blocked by ipaddr.js range() API.
// Covers RFC1918 private, loopback (127.x / ::1), link-local (169.254.x),
// IPv6 unique-local (fc00::/7), unspecified (0.0.0.0), multicast, reserved, broadcast.
const BLOCKED_RANGES = new Set([
  'private',
  'loopback',
  'linkLocal',
  'uniqueLocal',   // IPv6 unique local (fc00::/7)
  'ipv4Mapped',    // IPv6-mapped IPv4 — checked after unwrapping to IPv4
  'unspecified',
  'multicast',
  'reserved',
  'broadcast',
]);

// Known Docker internal service hostnames from docker-compose.yml.
// Blocked before DNS resolution to avoid leaking internal topology.
// Both bare names and buddy-prefixed container names are included.
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'backend',
  'bff',
  'orchestrator',
  'capability-registry',
  'resource-registry',
  'journey-designer',
  'ui-component-registry',
  'ops-mock',
  'whisper',
  'db',
  'buddy-backend',
  'buddy-bff',
  'buddy-orchestrator',
  'buddy-capability-registry',
  'buddy-resource-registry',
  'buddy-journey-designer',
  'buddy-ui-component-registry',
  'buddy-ops-mock',
  'buddy-whisper',
  'buddy-db',
  'eng-multi-agent-mcp',
  'eoiw',
]);

/**
 * Validates a user-supplied URL against SSRF attack vectors.
 *
 * @param {string} rawUrl - The URL string submitted by the user
 * @returns {URL} The parsed URL object (normalized form)
 * @throws {Error & {status: 400}} If the URL is invalid, blocked, or cannot be resolved
 */
export async function validateSsrfUrl(rawUrl) {
  // 1. Parse and validate URL structure
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error('Invalid URL format'), { status: 400 });
  }

  // 2. Protocol allowlist — only http and https
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw Object.assign(
      new Error(`Protocol not allowed: ${parsed.protocol}`),
      { status: 400 }
    );
  }

  // new URL() returns IPv6 literals with enclosing brackets (e.g. "[::1]").
  // Strip brackets so ipaddr.js can parse them correctly.
  const rawHostname = parsed.hostname.toLowerCase();
  const hostname = rawHostname.startsWith('[') && rawHostname.endsWith(']')
    ? rawHostname.slice(1, -1)
    : rawHostname;

  // 3. Block known internal Docker hostnames before DNS resolution
  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw Object.assign(
      new Error(`Internal hostname not allowed: ${hostname}`),
      { status: 400 }
    );
  }

  // 4. If hostname is a literal IP address, validate range directly (no DNS needed)
  if (ipaddr.isValid(hostname)) {
    const addr = ipaddr.parse(hostname);
    checkIpRange(addr);
    return parsed; // Literal IP passed — no DNS resolution needed
  }

  // 5. DNS resolution — resolve hostname and validate the resulting IP.
  // Catches: custom domains pointing to 127.0.0.1, localtest.me, etc.
  try {
    const { address } = await lookup(hostname);
    const resolved = ipaddr.parse(address);

    // Handle IPv4-mapped IPv6 (e.g. ::ffff:192.168.1.1 -> 192.168.1.1)
    const normalized = resolved.kind() === 'ipv6' && resolved.isIPv4MappedAddress()
      ? resolved.toIPv4Address()
      : resolved;

    checkIpRange(normalized);
  } catch (e) {
    if (e.status) throw e; // Re-throw our own validation errors
    // DNS lookup failed — fail closed (cannot verify safety)
    throw Object.assign(
      new Error(`Cannot resolve hostname: ${hostname}`),
      { status: 400 }
    );
  }

  return parsed;
}

/**
 * Checks an ipaddr.js address object against blocked ranges.
 *
 * @param {object} addr - An ipaddr.js IPv4 or IPv6 address object
 * @throws {Error & {status: 400}} If the IP is in a blocked range
 */
function checkIpRange(addr) {
  const range = addr.range();

  if (BLOCKED_RANGES.has(range)) {
    throw Object.assign(
      new Error(`Target IP is in a blocked range: ${range}`),
      { status: 400 }
    );
  }

  // Extra explicit check for AWS/GCP/Azure cloud metadata endpoint.
  // 169.254.169.254 is linkLocal so it is already caught above, but we
  // keep this redundant check as defense-in-depth and for clarity.
  if (addr.toString() === '169.254.169.254') {
    throw Object.assign(
      new Error('Cloud metadata endpoint not allowed'),
      { status: 400 }
    );
  }
}
