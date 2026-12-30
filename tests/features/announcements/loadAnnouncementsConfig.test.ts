import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadAnnouncementsConfig } from '../../../src/features/announcements/loadAnnouncementsConfig.js';

const env = {
  ANNOUNCEMENTS_CHAELLYN_ROLE_ID: 'chaellyn',
  ANNOUNCEMENTS_CHANNEL_ID: 'channel',
  ANNOUNCEMENTS_DUO_ROLE_ID: 'duo',
  ANNOUNCEMENTS_GALATEA_ROLE_ID: 'galatea',
  TWITCH_CLIENT_ID: 'id',
  TWITCH_CLIENT_SECRET: 'hidden',
};

test('stays disabled without any announcements variable', () => {
  assert.deepEqual(
    loadAnnouncementsConfig({
      ...env,
      ANNOUNCEMENTS_CHAELLYN_ROLE_ID: '',
      ANNOUNCEMENTS_CHANNEL_ID: '',
      ANNOUNCEMENTS_DUO_ROLE_ID: '',
      ANNOUNCEMENTS_GALATEA_ROLE_ID: '',
    }),
    { status: 'disabled' },
  );
});

test('reads every setting', () => {
  assert.deepEqual(loadAnnouncementsConfig(env), {
    config: {
      channelId: 'channel',
      clientId: 'id',
      clientSecret: 'hidden',
      roles: { chaellyn: 'chaellyn', duo: 'duo', galateafr: 'galatea' },
    },
    status: 'enabled',
  });
});

test('names what is missing', () => {
  for (const name of ['ANNOUNCEMENTS_DUO_ROLE_ID', 'TWITCH_CLIENT_SECRET']) {
    assert.deepEqual(loadAnnouncementsConfig({ ...env, [name]: '' }), {
      problems: [`${name} is missing`],
      status: 'invalid',
    });
  }
});
