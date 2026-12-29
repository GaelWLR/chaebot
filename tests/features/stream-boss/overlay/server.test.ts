import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { loadCatalog } from '../../../../src/features/stream-boss/boss/catalog.js';
import { startOverlayServer } from '../../../../src/features/stream-boss/overlay/server.js';
import { createGame, twitch } from '../helpers/game.js';

const token = 'secret';
let game: ReturnType<typeof createGame>;
let server: Awaited<ReturnType<typeof startOverlayServer>>;

const url = (path: string) => `http://127.0.0.1:${server.port}${path}`;

const getRawStatus = (path: string) =>
  new Promise((resolve) => {
    get({ host: '127.0.0.1', path, port: server.port }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
  });

async function* readEvents(response: Response) {
  const decoder = new TextDecoder();
  let buffer = '';

  for await (const chunk of response.body!) {
    buffer += decoder.decode(chunk, { stream: true });

    const blocks = buffer.split('\n\n');

    buffer = blocks.pop()!;

    for (const block of blocks) {
      const [, event, data] = block.match(/^event: (.+)\ndata: (.+)$/) ?? [];

      if (event) {
        yield { data: JSON.parse(data), event };
      }
    }
  }
}

beforeEach(async () => {
  game = createGame();
  server = await startOverlayServer({
    avatars: game.avatars,
    catalog: loadCatalog('bosses'),
    engine: game.engine,
    getAvatarUrl: async ({ platform, userId }) => {
      if (userId === 'broken') {
        throw new Error('Twitch is down');
      }

      return userId === 't1' ? `https://cdn.test/${platform}.png` : null;
    },
    getLanguage: () => 'fr',
    port: 0,
    token,
  });
});

afterEach(() => server.close());

test('hides the overlay without the right token', async () => {
  for (const path of ['/overlay', '/overlay?token=wrong!', '/overlay?token=', '/overlay/events', '/nope']) {
    assert.equal((await fetch(url(path))).status, 404, path);
  }

  const response = await fetch(url(`/overlay?token=${token}`));

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type')!, /text\/html/);
});

test('answers the health check', async () => {
  assert.equal((await fetch(url('/health'))).status, 200);
});

test('only serves the images of the catalog', async () => {
  const response = await fetch(url('/bosses/training-dummy/image.svg'));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/svg+xml');
  assert.equal(await getRawStatus('/bosses/../package.json/image.svg'), 404);
  assert.equal(await getRawStatus('/bosses/%2e%2e/image.svg'), 404);
  assert.equal(await getRawStatus('/bosses/%/image.svg'), 404);
  assert.equal(await getRawStatus('//'), 404);
  assert.equal(await getRawStatus('/bosses/unknown/image.svg'), 404);
});

test('serves the drawing of the viewers', async () => {
  const response = await fetch(url('/overlay/viewer.svg'));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/svg+xml');
  const drawing = await response.text();

  for (const id of ['arrow', 'avatar', 'axe', 'bow', 'face', 'spear', 'string', 'swoosh', 'sword', 'weapon']) {
    assert.ok(drawing.includes(`id="${id}"`), id);
  }
});

test('redirects to the avatar of a player, only with the token', async () => {
  const error = mock.method(console, 'error', () => {});
  const get = (path: string) => fetch(url(path), { redirect: 'manual' });
  const response = await get(`/avatars/twitch/t1?token=${token}`);

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://cdn.test/twitch.png');
  assert.equal((await get('/avatars/twitch/t1')).status, 404);
  assert.equal((await get(`/avatars/twitch/unknown?token=${token}`)).status, 404);
  assert.equal((await get(`/avatars/other/t1?token=${token}`)).status, 404);
  assert.equal(error.mock.callCount(), 0);
  assert.equal((await get(`/avatars/twitch/broken?token=${token}`)).status, 404);
  assert.equal(error.mock.callCount(), 1);
  mock.restoreAll();
});

test('hides the avatars at once when they are turned off', async () => {
  game.engine.start({ startedBy: 'mod' });

  const events = readEvents(await fetch(url(`/overlay/events?token=${token}`)));
  const next = async () => (await events.next()).value!;

  await next();
  game.avatars.set(false);
  assert.deepEqual(await next(), { data: { enabled: false }, event: 'avatars' });
  game.engine.attack(twitch);
  assert.equal((await next()).data.attack.avatar, null);
  game.engine.support({ displayName: 'Fan', eventId: '1', type: 'sub', userId: 'f1' });
  assert.equal((await next()).data.support.avatar, null);
  assert.equal((await fetch(url(`/avatars/twitch/t1?token=${token}`), { redirect: 'manual' })).status, 404);
  game.avatars.set(true);
  assert.deepEqual(await next(), { data: { enabled: true }, event: 'avatars' });
});

test('sends the state first, then each step of the fight', async () => {
  const events = readEvents(await fetch(url(`/overlay/events?token=${token}`)));
  const next = async () => (await events.next()).value!;

  assert.deepEqual(await next(), { data: null, event: 'state' });
  game.engine.setPhase('live');
  game.engine.start({ hp: 6, startedBy: 'mod' });

  const started = await next();

  assert.equal(started.event, 'started');
  assert.equal(started.data.state.name, 'Le boss bug');
  assert.equal(started.data.line, 'Bonjour');
  game.rolls.push(20, 8, 8);
  game.engine.attack(twitch);

  const attack = await next();

  assert.equal(attack.event, 'attack');
  assert.equal(attack.data.state.hp, 0);
  assert.deepEqual(attack.data.attack, {
    avatar: '/avatars/twitch/t1',
    combo: false,
    damage: 6,
    displayName: 'alice_ttv',
    label: 'Critique !',
    outcome: 'critical',
    platform: 'twitch',
  });

  const defeated = await next();

  assert.equal(defeated.event, 'defeated');
  assert.equal(defeated.data.finisher, 'alice_ttv');
  assert.equal(defeated.data.label, 'Vaincu !');
  assert.equal(defeated.data.participants, 'alice_ttv');
  assert.equal(defeated.data.combo, null);
});

test('sends the supports with their label and their characters', async () => {
  game.engine.start({ hp: 300, startedBy: 'mod' });

  const events = readEvents(await fetch(url(`/overlay/events?token=${token}`)));

  await events.next();
  game.engine.support({ count: 25, displayName: 'Raider', eventId: '1', type: 'raid', userId: 'r1' });
  game.engine.support({ count: 100, displayName: null, eventId: '2', type: 'bits', userId: null });

  const raid = (await events.next()).value!;

  assert.equal(raid.event, 'support');
  assert.equal(raid.data.state.hp, 285);
  assert.deepEqual(raid.data.support, {
    avatar: '/avatars/twitch/r1',
    characters: 11,
    critical: false,
    damage: 15,
    displayName: 'Raider',
    label: 'Raid : 25 !',
    type: 'raid',
  });

  const bits = (await events.next()).value!;

  assert.equal(bits.data.support.avatar, null);
  assert.equal(bits.data.support.displayName, 'Anonyme');
  assert.equal(bits.data.support.label, '100 bits !');
});

test('a new page gets the current fight, and a cancelled one disappears', async () => {
  game.engine.start({ startedBy: 'mod' });

  const events = readEvents(await fetch(url(`/overlay/events?token=${token}`)));
  const state = (await events.next()).value!;

  assert.equal(state.data.hp, 300);
  assert.equal(state.data.image, '/bosses/bug/image.svg');
  game.engine.cancel();
  assert.deepEqual((await events.next()).value, { data: null, event: 'state' });
});

test('closing ends the open streams', async () => {
  const events = readEvents(await fetch(url(`/overlay/events?token=${token}`)));

  await events.next();
  await server.close();
  await assert.doesNotReject(events.next());
});

test('closing does not wait for a stalled client', async () => {
  const socket = connect(server.port, '127.0.0.1');

  socket.on('error', () => {});
  await new Promise((resolve) => socket.once('connect', resolve));
  socket.write('GET /health HTTP/1.1\r\nHost: x\r\n');
  await new Promise((resolve) => setTimeout(resolve, 50));

  const start = Date.now();

  await server.close();
  assert.ok(Date.now() - start < 1500);
  socket.destroy();
});

test('an unexpected error answers 500 instead of stopping the bot', async () => {
  const error = mock.method(console, 'error', () => {});

  game.database.close();
  assert.equal((await fetch(url(`/overlay/events?token=${token}`))).status, 500);
  assert.equal(error.mock.callCount(), 1);
  mock.restoreAll();
});

test('an interrupted download closes the file', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'overlay-'));
  const imagePath = join(directory, 'image.svg');

  writeFileSync(imagePath, Buffer.alloc(8_000_000));

  const other = await startOverlayServer({
    avatars: game.avatars,
    catalog: new Map([['big', { ...game.catalog.get('bug')!, imagePath }]]),
    engine: game.engine,
    getLanguage: () => 'fr',
    port: 0,
    token,
  });
  const countFiles = () => readdirSync('/dev/fd').length;
  const before = countFiles();

  for (let i = 0; i < 20; i++) {
    await new Promise<void>((resolve) => {
      get({ host: '127.0.0.1', path: '/bosses/big/image.svg', port: other.port }, (response) => {
        response.destroy();
        resolve();
      });
    });
  }

  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.ok(countFiles() - before < 5, `${countFiles() - before} files left open`);
  await other.close();
  rmSync(directory, { recursive: true });
});
