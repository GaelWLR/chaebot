import type { Client } from 'discord.js';
import { join } from 'path';

import { loadCatalog } from './boss/catalog.js';
import { BossEngine } from './boss/engine.js';
import { LinkService } from './boss/links.js';
import { DATABASE_PATH, openDatabase } from './database/database.js';
import {
  BossRepository,
  Identity,
  LinkRepository,
  SettingRepository,
  TokenRepository,
} from './database/repositories.js';
import { AvatarSwitch } from './overlay/avatarSwitch.js';
import { startOverlayServer } from './overlay/server.js';
import { loadLanguage } from '../../core/services/languageStorage.js';
import { Accounts } from './twitch/accounts.js';
import { createTwitchClients } from './twitch/client.js';
import { connectTwitch } from './twitch/connect.js';
import { loadBossConfig } from './loadBossConfig.js';

const DEFAULT_LANGUAGE = 'fr';

/**
 * Start the boss game if it is configured, next to the existing Discord commands
 */
export async function startBossGame(client: Client): Promise<{ stop: () => Promise<void> } | null> {
  const result = loadBossConfig(process.env);

  if (result.status === 'disabled') {
    return null;
  }

  if (result.status === 'invalid') {
    console.error(`Boss game disabled: ${result.problems.join(', ')}`);

    return null;
  }

  const { clientId, clientSecret, guildId, overlayPort, overlayToken } = result.config;
  const catalog = loadCatalog(join(process.cwd(), 'bosses'));
  const database = openDatabase(DATABASE_PATH);
  const linkRepository = new LinkRepository(database);
  const settings = new SettingRepository(database);
  const tokens = new TokenRepository(database);
  const avatars = new AvatarSwitch(settings);
  const engine = new BossEngine({ bosses: new BossRepository(database), catalog, database, links: linkRepository });
  const accounts = new Accounts(settings, tokens).load();
  const twitch =
    accounts.status === 'ready' ? createTwitchClients({ ...accounts, clientId, clientSecret, tokens }) : null;
  const getLanguage = () => (guildId ? loadLanguage(guildId) : DEFAULT_LANGUAGE);

  const getAvatarUrl = async ({ platform, userId }: Identity) => {
    if (platform === 'twitch') {
      return twitch ? twitch.getAvatarUrl(userId) : null;
    }

    return (await client.users.fetch(userId)).displayAvatarURL({ size: 256 });
  };

  const overlay = await startOverlayServer({
    avatars,
    catalog,
    engine,
    getAvatarUrl,
    getLanguage,
    port: overlayPort,
    token: overlayToken,
  });

  console.log(`Boss overlay listening on port ${overlay.port}`);

  if (accounts.status === 'incomplete') {
    console.error(`Twitch disabled: run "yarn twitch:auth ${accounts.missing.join('" and "yarn twitch:auth ')}"`);
  }

  const connection =
    twitch && accounts.status === 'ready'
      ? connectTwitch({
          api: twitch.api,
          avatars,
          botId: accounts.botId,
          engine,
          getLanguage,
          links: new LinkService({ links: linkRepository }),
          listener: twitch.listener,
          streamerId: accounts.streamerId,
        })
      : null;

  return {
    stop: async () => {
      connection?.stop();
      await overlay.close();
      database.close();
    },
  };
}
