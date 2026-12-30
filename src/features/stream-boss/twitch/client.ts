import { ApiClient } from '@twurple/api';
import { HttpStatusCodeError } from '@twurple/api-call';
import { RefreshingAuthProvider } from '@twurple/auth';
import { EventSubWsListener } from '@twurple/eventsub-ws';

import type { TokenRepository } from '../database/repositories.js';
import type { TwitchApi } from './connect.js';
import { hideSecrets } from '../../../core/utils/hideSecrets.js';

const LOGGER = { minLevel: 'critical' } as const;
const RETRY_MS = 60_000;

/**
 * Create the Twitch clients of the bot and of the streamer
 */
export function createTwitchClients({
  botId,
  clientId,
  clientSecret,
  streamerId,
  tokens,
}: {
  botId: string;
  clientId: string;
  clientSecret: string;
  streamerId: string;
  tokens: TokenRepository;
}): { api: TwitchApi; getAvatarUrl: (userId: string) => Promise<string | null>; listener: EventSubWsListener } {
  const authProvider = new RefreshingAuthProvider({ clientId, clientSecret });

  const addUser = (userId: string) => {
    const token = tokens.find(userId);

    if (token) {
      authProvider.addUser(userId, token);
    }
  };

  authProvider.onRefresh((userId, token) => tokens.save(userId, token));
  authProvider.onRefreshFailure((userId, error) => {
    console.error(
      `Twitch token of ${userId} not refreshed, run "yarn twitch:auth" if it goes on:`,
      hideSecrets(error).message,
    );
    setTimeout(() => addUser(userId), RETRY_MS).unref();
  });
  new Set([botId, streamerId]).forEach(addUser);

  const apiClient = new ApiClient({ authProvider, logger: LOGGER });
  const listener = new EventSubWsListener({ apiClient, logger: LOGGER });

  listener.onRevoke((subscription, status) => console.error(`Twitch stopped sending ${subscription.id}: ${status}`));
  listener.onSubscriptionCreateFailure((subscription, error) => {
    console.error(`Twitch does not send ${subscription.id}:`, hideSecrets(error).message);

    if (!(error instanceof HttpStatusCodeError) || error.statusCode >= 500) {
      setTimeout(() => listener.isActive && subscription.start(), RETRY_MS * 1.5).unref();
    }
  });
  listener.onUserSocketDisconnect((userId, error) => {
    if (error) {
      console.error(`Twitch connection of ${userId} lost:`, hideSecrets(error).message);
    }
  });

  return {
    api: {
      isLive: () => protect(async () => (await apiClient.streams.getStreamByUserId(streamerId)) !== null),
      sendMessage: (text) =>
        protect(() =>
          apiClient.asUser(botId, async (context) => {
            const { dropReasonMessage, isSent } = await context.chat.sendChatMessage(streamerId, text);

            if (!isSent) {
              throw new Error(dropReasonMessage ?? 'Message dropped by Twitch');
            }
          }),
        ),
    },
    getAvatarUrl: (userId) =>
      protect(async () => (await apiClient.users.getUserById(userId))?.profilePictureUrl ?? null),
    listener,
  };
}

async function protect<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw hideSecrets(error);
  }
}
