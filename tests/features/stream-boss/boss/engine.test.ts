import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { createGame, DAY, discord, MINUTE, twitch } from '../helpers/game.js';

const startedBy = 'mod';

test('starts the requested boss, with its own hp or the given one', () => {
  const { engine } = createGame({ keys: ['bug', 'cat'] });
  const result = engine.start({ bossKey: 'cat', startedBy });

  assert.ok(result.status === 'started');
  assert.equal(result.state.definition.key, 'cat');
  assert.equal(result.state.hp, 300);
  assert.equal(engine.cancel(), true);
  engine.start({ hp: 42, startedBy });
  assert.equal(engine.getState()?.maxHp, 42);
});

test('avoids the last boss when picking one, unless it is alone', () => {
  const several = createGame({ keys: ['bug', 'cat'] }).engine;

  several.start({ bossKey: 'bug', startedBy });
  several.cancel();
  several.start({ startedBy });
  assert.equal(several.getState()?.definition.key, 'cat');

  const alone = createGame().engine;

  alone.start({ startedBy });
  alone.cancel();
  assert.equal(alone.start({ startedBy }).status, 'started');
});

test('refuses a second, unknown or invalid boss', () => {
  const { engine } = createGame();

  for (const hp of [0, -5, 1.5, NaN, 100_001]) {
    assert.equal(engine.start({ hp, startedBy }).status, 'invalid-hp');
  }

  assert.equal(engine.start({ bossKey: 'nope', startedBy }).status, 'unknown-boss');
  assert.equal(engine.getState(), null);
  assert.equal(engine.start({ startedBy }).status, 'started');
  assert.equal(engine.start({ startedBy }).status, 'already-active');
  assert.equal(createGame({ keys: [] }).engine.start({ startedBy }).status, 'empty-catalog');
});

test('live attacks have a five minute cooldown', () => {
  const { advance, engine } = createGame();

  engine.setPhase('live');
  engine.start({ startedBy });
  assert.equal(engine.attack(twitch).status, 'attacked');
  assert.equal(engine.getState()?.hp, 296);
  advance(5 * MINUTE - 1000);
  assert.deepEqual(engine.attack(twitch), { availableAt: new Date('2026-12-28T12:05:00Z'), status: 'cooldown' });
  advance(1000);
  assert.equal(engine.attack(twitch).status, 'attacked');
});

test('the live cooldown is shared once the accounts are linked', () => {
  const { engine, now } = createGame();

  engine.setPhase('live');
  engine.start({ startedBy });
  engine.attack(twitch);
  assert.equal(engine.attack(discord).status, 'attacked');

  const linked = createGame();

  linked.linkRepository.create('d1', 't1', now());
  linked.engine.setPhase('live');
  linked.engine.start({ startedBy });
  linked.engine.attack(twitch);
  assert.equal(linked.engine.attack(discord).status, 'cooldown');
});

test('offline, each platform gives one charged attack a day', () => {
  const { clock, engine } = createGame();

  engine.start({ startedBy });

  const first = engine.attack(twitch);

  assert.ok(first.status === 'attacked');
  assert.equal(first.attack.damage, 12);
  assert.equal(engine.attack(discord).status, 'attacked');
  assert.deepEqual(engine.attack(twitch), { availableAt: new Date('2026-12-28T23:00:00Z'), status: 'cooldown' });
  clock.now = new Date('2026-12-28T23:00:00Z');
  assert.equal(engine.attack(twitch).status, 'attacked');
});

test('a new fight gives everyone their attack back', () => {
  for (const phase of ['live', 'offline'] as const) {
    const { engine } = createGame();

    engine.setPhase(phase);
    engine.start({ startedBy });
    engine.attack(discord);
    engine.attack(twitch);
    assert.equal(engine.attack(twitch).status, 'cooldown');
    engine.cancel();
    engine.start({ startedBy });
    assert.equal(engine.attack(discord).status, 'attacked');
    assert.equal(engine.attack(twitch).status, 'attacked');
    assert.equal(engine.attack(twitch).status, 'cooldown');
  }
});

test('a live attack does not use the attack of the day', () => {
  const { engine } = createGame();

  engine.setPhase('live');
  engine.start({ startedBy });
  engine.attack(twitch);
  engine.setPhase('offline');
  assert.equal(engine.attack(twitch).status, 'attacked');
});

test('the combo starts with the attack that completes the pair and resets with the next boss', () => {
  const { advance, engine, linkRepository, now } = createGame();
  const combo = (player: typeof discord | typeof twitch) => {
    const result = engine.attack(player);

    assert.ok(result.status === 'attacked');

    return [result.attack.combo, result.attack.damage];
  };

  linkRepository.create('d1', 't1', now());
  engine.start({ startedBy });
  assert.deepEqual(combo(twitch), [false, 12]);
  assert.deepEqual(combo(discord), [true, 18]);
  advance(DAY);
  assert.deepEqual(combo(twitch), [true, 18]);
  engine.cancel();
  advance(DAY);
  engine.start({ startedBy });
  assert.deepEqual(combo(twitch), [false, 12]);
});

test('there is no combo without a link', () => {
  const { engine } = createGame();

  engine.start({ startedBy });
  engine.attack(twitch);

  const result = engine.attack(discord);

  assert.ok(result.status === 'attacked');
  assert.equal(result.attack.combo, false);
});

test('the final blow ends the fight once and names each person once', () => {
  const { advance, engine, linkRepository, now, rolls } = createGame();
  const events: string[] = [];
  const defeated = mock.fn();

  linkRepository.create('d1', 't1', now());
  engine.on('boss-attacked', (state) => events.push(`attacked ${state.hp}`));
  engine.on('boss-defeated', (state) => events.push(`defeated ${state.hp}`));
  engine.on('boss-defeated', defeated);
  engine.start({ hp: 40, startedBy });
  engine.attack(twitch);
  rolls.push(1);
  engine.attack({ displayName: 'Bob', platform: 'discord', userId: 'd2' });
  engine.attack(discord);
  advance(DAY);

  const last = engine.attack(discord);

  assert.ok(last.status === 'attacked' && last.defeated);
  assert.equal(last.attack.damage, 10);
  assert.deepEqual(events, ['attacked 28', 'attacked 28', 'attacked 10', 'attacked 0', 'defeated 0']);
  assert.deepEqual(defeated.mock.calls[0].arguments[1], {
    comboCount: 1,
    finisher: 'Alice',
    participants: ['Alice', 'Bob'],
  });
  assert.equal(engine.attack(twitch).status, 'no-boss');
  assert.equal(engine.getState(), null);
});

test('a restart keeps the fight', () => {
  const before = createGame();

  before.engine.start({ startedBy });
  before.engine.attack(twitch);

  const { engine } = createGame({ database: before.database });

  assert.equal(engine.getState()?.hp, 288);
  assert.deepEqual(engine.getState()?.recentAttacks, [
    { combo: false, damage: 12, displayName: 'alice_ttv', outcome: 'hit', platform: 'twitch', userId: 't1' },
  ]);
  assert.equal(engine.attack(twitch).status, 'cooldown');
});

test('a restart without the boss files cancels the fight', () => {
  mock.method(console, 'error', () => {});

  const before = createGame();

  before.engine.start({ startedBy });

  const { engine } = createGame({ database: before.database, keys: ['cat'] });

  assert.equal(engine.getState(), null);
  assert.equal(engine.start({ startedBy }).status, 'started');
  mock.restoreAll();
});

test('a failing listener does not stop the others', async () => {
  const error = mock.method(console, 'error', () => {});
  const { engine } = createGame();
  const listener = mock.fn();

  engine.on('boss-attacked', () => {
    throw new Error('sync');
  });
  engine.on('boss-attacked', async () => {
    throw new Error('async');
  });
  engine.on('boss-attacked', listener);
  engine.start({ startedBy });
  assert.equal(engine.attack(twitch).status, 'attacked');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(listener.mock.callCount(), 1);
  assert.equal(error.mock.callCount(), 2);
  assert.equal(engine.getState()?.hp, 288);
  mock.restoreAll();
});

test('shows the last five attacks, anger and phase changes', () => {
  const { engine } = createGame();
  const phaseChanged = mock.fn();

  engine.on('phase-changed', phaseChanged);
  engine.setPhase('live');
  engine.start({ hp: 32, startedBy });
  engine.setPhase('live');
  assert.equal(phaseChanged.mock.callCount(), 0);

  for (let i = 1; i <= 6; i++) {
    engine.attack({ displayName: `p${i}`, platform: 'twitch', userId: `t${i}` });
    assert.equal(engine.getState()?.enraged, i === 6);
  }

  assert.deepEqual(
    engine.getState()?.recentAttacks.map(({ displayName }) => displayName),
    ['p6', 'p5', 'p4', 'p3', 'p2'],
  );
  engine.setPhase('offline');
  assert.equal(phaseChanged.mock.callCount(), 1);
});
