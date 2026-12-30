import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadBossConfig } from '../../../src/features/stream-boss/loadBossConfig.js';

const env = { OVERLAY_TOKEN: 'secret', TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: 'hidden' };

test('stays disabled without any variable', () => {
  assert.deepEqual(loadBossConfig({}), { status: 'disabled' });
  assert.deepEqual(loadBossConfig({ OVERLAY_TOKEN: '', TWITCH_CLIENT_ID: '' }), { status: 'disabled' });
});

test('names what is missing or wrong', () => {
  assert.deepEqual(loadBossConfig({ ...env, TWITCH_CLIENT_SECRET: '' }), {
    problems: ['TWITCH_CLIENT_SECRET is missing'],
    status: 'invalid',
  });
  assert.deepEqual(loadBossConfig({ ...env, OVERLAY_PORT: 'abc' }), {
    problems: ['OVERLAY_PORT must be a port number'],
    status: 'invalid',
  });
});

test('uses port 3000 by default', () => {
  const config = { clientId: 'id', clientSecret: 'hidden', guildId: null, overlayPort: 3000, overlayToken: 'secret' };

  assert.deepEqual(loadBossConfig(env), { config, status: 'enabled' });
  assert.deepEqual(loadBossConfig({ ...env, DISCORD_GUILD_ID: 'g', OVERLAY_PORT: '4000' }), {
    config: { ...config, guildId: 'g', overlayPort: 4000 },
    status: 'enabled',
  });
});

test('stays disabled with the Twitch variables alone', () => {
  assert.deepEqual(loadBossConfig({ TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: 'hidden' }), { status: 'disabled' });
});
