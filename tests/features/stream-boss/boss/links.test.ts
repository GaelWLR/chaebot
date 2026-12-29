import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LinkService } from '../../../../src/features/stream-boss/boss/links.js';
import { createGame, discord, MINUTE, twitch } from '../helpers/game.js';

const getCode = (links: LinkService, userId = 'd1') => {
  const result = links.createCode(userId);

  assert.ok(result.status === 'created');

  return result.code;
};

const wrong = (code: string) => (code === '000000' ? '000001' : '000000');

test('links with a six digit code, once', () => {
  const { linkRepository, links } = createGame();
  const code = getCode(links);

  assert.match(code, /^\d{6}$/);
  assert.equal(links.redeem({ code, twitchUserId: 't1' }), 'linked');
  assert.deepEqual(linkRepository.findLinked({ platform: 'twitch', userId: 't1' }), {
    platform: 'discord',
    userId: 'd1',
  });
  assert.equal(links.redeem({ code, twitchUserId: 't2' }), 'invalid');
  assert.equal(links.createCode('d1').status, 'already-linked');
});

test('keeps the leading zeros and retries when the code is taken', () => {
  const { linkRepository, now } = createGame();
  const codes = ['000042', '000042', '000043'];
  const links = new LinkService({ generateCode: () => codes.shift()!, links: linkRepository, now });

  assert.equal(getCode(links, 'd1'), '000042');
  assert.equal(getCode(links, 'd2'), '000043');
});

test('a code expires after ten minutes and is replaced by the next one', () => {
  const { advance, linkRepository, now } = createGame();
  const codes = ['111111', '222222', '333333'];
  const links = new LinkService({ generateCode: () => codes.shift()!, links: linkRepository, now });

  const first = getCode(links);
  const second = getCode(links);

  assert.equal(links.redeem({ code: first, twitchUserId: 't1' }), 'invalid');
  advance(10 * MINUTE);
  assert.equal(links.redeem({ code: second, twitchUserId: 't1' }), 'invalid');
  assert.equal(links.redeem({ code: getCode(links), twitchUserId: 't1' }), 'linked');
});

test('refuses a Twitch account that is already linked, without using the code', () => {
  const { links } = createGame();

  links.redeem({ code: getCode(links), twitchUserId: 't1' });

  const code = getCode(links, 'd2');

  assert.equal(links.redeem({ code, twitchUserId: 't1' }), 'already-linked');
  assert.equal(links.redeem({ code, twitchUserId: 't2' }), 'linked');
});

test('blocks an account for ten minutes after five wrong codes', () => {
  const { advance, links } = createGame();
  const code = getCode(links);

  for (let i = 0; i < 5; i++) {
    assert.equal(links.redeem({ code: wrong(code), twitchUserId: 't1' }), 'invalid');
  }

  assert.equal(links.redeem({ code, twitchUserId: 't1' }), 'throttled');
  advance(10 * MINUTE);
  assert.equal(links.redeem({ code: getCode(links), twitchUserId: 't1' }), 'linked');
});

test('the block lasts ten minutes from the fifth wrong code', () => {
  const { advance, links } = createGame();

  for (let i = 0; i < 4; i++) {
    links.redeem({ code: 'nope', twitchUserId: 't1' });
  }

  advance(9 * MINUTE);
  links.redeem({ code: 'nope', twitchUserId: 't1' });
  advance(9 * MINUTE);
  assert.equal(links.redeem({ code: getCode(links), twitchUserId: 't1' }), 'throttled');
  advance(MINUTE);
  assert.equal(links.redeem({ code: getCode(links), twitchUserId: 't1' }), 'linked');
});

test('unlinking keeps the attacks and allows a new link', () => {
  const { engine, links } = createGame();

  links.redeem({ code: getCode(links), twitchUserId: 't1' });
  engine.start({ startedBy: 'mod' });
  engine.attack(twitch);
  engine.attack(discord);
  assert.equal(links.unlink('d1'), true);
  assert.equal(links.unlink('d1'), false);
  assert.equal(engine.getState()?.recentAttacks.length, 2);
  assert.equal(links.redeem({ code: getCode(links), twitchUserId: 't1' }), 'linked');
});
