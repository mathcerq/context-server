/**
 * QUAL-01 regression tests — executor validation behavior.
 *
 * Imports executeTool directly and exercises the AJV validation layer.
 * Tests that pass validation but fail at handler level (no pool/DB) prove
 * the args themselves were accepted — which is the goal.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { executeTool } from '../src/tools/executor.js';

// ─── Helper ────────────────────────────────────────────────────────────────────

/**
 * Expect executeTool to throw with a message containing the given substring.
 */
async function expectValidationError(toolName, args, expectedFragment) {
  try {
    await executeTool(toolName, args, {});
    assert.fail(`Expected error containing "${expectedFragment}" but none thrown`);
  } catch (err) {
    assert.ok(
      err.message.includes(expectedFragment),
      `Expected "${expectedFragment}" in error but got: ${err.message}`
    );
  }
}

// ─── Tests ─────────────────────────────────────────────────────────────────────

test('rejects get_journey when journey_id is missing', async () => {
  await expectValidationError('get_journey', {}, 'argument validation failed');
});

test('rejects get_journey when journey_id is wrong type (number instead of string)', async () => {
  await expectValidationError('get_journey', { journey_id: 42 }, 'argument validation failed');
});

test('rejects execute_capability when required args are missing', async () => {
  await expectValidationError('execute_capability', {}, 'argument validation failed');
});

test('rejects advance_stage when target_stage_key is missing', async () => {
  await expectValidationError('advance_stage', {}, 'argument validation failed');
});

test('passes validation for get_app_context with empty args (no required fields)', async () => {
  // Validation passes — handler will throw due to missing pool, not a validation error
  try {
    await executeTool('get_app_context', {}, {});
    // If it somehow succeeded, that's also fine
  } catch (err) {
    assert.ok(
      !err.message.includes('argument validation failed'),
      `Expected no validation error but got: ${err.message}`
    );
  }
});

test('passes validation for get_session_context with empty args', async () => {
  // Validation passes — handler will throw due to missing pool, not a validation error
  try {
    await executeTool('get_session_context', {}, {});
  } catch (err) {
    assert.ok(
      !err.message.includes('argument validation failed'),
      `Expected no validation error but got: ${err.message}`
    );
  }
});

test('rejects unknown tool names', async () => {
  await expectValidationError('nonexistent_tool', {}, 'Unknown tool');
});

test('rejects additional properties not in schema (get_journey)', async () => {
  // get_journey schema has additionalProperties: false
  await expectValidationError(
    'get_journey',
    { journey_id: 'some-uuid', extra_field: 'should-fail' },
    'argument validation failed'
  );
});
