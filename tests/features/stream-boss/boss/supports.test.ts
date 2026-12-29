import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { resolveSupport } from '../../../../src/features/stream-boss/boss/rules.js';
import { SupportKind } from '../../../../src/features/stream-boss/boss/types.js';
import { createGame, discord, twitch } from '../helpers/game.js';

const startedBy = 'mod';
const fan = { displayName: 'Fan', userId: 'f1' };

const cases: [SupportKind, number, number][] = [
  [{ type: 'follow' }, 5, 1],
  [{ type: 'sub' }, 16, 1],
  [{ count: 1, type: 'gift' }, 20, 2],
  [{ count: 5, type: 'gift' }, 36, 6],
  [{ count: 100, type: 'gift' }, 416, 15],
  [{ count: 19, type: 'bits' }, 0, 1],
  [{ count: 100, type: 'bits' }, 5, 1],
  [{ count: 1, type: 'raid' }, 15, 10],
  [{ count: 10, type: 'raid' }, 15, 10],
  [{ count: 19, type: 'raid' }, 15, 10],
  [{ count: 20, type: 'raid' }, 16, 11],
  [{ count: 50, type: 'raid' }, 19, 14],
  [{ count: 60, type: 'raid' }, 20, 15],
  [{ count: 5000, type: 'raid' }, 20, 15],
];

for (const [support, damage, characters] of cases) {
  test(`support ${JSON.stringify(support)}`, () => {
    assert.deepEqual(resolveSupport({ previousBits: 0, remainingHp: 1000, rollDie: () => 5, support }), {
      characters,
      damage,
    });
  });
}

test('a support never deals more than the remaining hp', () => {
  const result = resolveSupport({ previousBits: 0, remainingHp: 3, rollDie: () => 5, support: { type: 'sub' } });

  assert.equal(result.damage, 3);
});

test('small cheers add up for the same viewer and the same boss', () => {
  const { engine } = createGame();
  const cheer = (eventId: string, userId: string | null = 'f1') =>
    engine.support({ count: 10, displayName: 'Fan', eventId, type: 'bits', userId });

  engine.start({ hp: 100, startedBy });
  cheer('1');
  cheer('2', 'other');
  cheer('3', null);
  cheer('4', null);
  assert.equal(engine.getState()?.hp, 100);
  cheer('5');
  assert.equal(engine.getState()?.hp, 99);
  engine.cancel();
  engine.start({ hp: 100, startedBy });
  cheer('6');
  assert.equal(engine.getState()?.hp, 100);
});

test('the same event only counts once', () => {
  const { engine } = createGame();
  const supported = mock.fn();

  engine.on('boss-supported', supported);
  engine.start({ startedBy });
  assert.equal(engine.support({ ...fan, eventId: '1', type: 'sub' }).status, 'supported');
  assert.equal(engine.support({ ...fan, eventId: '1', type: 'sub' }).status, 'ignored');
  assert.equal(engine.getState()?.hp, 284);
  assert.equal(supported.mock.callCount(), 1);
});

test('an account only gets one free follow hit, whatever the boss', () => {
  const { engine } = createGame();

  assert.equal(engine.support({ ...fan, eventId: '0', type: 'follow' }).status, 'no-boss');
  engine.start({ startedBy });
  assert.equal(engine.support({ ...fan, eventId: '1', type: 'follow' }).status, 'supported');
  engine.cancel();
  engine.start({ startedBy });
  assert.equal(engine.support({ ...fan, eventId: '2', type: 'follow' }).status, 'ignored');
  assert.equal(engine.getState()?.hp, 300);
});

test('a support neither uses the cooldown nor unlocks the combo', () => {
  const { engine, linkRepository } = createGame();

  linkRepository.create(discord.userId, twitch.userId, new Date(0));
  engine.setPhase('live');
  engine.start({ startedBy });
  engine.support({ displayName: twitch.displayName, eventId: '1', type: 'sub', userId: twitch.userId });

  const result = engine.attack(discord);

  assert.ok(result.status === 'attacked');
  assert.equal(result.attack.combo, false);
});

test('a support can finish the boss, and its author is thanked once', () => {
  const { engine, linkRepository } = createGame();
  const defeated = mock.fn();

  linkRepository.create(discord.userId, twitch.userId, new Date(0));
  engine.on('boss-defeated', defeated);
  engine.start({ hp: 30, startedBy });
  engine.attack(discord);
  engine.support({ displayName: twitch.displayName, eventId: '1', type: 'follow', userId: twitch.userId });
  engine.support({ ...fan, eventId: '2', type: 'follow' });
  engine.support({ displayName: null, eventId: '3', type: 'sub', userId: null });
  assert.equal(engine.getState(), null);
  assert.deepEqual(defeated.mock.calls[0].arguments[1], {
    comboCount: 0,
    finisher: null,
    participants: ['Alice', 'Fan'],
  });
});
