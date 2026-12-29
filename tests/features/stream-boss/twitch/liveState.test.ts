import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { LiveState } from '../../../../src/features/stream-boss/twitch/liveState.js';
import { MINUTE } from '../helpers/game.js';

test('only a ten minute cut ends the stream', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const onChange = mock.fn();
  const live = new LiveState({ onChange });

  live.online();
  live.offline();
  t.mock.timers.tick(9 * MINUTE);
  live.online();
  t.mock.timers.tick(20 * MINUTE);
  assert.deepEqual(
    onChange.mock.calls.map(({ arguments: [phase] }) => phase),
    ['live'],
  );
  live.offline();
  t.mock.timers.tick(6 * MINUTE);
  live.offline();
  t.mock.timers.tick(4 * MINUTE);
  assert.deepEqual(
    onChange.mock.calls.map(({ arguments: [phase] }) => phase),
    ['live', 'offline'],
  );
});

test('nothing changes once stopped', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const onChange = mock.fn();
  const live = new LiveState({ onChange });

  live.online();
  live.offline();
  live.stop();
  t.mock.timers.tick(20 * MINUTE);
  assert.equal(onChange.mock.callCount(), 1);
});
