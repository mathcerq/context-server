/**
 * QUAL-04 journey fixture — greeting path expected tool call sequence.
 *
 * Describes the minimum expected tool call sequence when a user sends a
 * greeting message ("hi", "hello") through the tool-driven path.
 *
 * Usage:
 *   import { greetingJourneyFixture, validateAgainstFixture } from './fixtures/journey-greeting.fixture.js';
 *   const failures = validateAgainstFixture(toolAuditLog, greetingJourneyFixture);
 *   assert.equal(failures.length, 0, failures.join(', '));
 */

/**
 * Greeting path fixture.
 *
 * The LLM should at minimum call get_app_context or get_session_context to
 * orient itself before responding. This fixture asserts that the minimum
 * expected tool sequence is present in the audit log.
 */
export const greetingJourneyFixture = {
  description: 'User sends a greeting — LLM should call context-discovery tools before responding',
  userMessage: 'hi',

  /**
   * Minimum tool sequence that must appear (in any order) in the audit log.
   * At least one of these tools must be called for a greeting turn.
   */
  assertMinimumSequence: true,

  /**
   * Tool names the LLM is expected to call during a greeting turn.
   * At least one of these must appear in the audit log.
   */
  expectedTools: ['get_app_context', 'get_session_context'],

  /**
   * Assertions that will be evaluated against the toolAuditLog.
   * Each assertion is a { description, check } object where check is a
   * function that takes the toolAuditLog and returns true/false.
   */
  assertions: [
    {
      description: 'At least one context-discovery tool is called',
      check: (log) => log.some(e => ['get_app_context', 'get_session_context'].includes(e.toolName))
    },
    {
      description: 'All tool calls in the audit log have a success field',
      check: (log) => log.every(e => typeof e.success === 'boolean')
    },
    {
      description: 'All tool calls in the audit log have a duration_ms field',
      check: (log) => log.every(e => typeof e.duration_ms === 'number' && e.duration_ms >= 0)
    },
    {
      description: 'All tool calls in the audit log have a toolName field',
      check: (log) => log.every(e => typeof e.toolName === 'string' && e.toolName.length > 0)
    },
    {
      description: 'No tool call stores full result data (audit bloat prevention)',
      check: (log) => log.every(e => !('result' in e) && !('data' in e))
    }
  ]
};

/**
 * Validate a toolAuditLog against a fixture.
 *
 * @param {Array}  toolAuditLog - Array of audit entries from the audit wrapper
 * @param {Object} fixture      - Fixture object (e.g. greetingJourneyFixture)
 * @returns {string[]} Array of failure messages (empty = all passed)
 */
export function validateAgainstFixture(toolAuditLog, fixture) {
  const failures = [];

  if (!Array.isArray(toolAuditLog)) {
    return ['toolAuditLog must be an array'];
  }

  for (const assertion of fixture.assertions) {
    try {
      const passed = assertion.check(toolAuditLog);
      if (!passed) {
        failures.push(`FAILED: ${assertion.description}`);
      }
    } catch (err) {
      failures.push(`ERROR in assertion "${assertion.description}": ${err.message}`);
    }
  }

  return failures;
}
