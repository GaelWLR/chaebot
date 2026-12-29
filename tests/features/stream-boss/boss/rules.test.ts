import assert from 'node:assert/strict';
import { test } from 'node:test';

import { nextParisDay, parisDay, resolveAttack } from '../../../../src/features/stream-boss/boss/rules.js';
import { Outcome, Phase } from '../../../../src/features/stream-boss/boss/types.js';

const rollFrom = (values: number[]) => {
  const queue = [...values];

  return () => queue.shift() ?? assert.fail('unexpected roll');
};

const cases: [number[], boolean, Phase, number, Outcome, number][] = [
  [[1], true, 'live', 300, 'miss', 0],
  [[2, 5], false, 'live', 300, 'hit', 5],
  [[19, 5], false, 'live', 300, 'hit', 5],
  [[20, 5, 6], false, 'live', 300, 'critical', 11],
  [[10, 5], true, 'live', 300, 'hit', 7],
  [[10, 5], true, 'offline', 300, 'hit', 21],
  [[20, 8, 8], true, 'offline', 10, 'critical', 10],
];

for (const [rolls, combo, phase, remainingHp, outcome, damage] of cases) {
  test(`rolls ${rolls} ${phase} combo=${combo} hp=${remainingHp}`, () => {
    assert.deepEqual(resolveAttack({ combo, phase, remainingHp, rollDie: rollFrom(rolls) }), {
      damage,
      outcome,
      roll: rolls[0],
    });
  });
}

test('the day changes at midnight in Paris, in winter and in summer', () => {
  assert.equal(parisDay(new Date('2026-12-28T22:59:00Z')), '2026-12-28');
  assert.equal(parisDay(new Date('2026-12-28T23:00:00Z')), '2026-12-29');
  assert.equal(parisDay(new Date('2026-07-01T22:00:00Z')), '2026-07-02');
});

test('the next day starts at midnight in Paris, even when the clock changes', () => {
  assert.equal(nextParisDay(new Date('2026-12-28T10:20:30Z')).toISOString(), '2026-12-28T23:00:00.000Z');
  assert.equal(nextParisDay(new Date('2026-10-25T00:10:00Z')).toISOString(), '2026-10-25T23:00:00.000Z');
});
