import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { poll } from '../../../src/features/announcements/poll.js';

afterEach(() => mock.restoreAll());

function slowCheck() {
  const calls = { active: 0, max: 0, total: 0 };
  const check = async () => {
    calls.total++;
    calls.max = Math.max(calls.max, ++calls.active);
    await sleep(30);
    calls.active--;
  };

  return { calls, check };
}

test('checks at once and never runs two checks at once', async () => {
  const { calls, check } = slowCheck();
  const polling = poll(check, 5);

  assert.equal(calls.total, 1);
  await sleep(120);
  polling.stop();

  assert.ok(calls.total > 1);
  assert.equal(calls.max, 1);
});

test('does not check again once stopped between two checks', async () => {
  const check = mock.fn(async () => {});
  const polling = poll(check, 20);

  await sleep(5);
  polling.stop();
  await sleep(50);

  assert.equal(check.mock.callCount(), 1);
});

test('does not check again when stopped during a check', async () => {
  const { calls, check } = slowCheck();
  const polling = poll(check, 5);

  polling.stop();
  await sleep(60);

  assert.equal(calls.total, 1);
});

test('logs a rejected check and goes on', async () => {
  const error = new Error('boom');
  const log = mock.method(console, 'error', () => {});
  const check = mock.fn(async () => {
    throw error;
  });
  const polling = poll(check, 5);

  await sleep(50);
  polling.stop();

  assert.ok(check.mock.callCount() > 1);
  assert.deepEqual(log.mock.calls[0]!.arguments, ['Announcements check failed:', error]);
});
