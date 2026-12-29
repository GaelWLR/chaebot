import { HttpStatusCodeError } from '@twurple/api-call';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspect } from 'node:util';

import { hideSecrets } from '../../../../src/features/stream-boss/twitch/errors.js';

test('a Twitch error never shows the secrets of the request', () => {
  const url = 'token?client_secret=fake-client-secret&refresh_token=fake-refresh-token';
  const http = new HttpStatusCodeError(
    400,
    'Bad Request',
    url,
    'POST',
    '{"status":400,"message":"invalid client"}',
    true,
  );

  for (const error of [http, new Error('wrapped', { cause: http })]) {
    assert.doesNotMatch(inspect(hideSecrets(error)), /fake-client-secret|fake-refresh-token/);
  }

  assert.equal(hideSecrets(http).message, 'Twitch answered 400: invalid client');
  assert.equal(
    hideSecrets(new Error('fetch failed client_secret=fake-client-secret&x=1')).message,
    'fetch failed client_secret=***&x=1',
  );
  assert.equal(hideSecrets('nope').message, 'nope');
});
