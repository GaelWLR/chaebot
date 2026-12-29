import { randomUUID } from 'crypto';

import type { BossEngine } from '../boss/engine.js';
import { Support } from '../boss/types.js';
import type { TwitchListener } from './connect.js';

/**
 * Turn the follows, subs, bits and raids of the channel into special hits
 */
export function listenToSupports({
  botId,
  engine,
  listener,
  streamerId,
}: {
  botId: string;
  engine: BossEngine;
  listener: TwitchListener;
  streamerId: string;
}): void {
  const support = (event: Support) => {
    try {
      engine.support(event);
    } catch (error) {
      console.error(`Twitch ${event.type} not counted:`, error);
    }
  };

  listener.onChannelCheer(streamerId, ({ bits, userDisplayName, userId }) =>
    support({ count: bits, displayName: userDisplayName, eventId: randomUUID(), type: 'bits', userId }),
  );
  listener.onChannelFollow(streamerId, botId, ({ followDate, userDisplayName, userId }) =>
    support({
      displayName: userDisplayName,
      eventId: `follow:${userId}:${followDate.getTime()}`,
      type: 'follow',
      userId,
    }),
  );
  listener.onChannelRaidTo(streamerId, ({ raidingBroadcasterDisplayName, raidingBroadcasterId, viewers }) =>
    support({
      count: viewers,
      displayName: raidingBroadcasterDisplayName,
      eventId: randomUUID(),
      type: 'raid',
      userId: raidingBroadcasterId,
    }),
  );
  listener.onChannelSubscription(streamerId, ({ isGift, userDisplayName, userId }) => {
    if (!isGift) {
      support({ displayName: userDisplayName, eventId: randomUUID(), type: 'sub', userId });
    }
  });
  listener.onChannelSubscriptionGift(streamerId, ({ amount, gifterDisplayName, gifterId }) =>
    support({ count: amount, displayName: gifterDisplayName, eventId: randomUUID(), type: 'gift', userId: gifterId }),
  );
  listener.onChannelSubscriptionMessage(streamerId, ({ userDisplayName, userId }) =>
    support({ displayName: userDisplayName, eventId: randomUUID(), type: 'sub', userId }),
  );
}
