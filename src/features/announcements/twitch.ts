import { ApiClient } from '@twurple/api';
import type { HelixStream } from '@twurple/api';
import { AppTokenAuthProvider } from '@twurple/auth';

import { hideSecrets } from '../../core/utils/hideSecrets.js';
import { CHANNELS, type Channel, type Stream } from './types.js';

/**
 * Create the reading of the channels which are live, with the Twitch application alone
 */
export function createStreamReader({
  clientId,
  clientSecret,
}: {
  clientId: string;
  clientSecret: string;
}): () => Promise<Stream[]> {
  const authProvider = new AppTokenAuthProvider(clientId, clientSecret);
  const apiClient = new ApiClient({ authProvider, logger: { minLevel: 'critical' } });

  return async () => {
    try {
      return (await apiClient.streams.getStreamsByUserNames([...CHANNELS])).map(toStream);
    } catch (error) {
      throw hideSecrets(error);
    }
  };
}

/**
 * Keep what the announcements need of a Twitch stream
 */
export function toStream({
  gameName,
  id,
  startDate,
  title,
  userName,
}: Pick<HelixStream, 'gameName' | 'id' | 'startDate' | 'title' | 'userName'>): Stream {
  return { channel: userName.toLowerCase() as Channel, game: gameName, id, startedAt: startDate, title };
}
