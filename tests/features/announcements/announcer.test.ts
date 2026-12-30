import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { createAnnouncer } from '../../../src/features/announcements/announcer.js';
import { StateFile } from '../../../src/features/announcements/stateFile.js';
import type { Announcement, Channel, Stream } from '../../../src/features/announcements/types.js';

const START = Date.parse('2026-12-30T20:00:00Z');
const MINUTE = 60_000;

let directory: string;
let stateFile: StateFile;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'announcements-'));
  stateFile = new StateFile(join(directory, 'state.json'));
});

afterEach(() => {
  mock.restoreAll();
  rmSync(directory, { force: true, recursive: true });
});

function live(channel: Channel): Stream {
  return { channel, game: 'Game', id: `${channel}-1`, startedAt: new Date(START), title: 'Playing' };
}

function setup(streams: Stream[] = [live('chaellyn')], file: Pick<StateFile, 'load' | 'save'> = stateFile) {
  let time = START;
  const getStreams = mock.fn(async () => streams);
  const send = mock.fn(async (_announcement: Announcement) => {});
  const announcer = createAnnouncer({
    getStreams,
    now: () => new Date((time += MINUTE)),
    send,
    stateFile: file,
  });
  const sent = () => send.mock.calls.map(({ arguments: [{ kind, stream }] }) => `${kind} ${stream.channel}`);

  return { announcer, getStreams, send, sent };
}

test('sends one announcement for two checks of the same live', async () => {
  const { announcer, sent } = setup();

  await announcer.check();
  await announcer.check();

  assert.deepEqual(sent(), ['solo chaellyn']);
});

test('sends nothing again after a restart', async () => {
  await setup().announcer.check();

  const { announcer, sent } = setup();
  await announcer.check();

  assert.deepEqual(sent(), []);
});

test('keeps the state when the streams cannot be read', async () => {
  const error = mock.method(console, 'error', () => {});
  const { announcer, getStreams, sent } = setup();

  await announcer.check();
  const before = stateFile.load();

  getStreams.mock.mockImplementationOnce(async () => {
    throw new Error('Twitch is down');
  });
  await announcer.check();

  assert.deepEqual(stateFile.load(), before);
  assert.equal(error.mock.callCount(), 1);

  await announcer.check();

  assert.deepEqual(sent(), ['solo chaellyn']);
});

test('sends again at the next check an announcement which failed', async () => {
  const error = mock.method(console, 'error', () => {});
  const { announcer, send, sent } = setup();

  send.mock.mockImplementationOnce(async () => {
    throw new Error('Discord is down');
  });
  await announcer.check();

  assert.equal(stateFile.load().chaellyn?.announced, null);

  await announcer.check();
  await announcer.check();

  assert.deepEqual(sent(), ['solo chaellyn', 'solo chaellyn']);
  assert.equal(error.mock.callCount(), 1);
});

test('sends the other announcements when one fails, then only the failed one', async () => {
  mock.method(console, 'error', () => {});
  const { announcer, send, sent } = setup([live('chaellyn'), live('galateafr')]);

  send.mock.mockImplementationOnce(async () => {
    throw new Error('Discord is down');
  });
  await announcer.check();

  assert.deepEqual(sent(), ['solo chaellyn', 'solo galateafr']);

  await announcer.check();

  assert.deepEqual(sent(), ['solo chaellyn', 'solo galateafr', 'solo chaellyn']);
});

test('saves after each announcement sent', async () => {
  const { announcer, send } = setup([live('chaellyn'), live('galateafr')]);
  const saved: unknown[] = [];

  send.mock.mockImplementation(async () => {
    saved.push(stateFile.load().chaellyn?.announced);
  });
  await announcer.check();

  assert.deepEqual(saved, [undefined, 'solo']);
});

test('keeps the state in memory when it cannot be saved', async () => {
  const error = mock.method(console, 'error', () => {});
  const { announcer, sent } = setup(undefined, {
    load: () => ({}),
    save: () => {
      throw new Error('Disk is full');
    },
  });

  await announcer.check();
  await announcer.check();

  assert.deepEqual(sent(), ['solo chaellyn']);
  assert.ok(error.mock.callCount() > 0);
});
