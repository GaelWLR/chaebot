import { Events } from 'discord.js';
import type { Client } from 'discord.js';
import { join } from 'path';

import type { RunningFeature } from '../../core/types/index.js';
import { createAnnouncer } from './announcer.js';
import { buildMessage } from './buildMessage.js';
import { loadAnnouncementsConfig } from './loadAnnouncementsConfig.js';
import { poll } from './poll.js';
import { StateFile } from './stateFile.js';
import { createStreamReader } from './twitch.js';

/**
 * Start the live announcements if they are configured, polling once the Discord client is ready
 */
export async function startAnnouncements(client: Client): Promise<RunningFeature | null> {
  const result = loadAnnouncementsConfig(process.env);

  if (result.status === 'disabled') {
    return null;
  }

  if (result.status === 'invalid') {
    console.error(`Announcements disabled: ${result.problems.join(', ')}`);

    return null;
  }

  const { channelId, clientId, clientSecret, roles } = result.config;
  const announcer = createAnnouncer({
    getStreams: createStreamReader({ clientId, clientSecret }),
    send: async (announcement) => {
      const channel = await client.channels.fetch(channelId);

      if (!channel?.isSendable()) {
        throw new Error(`Discord channel ${channelId} cannot receive messages`);
      }

      await channel.send(buildMessage(announcement, roles));
    },
    stateFile: new StateFile(join(process.cwd(), 'data', 'announcements.json')),
  });
  let polling: ReturnType<typeof poll> | null = null;

  const startPolling = () => {
    polling = poll(announcer.check);
  };

  if (client.isReady()) {
    startPolling();
  } else {
    client.once(Events.ClientReady, startPolling);
  }

  return {
    stop: async () => {
      client.off(Events.ClientReady, startPolling);
      polling?.stop();
    },
  };
}
