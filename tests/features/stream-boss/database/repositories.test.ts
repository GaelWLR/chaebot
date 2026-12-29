import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { openDatabase } from '../../../../src/features/stream-boss/database/database.js';
import {
  BossRepository,
  LinkRepository,
  TokenRepository,
} from '../../../../src/features/stream-boss/database/repositories.js';

const boss = { bossKey: 'bug', hp: 10, startedAt: new Date(0), startedBy: 'gael' };

test('creates the folder and keeps the data when reopened', () => {
  const directory = mkdtempSync(join(tmpdir(), 'database-'));
  const path = join(directory, 'nested', 'bot.sqlite');
  const first = openDatabase(path);

  new BossRepository(first).create(boss);
  first.close();

  const second = openDatabase(path);

  assert.equal(new BossRepository(second).findActive()?.bossKey, 'bug');
  second.close();
  rmSync(directory, { recursive: true });
});

test('allows a single active boss', () => {
  const bosses = new BossRepository(openDatabase(':memory:'));
  const id = bosses.create(boss);

  assert.throws(() => bosses.create(boss), /UNIQUE/);
  bosses.end(id, 'cancelled', new Date(1));
  assert.doesNotThrow(() => bosses.create(boss));
});

test('links an account only once on each side', () => {
  const links = new LinkRepository(openDatabase(':memory:'));

  links.create('d1', 't1', new Date(0));
  assert.throws(() => links.create('d1', 't2', new Date(0)), /UNIQUE/);
  assert.throws(() => links.create('d2', 't1', new Date(0)), /UNIQUE/);
});

test('refuses the same code for two people', () => {
  const links = new LinkRepository(openDatabase(':memory:'));

  links.saveCode('d1', '000001', new Date(0));
  assert.throws(() => links.saveCode('d2', '000001', new Date(0)), /UNIQUE/);
});

test('replaces the saved token', () => {
  const tokens = new TokenRepository(openDatabase(':memory:'));
  const token = {
    accessToken: 'a',
    expiresIn: 1,
    obtainmentTimestamp: 2,
    refreshToken: 'r',
    scope: ['user:read:chat'],
  };

  assert.equal(tokens.find('1'), null);
  tokens.save('1', token);
  tokens.save('1', { ...token, accessToken: 'b' });
  assert.deepEqual(tokens.find('1'), { ...token, accessToken: 'b' });
});
