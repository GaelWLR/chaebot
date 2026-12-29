import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createGame, twitch } from '../helpers/game.js';

test('an attack that cannot be saved entirely leaves nothing behind', () => {
  const { bosses, engine } = createGame();

  engine.start({ startedBy: 'mod' });

  const setHp = bosses.setHp.bind(bosses);

  bosses.setHp = () => {
    throw new Error('disk full');
  };
  assert.throws(() => engine.attack(twitch), /disk full/);
  assert.equal(engine.getState()?.recentAttacks.length, 0);
  bosses.setHp = setHp;
  assert.equal(engine.attack(twitch).status, 'attacked');
});
