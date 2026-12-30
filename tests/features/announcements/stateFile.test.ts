import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { StateFile } from '../../../src/features/announcements/stateFile.js';
import type { State } from '../../../src/features/announcements/types.js';

const STATE: State = {
  chaellyn: {
    announced: 'solo',
    lastSeenAt: '2026-12-30T20:01:00.000Z',
    startedAt: '2026-12-30T20:00:00.000Z',
    streamId: 'chaellyn-1',
  },
};

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'announcements-'));
});

afterEach(() => {
  mock.restoreAll();
  rmSync(directory, { force: true, recursive: true });
});

test('reads back the saved state, in a folder it creates', () => {
  const path = join(directory, 'nested', 'state.json');

  new StateFile(path).save(STATE);

  assert.deepEqual(new StateFile(path).load(), STATE);
  assert.deepEqual(readdirSync(join(directory, 'nested')), ['state.json']);
});

test('gives an empty state without a file', () => {
  const error = mock.method(console, 'error', () => {});

  assert.deepEqual(new StateFile(join(directory, 'state.json')).load(), {});
  assert.equal(error.mock.callCount(), 0);
});

for (const content of ['{oops', 'null', '[]', '3']) {
  test(`gives an empty state and logs an error for a file containing ${content}`, () => {
    const error = mock.method(console, 'error', () => {});
    const path = join(directory, 'state.json');

    writeFileSync(path, content);

    assert.deepEqual(new StateFile(path).load(), {});
    assert.equal(error.mock.callCount(), 1);
  });
}
