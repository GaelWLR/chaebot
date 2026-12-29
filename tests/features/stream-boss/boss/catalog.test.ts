import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { loadCatalog } from '../../../../src/features/stream-boss/boss/catalog.js';

const valid = {
  hp: 300,
  lines: { defeat: { en: 'a', fr: 'b' }, spawn: { en: 'c', fr: 'd' } },
  name: { en: 'Bug', fr: 'Bogue' },
};

let directory: string;

const addBoss = (key: string, content: string, image = true) => {
  mkdirSync(join(directory, key));
  writeFileSync(join(directory, key, 'boss.json'), content);

  if (image) {
    writeFileSync(join(directory, key, 'image.svg'), '');
  }
};

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'catalog-'));
});

afterEach(() => {
  mock.restoreAll();
  rmSync(directory, { recursive: true });
});

test('loads a valid boss', () => {
  addBoss('bug', JSON.stringify(valid));

  assert.deepEqual(loadCatalog(directory).get('bug'), {
    ...valid,
    imagePath: join(directory, 'bug', 'image.svg'),
    key: 'bug',
  });
});

test('ignores invalid bosses, says why and keeps the others', () => {
  const error = mock.method(console, 'error', () => {});

  addBoss('500', JSON.stringify(valid));
  addBoss('Upper Case', JSON.stringify(valid));
  addBoss('broken', '{');
  addBoss('no-french', JSON.stringify({ ...valid, name: { en: 'Bug' } }));
  addBoss('no-image', JSON.stringify(valid), false);
  addBoss('no-lines', JSON.stringify({ ...valid, lines: undefined }));
  addBoss('null', 'null');
  addBoss('too-weak', JSON.stringify({ ...valid, hp: 0 }));
  addBoss('too-strong', JSON.stringify({ ...valid, hp: 100_001 }));
  addBoss('valid', JSON.stringify(valid));

  assert.deepEqual([...loadCatalog(directory).keys()], ['valid']);
  assert.equal(error.mock.callCount(), 9);
});

test('returns an empty catalog without a folder', () => {
  mock.method(console, 'error', () => {});

  assert.equal(loadCatalog(join(directory, 'missing')).size, 0);
});
