import assert from 'node:assert/strict';
import { test } from 'node:test';

import { openDatabase } from '../../../../src/features/stream-boss/database/database.js';
import { SettingRepository, TokenRepository } from '../../../../src/features/stream-boss/database/repositories.js';
import { Accounts, SCOPES } from '../../../../src/features/stream-boss/twitch/accounts.js';

const createToken = (userId: string) => ({
  accessToken: `access-${userId}`,
  expiresIn: 1,
  obtainmentTimestamp: 2,
  refreshToken: `refresh-${userId}`,
  scope: [],
  userId,
});

const createAccounts = () => {
  const database = openDatabase(':memory:');

  return new Accounts(new SettingRepository(database), new TokenRepository(database));
};

test('lists the accounts that still have to be authorized', () => {
  const accounts = createAccounts();

  assert.deepEqual(accounts.load(), { missing: ['bot', 'streamer'], status: 'incomplete' });
  accounts.save('bot', createToken('b'));
  assert.deepEqual(accounts.load(), { missing: ['streamer'], status: 'incomplete' });
  accounts.save('streamer', createToken('s'));
  assert.deepEqual(accounts.load(), { botId: 'b', status: 'ready', streamerId: 's' });
});

test('refuses the same account for both roles, a frequent mistake', () => {
  const accounts = createAccounts();

  accounts.save('bot', createToken('b'));
  assert.throws(() => accounts.save('streamer', createToken('b')), /already the bot/);
  assert.deepEqual(accounts.load(), { missing: ['streamer'], status: 'incomplete' });
});

test('one account can play both roles on purpose', () => {
  const accounts = createAccounts();

  accounts.save('both', createToken('s'));
  assert.deepEqual(accounts.load(), { botId: 's', status: 'ready', streamerId: 's' });
  assert.deepEqual(new Set(SCOPES.both), new Set([...SCOPES.bot, ...SCOPES.streamer]));
});
