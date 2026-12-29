import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { connectTwitch, TwitchApi, TwitchListener } from '../../../../src/features/stream-boss/twitch/connect.js';
import { createGame } from '../helpers/game.js';

const settle = () => new Promise((resolve) => setImmediate(resolve));

async function connect({ streams = [true] as (boolean | Error)[] } = {}) {
  const game = createGame();
  const calls: string[] = [];
  const handlers: Record<string, (event: unknown) => void> = {};
  const sent: string[] = [];
  const listen =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push(`${name} ${args.slice(0, -1).join(' ')}`);
      handlers[name] = args.at(-1) as (event: unknown) => void;
    };
  const listener = Object.fromEntries(
    [
      'onChannelChatMessage',
      'onChannelCheer',
      'onChannelFollow',
      'onChannelRaidTo',
      'onChannelSubscription',
      'onChannelSubscriptionGift',
      'onChannelSubscriptionMessage',
      'onStreamOffline',
      'onStreamOnline',
      'onUserSocketReady',
    ].map((name) => [name, listen(name)]),
  );
  const api: TwitchApi = {
    isLive: async () => {
      calls.push('isLive');

      const result = streams.length > 1 ? streams.shift()! : streams[0];

      if (result instanceof Error) {
        throw result;
      }

      return result;
    },
    sendMessage: async (text) => {
      sent.push(text);
    },
  };
  const connection = connectTwitch({
    ...game,
    api,
    botId: 'bot',
    getLanguage: () => 'fr',
    listener: {
      ...listener,
      start: () => calls.push('start'),
      stop: () => calls.push('stop'),
    } as unknown as TwitchListener,
    streamerId: 'me',
  });

  await settle();

  return { ...game, calls, connection, handlers, sent };
}

test('knows whether the stream is live before listening to the chat', async () => {
  const { calls, connection, engine, handlers, sent } = await connect();

  assert.equal(calls[0], 'isLive');
  assert.ok(calls.includes('onChannelChatMessage me bot'));
  assert.ok(calls.includes('onChannelFollow me bot'));
  assert.equal(calls.at(-1), 'start');
  handlers.onChannelChatMessage({
    badges: { moderator: '1' },
    broadcasterId: 'me',
    chatterDisplayName: 'Mod',
    chatterId: 'm1',
    messageId: '1',
    messageText: '!boss start',
    sourceBroadcasterId: null,
  });
  await settle();
  assert.equal(engine.getState()?.phase, 'live');
  assert.match(sent[0], /^Le boss bug apparaît/);
  connection.stop();
  assert.equal(calls.at(-1), 'stop');
});

test('tries again when Twitch does not answer at the start', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const error = mock.method(console, 'error', () => {});
  const { calls, connection } = await connect({ streams: [new Error('down'), true] });

  assert.deepEqual(calls, ['isLive']);
  t.mock.timers.tick(30_000);
  await settle();
  assert.equal(calls.at(-1), 'start');
  assert.equal(error.mock.callCount(), 1);
  connection.stop();
  mock.restoreAll();
});

test('turns each Twitch event into a support', async () => {
  const { connection, engine, handlers } = await connect();
  const supports: unknown[] = [];
  const person = { userDisplayName: 'Fan', userId: 'f1' };

  engine.on('boss-supported', (_, { displayName, type, userId, ...rest }) =>
    supports.push([type, displayName, userId, 'count' in rest ? rest.count : null]),
  );
  engine.start({ hp: 1000, startedBy: 'mod' });
  handlers.onChannelFollow({ ...person, followDate: new Date(0) });
  handlers.onChannelSubscription({ ...person, isGift: false });
  handlers.onChannelSubscription({ ...person, isGift: true });
  handlers.onChannelSubscriptionMessage(person);
  handlers.onChannelSubscriptionGift({ amount: 5, gifterDisplayName: 'Santa', gifterId: 's1' });
  handlers.onChannelSubscriptionGift({ amount: 1, gifterDisplayName: null, gifterId: null });
  handlers.onChannelCheer({ bits: 100, userDisplayName: null, userId: null });
  handlers.onChannelRaidTo({ raidingBroadcasterDisplayName: 'Raider', raidingBroadcasterId: 'r1', viewers: 12 });
  assert.deepEqual(supports, [
    ['follow', 'Fan', 'f1', null],
    ['sub', 'Fan', 'f1', null],
    ['sub', 'Fan', 'f1', null],
    ['gift', 'Santa', 's1', 5],
    ['gift', null, null, 1],
    ['bits', null, null, 100],
    ['raid', 'Raider', 'r1', 12],
  ]);
  connection.stop();
});

test('an error in a support is logged instead of stopping the bot', async () => {
  const { connection, database, handlers } = await connect();
  const error = mock.method(console, 'error', () => {});

  database.close();
  assert.doesNotThrow(() => handlers.onChannelCheer({ bits: 100, userDisplayName: null, userId: null }));
  assert.equal(error.mock.callCount(), 1);
  mock.restoreAll();
  connection.stop();
});
