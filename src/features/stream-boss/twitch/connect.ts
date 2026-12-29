import type { EventSubWsListener } from '@twurple/eventsub-ws';

import type { BossEngine } from '../boss/engine.js';
import type { LinkService } from '../boss/links.js';
import type { AvatarSwitch } from '../overlay/avatarSwitch.js';
import { createChatHandler } from './commands.js';
import { LiveState } from './liveState.js';
import { listenToSupports } from './supports.js';

const RETRY_MS = 30_000;

export type TwitchApi = { isLive: () => Promise<boolean>; sendMessage: (text: string) => Promise<void> };

export type TwitchListener = Pick<
  EventSubWsListener,
  | 'onChannelChatMessage'
  | 'onChannelCheer'
  | 'onChannelFollow'
  | 'onChannelRaidTo'
  | 'onChannelSubscription'
  | 'onChannelSubscriptionGift'
  | 'onChannelSubscriptionMessage'
  | 'onStreamOffline'
  | 'onStreamOnline'
  | 'onUserSocketReady'
  | 'start'
  | 'stop'
>;

/**
 * Plug the game into the chat and the events of a Twitch channel
 */
export function connectTwitch({
  api,
  avatars,
  botId,
  engine,
  getLanguage,
  links,
  listener,
  streamerId,
}: {
  api: TwitchApi;
  avatars: AvatarSwitch;
  botId: string;
  engine: BossEngine;
  getLanguage: () => string;
  links: LinkService;
  listener: TwitchListener;
  streamerId: string;
}): { stop: () => void } {
  const handleMessage = createChatHandler({ avatars, engine, getLanguage, links, send: api.sendMessage });
  const live = new LiveState({ onChange: (phase) => engine.setPhase(phase) });
  let retryTimer: NodeJS.Timeout | undefined;
  let stopped = false;

  const refreshLive = async () => {
    try {
      const isLive = await api.isLive();

      if (!stopped) {
        live[isLive ? 'online' : 'offline']();
      }

      return true;
    } catch (error) {
      console.error('Twitch stream state not found:', error);

      return false;
    }
  };

  const listen = () => {
    listener.onChannelChatMessage(streamerId, botId, (event) =>
      handleMessage({
        badges: Object.keys(event.badges),
        broadcasterId: event.broadcasterId,
        displayName: event.chatterDisplayName,
        id: event.messageId,
        sourceBroadcasterId: event.sourceBroadcasterId,
        text: event.messageText,
        userId: event.chatterId,
      }),
    );
    listener.onStreamOffline(streamerId, () => live.offline());
    listener.onStreamOnline(streamerId, () => live.online());
    listenToSupports({ botId, engine, listener, streamerId });
    listener.onUserSocketReady((userId) => {
      if (userId === streamerId) {
        void refreshLive();
      }
    });
    listener.start();
  };

  const start = async () => {
    const isKnown = await refreshLive();

    if (stopped) {
      return;
    }

    if (isKnown) {
      listen();
    } else {
      retryTimer = setTimeout(start, RETRY_MS);
    }
  };

  void start();

  return {
    stop: () => {
      stopped = true;
      clearTimeout(retryTimer);
      live.stop();
      listener.stop();
    },
  };
}
