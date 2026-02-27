/**
 * QUAL-03 audit wrapper regression tests.
 *
 * Tests the audit wrapper PATTERN in isolation using a local createAuditWrapper
 * function that mirrors the pattern from server.js. This avoids needing
 * Express/DB while fully testing the recording, error handling, and derived
 * array behavior.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

// ─── Local audit wrapper (mirrors the pattern in server.js USE_TOOL_LOOP block) ──

/**
 * Creates an audit-wrapping callback around any async tool executor function.
 * Records toolName, args, success/error, and duration_ms for every call.
 *
 * @param {Function} executeFn - async (toolName, toolArgs) => result
 * @param {Array}    auditLog  - Array to push audit entries into
 * @returns {Function}         Wrapped async function with same signature
 */
function createAuditWrapper(executeFn, auditLog) {
  return async (toolName, toolArgs) => {
    const callStart = Date.now();
    try {
      const result = await executeFn(toolName, toolArgs);
      auditLog.push({
        toolName,
        args: toolArgs,
        success: true,
        duration_ms: Date.now() - callStart
      });
      return result;
    } catch (err) {
      auditLog.push({
        toolName,
        args: toolArgs,
        success: false,
        error: err.message,
        duration_ms: Date.now() - callStart
      });
      throw err;
    }
  };
}

// ─── Tests ─────────────────────────────────────────────────────────────────────

test('records successful tool call in audit log', async () => {
  const auditLog = [];
  const fakeExecute = async (toolName, args) => ({ result: 'ok' });
  const wrapped = createAuditWrapper(fakeExecute, auditLog);

  await wrapped('get_app_context', {});

  assert.equal(auditLog.length, 1, 'Should have 1 audit entry');
  assert.equal(auditLog[0].toolName, 'get_app_context');
  assert.deepEqual(auditLog[0].args, {});
  assert.equal(auditLog[0].success, true);
  assert.ok(typeof auditLog[0].duration_ms === 'number', 'duration_ms should be a number');
  assert.ok(auditLog[0].duration_ms >= 0, 'duration_ms should be non-negative');
  assert.ok(!('error' in auditLog[0]), 'Successful entry should not have error field');
});

test('records failed tool call in audit log', async () => {
  const auditLog = [];
  const fakeExecute = async () => { throw new Error('handler exploded'); };
  const wrapped = createAuditWrapper(fakeExecute, auditLog);

  await assert.rejects(
    () => wrapped('get_journey', { journey_id: 'abc' }),
    /handler exploded/
  );

  assert.equal(auditLog.length, 1, 'Should have 1 audit entry even on failure');
  assert.equal(auditLog[0].toolName, 'get_journey');
  assert.equal(auditLog[0].success, false);
  assert.equal(auditLog[0].error, 'handler exploded');
  assert.ok(typeof auditLog[0].duration_ms === 'number', 'duration_ms should be a number');
});

test('records multiple tool calls in sequence', async () => {
  const auditLog = [];
  let callCount = 0;
  const fakeExecute = async (toolName) => {
    callCount++;
    if (toolName === 'advance_stage') throw new Error('stage not found');
    return { data: callCount };
  };
  const wrapped = createAuditWrapper(fakeExecute, auditLog);

  await wrapped('get_session_context', {});
  await wrapped('list_journeys', {});
  await assert.rejects(() => wrapped('advance_stage', { target_stage_key: 'step-2' }));

  assert.equal(auditLog.length, 3, 'Should have 3 audit entries');
  assert.equal(auditLog[0].toolName, 'get_session_context');
  assert.equal(auditLog[0].success, true);
  assert.equal(auditLog[1].toolName, 'list_journeys');
  assert.equal(auditLog[1].success, true);
  assert.equal(auditLog[2].toolName, 'advance_stage');
  assert.equal(auditLog[2].success, false);
  assert.equal(auditLog[2].error, 'stage not found');
});

test('does not store full result data in audit log (prevents bloat)', async () => {
  const auditLog = [];
  const largeResult = { payload: 'x'.repeat(10000), nested: { deep: [1, 2, 3] } };
  const fakeExecute = async () => largeResult;
  const wrapped = createAuditWrapper(fakeExecute, auditLog);

  await wrapped('get_journey', { journey_id: 'some-id' });

  assert.equal(auditLog.length, 1);
  // Audit entry must NOT contain result data
  assert.ok(!('result' in auditLog[0]), 'Audit entry must not contain result field');
  assert.ok(!('data' in auditLog[0]), 'Audit entry must not contain data field');
  // Confirm it only has the expected fields
  const keys = Object.keys(auditLog[0]).sort();
  assert.deepEqual(keys, ['args', 'duration_ms', 'success', 'toolName']);
});

test('produces tools_called array from audit log', async () => {
  const auditLog = [];
  const fakeExecute = async (toolName) => {
    if (toolName === 'execute_capability') throw new Error('capability failed');
    return {};
  };
  const wrapped = createAuditWrapper(fakeExecute, auditLog);

  await wrapped('get_session_context', {});
  await wrapped('get_app_context', {});
  await assert.rejects(() => wrapped('execute_capability', { capability_key: 'k', input_json: '{}' }));

  // This mirrors the debug.tools_called mapping in server.js
  const toolsCalled = auditLog.map(e => e.toolName);
  assert.deepEqual(toolsCalled, ['get_session_context', 'get_app_context', 'execute_capability']);
});
