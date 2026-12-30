import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toStream } from '../../../src/features/announcements/twitch.js';

const HELIX_STREAM = {
  gameName: 'Darktide',
  id: '42',
  startDate: new Date('2026-12-30T20:00:00Z'),
  title: 'Playing',
  userName: 'chaellyn',
};

test('maps a Twitch stream', () => {
  assert.deepEqual(toStream(HELIX_STREAM), {
    channel: 'chaellyn',
    game: 'Darktide',
    id: '42',
    startedAt: new Date('2026-12-30T20:00:00Z'),
    title: 'Playing',
  });
});

test('writes the channel in lower case', () => {
  assert.equal(toStream({ ...HELIX_STREAM, userName: 'GalateaFR' }).channel, 'galateafr');
});
