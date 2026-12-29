import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { ChatMessage, createChatHandler } from '../../../../src/features/stream-boss/twitch/commands.js';
import { createGame } from '../helpers/game.js';

let id = 0;

const createMessage = (text: string, options: Partial<ChatMessage> = {}): ChatMessage => ({
  badges: [],
  broadcasterId: 'channel',
  displayName: 'Alice',
  id: `${++id}`,
  sourceBroadcasterId: null,
  text,
  userId: 't1',
  ...options,
});

function createChat({ keys = ['closet-bug'], started = false } = {}) {
  const game = createGame({ keys });
  const sent: string[] = [];
  const handle = createChatHandler({
    avatars: game.avatars,
    engine: game.engine,
    getLanguage: () => 'fr',
    links: game.links,
    now: game.now,
    send: async (text) => {
      sent.push(text);
    },
  });

  if (started) {
    game.engine.start({ startedBy: 'mod' });
    sent.length = 0;
  }

  return {
    ...game,
    say: (text: string, options?: Partial<ChatMessage>) => handle(createMessage(text, options)),
    sent,
  };
}

const moderator = { badges: ['moderator'], userId: 'mod' };

test('attacks whatever the case, spaces and invisible characters', async () => {
  for (const text of ['!attack', '!ATTACK', ' !attack ', '!attack \u{E0000}', '!attack please']) {
    const { engine, say } = createChat({ started: true });

    await say(text);
    assert.equal(engine.getState()?.hp, 288, text);
  }
});

test('ignores the other messages', async () => {
  const { engine, say, sent } = createChat({ started: true });

  for (const text of ['!attackk', 'hello !attack', '!', '', '!constructor']) {
    await say(text);
  }

  await say('!attack', { sourceBroadcasterId: 'other-channel' });
  assert.equal(engine.getState()?.hp, 300);
  assert.deepEqual(sent, []);
  await say('!attack', { sourceBroadcasterId: 'channel' });
  assert.equal(engine.getState()?.hp, 288);
});

test('ignores a message received twice', async () => {
  const { say, sent } = createChat();

  await say('!boss start', { ...moderator, id: 'same' });
  await say('!boss cancel', { ...moderator, id: 'same' });
  assert.equal(sent.length, 1);
});

test('answers an attack offline only, and never during the cooldown', async () => {
  const { engine, say, sent } = createChat({ started: true });

  await say('!attack');
  await say('!attack');
  assert.deepEqual(sent, ['Alice inflige 12 dégâts. Reste 288 PV.']);
  engine.setPhase('live');
  await say('!attack');
  assert.equal(engine.getState()?.hp, 284);
  assert.equal(sent.length, 1);
});

test('the streamer and the moderators can start a boss', async () => {
  for (const badge of ['broadcaster', 'moderator', 'lead_moderator']) {
    const { engine, say, sent } = createChat({ keys: ['cat', 'closet-bug'] });

    await say('!boss start closet-bug 500', { badges: [badge] });
    assert.equal(engine.getState()?.definition.key, 'closet-bug');
    assert.equal(engine.getState()?.maxHp, 500);
    assert.deepEqual(sent, ['Le boss closet-bug apparaît avec 500 PV ! Bonjour Tape !attack pour le combattre.']);
  }
});

test('the boss and its hp are optional', async () => {
  const { engine, say } = createChat();

  await say('!boss start 500', moderator);
  assert.equal(engine.getState()?.maxHp, 500);
  await say('!boss cancel', moderator);
  assert.equal(engine.getState(), null);
  await say('!Boss START', moderator);
  assert.equal(engine.getState()?.maxHp, 300);
});

test('a viewer cannot start or cancel a boss', async () => {
  const { engine, say, sent } = createChat();

  await say('!boss start', { badges: ['vip', 'subscriber'] });
  assert.equal(engine.getState(), null);
  engine.start({ startedBy: 'mod' });
  sent.length = 0;
  await say('!boss cancel');
  assert.ok(engine.getState());
  assert.deepEqual(sent, []);
});

test('explains why a boss does not start', async () => {
  const { say, sent } = createChat();

  for (const text of ['closet-bug abc', '0', '-5', '1e9', 'closet-bug 0x10', 'closet-bug +7', '1.0', 'nope']) {
    await say(`!boss start ${text}`, moderator);
  }

  await say('!boss start', moderator);
  await say('!boss start', moderator);

  const invalid = '@Alice les PV doivent être un nombre entier de 1 à 100000.';

  assert.deepEqual(sent.slice(0, 7), Array(7).fill(invalid));
  assert.equal(sent[7], '@Alice boss inconnu. Disponibles : closet-bug');
  assert.equal(sent[9], '@Alice un boss est déjà là.');
  assert.equal(sent.length, 10);
});

test('gives the state of the fight at most every thirty seconds', async () => {
  const { advance, engine, say, sent } = createChat();

  await say('!boss');
  await say('!boss');
  assert.deepEqual(sent, ['Aucun boss à combattre pour le moment.']);
  engine.start({ startedBy: 'mod' });
  advance(29_999);
  await say('!boss');
  assert.equal(sent.length, 2);
  advance(1);
  await say('!boss');
  assert.equal(sent.at(-1), 'Le boss closet-bug : 300/300 PV.');
});

test('links the accounts', async () => {
  const { links, say, sent } = createChat();
  const result = links.createCode('d1');

  assert.ok(result.status === 'created');
  await say('!link');
  await say(`!link ${result.code}`);
  await say(`!link ${result.code}`);
  assert.match(sent[0], /^@Alice code faux/);
  assert.match(sent[1], /^@Alice tes comptes sont liés/);
  assert.match(sent[2], /^@Alice ce compte Twitch est déjà lié/);
});

test('stays silent for an account that tries too many codes', async () => {
  const { say, sent } = createChat();

  for (let i = 0; i < 8; i++) {
    await say('!link nope');
  }

  assert.equal(sent.length, 5);
});

test('answers a linked account once every thirty seconds', async () => {
  const { advance, linkRepository, now, say, sent } = createChat();

  linkRepository.create('d1', 't1', now());

  for (let i = 0; i < 20; i++) {
    await say('!link x');
  }

  assert.equal(sent.length, 1);
  advance(30_000);
  await say('!link x');
  assert.equal(sent.length, 2);
});

test('writes the names as they are', async () => {
  const { say, sent } = createChat({ started: true });

  await say('!attack', { displayName: 'A&B <c> $t(boss_none) {{hp}}' });
  assert.deepEqual(sent, ['A&B <c> $t(boss_none) {{hp}} inflige 12 dégâts. Reste 288 PV.']);
});

test('counts the combos in the victory', async () => {
  const { engine, linkRepository, now, say, sent } = createChat();

  linkRepository.create('d1', 't1', now());
  engine.start({ hp: 20, startedBy: 'mod' });
  await say('!attack');
  engine.attack({ displayName: 'Alice D', platform: 'discord', userId: 'd1' });
  assert.equal(
    sent.at(-1),
    'Le boss closet-bug est vaincu ! Coup fatal : Alice D. Merci à Alice D. Joueurs en combo : 1.',
  );
});

test('an unexpected error is logged instead of stopping the bot', async () => {
  const error = mock.method(console, 'error', () => {});
  const { database, say } = createChat({ started: true });

  database.close();
  await assert.doesNotReject(say('!attack'));
  assert.equal(error.mock.callCount(), 1);
  mock.restoreAll();
});

test('announces the victory within the size limit of the chat', async () => {
  const { engine, say, sent } = createChat();

  engine.setPhase('live');
  engine.start({ hp: 400, startedBy: 'mod' });

  for (let i = 0; i < 100; i++) {
    await say('!attack', { displayName: `viewer_with_a_long_name_${i}`, userId: `u${i}` });
  }

  const victory = sent.at(-1)!;

  assert.equal(engine.getState(), null);
  assert.ok(victory.length <= 500, `${victory.length}`);
  assert.match(victory, /^Le boss closet-bug est vaincu ! Coup fatal : viewer_with_a_long_name_99\./);
  assert.match(victory, / et \d+ de plus\.$/);
});

test('a chat failure is logged and does not stop the fight', async () => {
  const error = mock.method(console, 'error', () => {});
  const { avatars, engine, links } = createGame();
  const handle = createChatHandler({
    avatars,
    engine,
    getLanguage: () => 'fr',
    links,
    send: async () => {
      throw new Error('offline');
    },
  });

  engine.start({ startedBy: 'mod' });
  await assert.doesNotReject(handle(createMessage('!attack')));
  assert.equal(engine.getState()?.hp, 288);
  assert.equal(error.mock.callCount(), 2);
  mock.restoreAll();
});

test('a moderator turns the avatars off and on, even after a restart', async () => {
  const { avatars, database, say, sent } = createChat();

  await say('!boss avatar off');
  assert.equal(avatars.isEnabled(), true);
  assert.deepEqual(sent, []);
  await say('!boss avatar off', moderator);
  assert.equal(avatars.isEnabled(), false);
  assert.equal(createGame({ database }).avatars.isEnabled(), false);
  await say('!boss avatar', moderator);
  await say('!boss avatar maybe', moderator);
  assert.equal(avatars.isEnabled(), false);
  await say('!boss avatar on', moderator);
  assert.equal(avatars.isEnabled(), true);
  assert.deepEqual(sent, [
    '@Alice avatars désactivés.',
    '@Alice avatars désactivés. Pour changer : !boss avatar on ou !boss avatar off.',
    '@Alice avatars désactivés. Pour changer : !boss avatar on ou !boss avatar off.',
    '@Alice avatars activés.',
  ]);
});
