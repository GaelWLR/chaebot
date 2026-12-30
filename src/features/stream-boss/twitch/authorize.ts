import { HttpStatusCodeError } from '@twurple/api-call';
import { RefreshingAuthProvider } from '@twurple/auth';
import { setTimeout as sleep } from 'timers/promises';
import * as dotenv from 'dotenv';

import { DATABASE_PATH, openDatabase } from '../database/database.js';
import { SettingRepository, TokenRepository } from '../database/repositories.js';
import { AccountRole, Accounts, SCOPES } from './accounts.js';
import { hideSecrets } from '../../../core/utils/hideSecrets.js';

dotenv.config();

try {
  const role = process.argv[2] as AccountRole;
  const { TWITCH_CLIENT_ID: clientId, TWITCH_CLIENT_SECRET: clientSecret } = process.env;

  if (!Object.hasOwn(SCOPES, role ?? '')) {
    throw new Error('Choose the account to authorize: yarn twitch:auth bot, streamer or both');
  }

  if (!clientId || !clientSecret) {
    throw new Error('TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET are missing');
  }

  const scopes = SCOPES[role];
  const authProvider = new RefreshingAuthProvider({ clientId, clientSecret });
  const { deviceCode, expiresIn, interval, verificationUri } = await authProvider.startDeviceCodeFlow(scopes);
  const deadline = Date.now() + expiresIn * 1000;

  console.log(`Open this page while logged in to Twitch with the ${role === 'both' ? 'streamer' : role} account:`);
  console.log(verificationUri);

  const waitForUser = async (): Promise<string> => {
    while (Date.now() < deadline) {
      await sleep(interval * 1000);

      try {
        return await authProvider.addUserForDeviceCode(deviceCode, scopes);
      } catch (error) {
        if (!(error instanceof HttpStatusCodeError) || !error.body.includes('authorization_pending')) {
          throw error;
        }
      }
    }

    throw new Error('The page has expired, run the command again');
  };

  const userId = await waitForUser();
  const token = await authProvider.getAccessTokenForUser(userId, scopes);

  if (!token) {
    throw new Error('Twitch did not give a token');
  }

  const database = openDatabase(DATABASE_PATH);

  new Accounts(new SettingRepository(database), new TokenRepository(database)).save(role, token);
  database.close();
  console.log(`Done: Twitch account ${userId} saved as ${role}. Restart the bot to use it.`);
} catch (error) {
  console.error(hideSecrets(error).message);
  process.exitCode = 1;
}
