import type { AccessTokenWithUserId } from '@twurple/auth';

import type { SettingRepository, TokenRepository } from '../database/repositories.js';

const SETTINGS = { bot: 'twitch_bot_id', streamer: 'twitch_streamer_id' };

const BOT_SCOPES = ['moderator:read:followers', 'user:read:chat', 'user:write:chat'];
const STREAMER_SCOPES = ['bits:read', 'channel:read:subscriptions'];

export const SCOPES = {
  bot: BOT_SCOPES,
  both: [...BOT_SCOPES, ...STREAMER_SCOPES],
  streamer: STREAMER_SCOPES,
};

export type AccountRole = keyof typeof SCOPES;

export type AccountsResult =
  { botId: string; status: 'ready'; streamerId: string } | { missing: AccountRole[]; status: 'incomplete' };

/**
 * Remember which Twitch accounts are the bot and the streamer
 */
export class Accounts {
  constructor(
    private readonly settings: SettingRepository,
    private readonly tokens: TokenRepository,
  ) {}

  public load(): AccountsResult {
    const botId = this.settings.find(SETTINGS.bot);
    const streamerId = this.settings.find(SETTINGS.streamer);

    if (botId && streamerId) {
      return { botId, status: 'ready', streamerId };
    }

    return {
      missing: [...(botId ? [] : ['bot' as const]), ...(streamerId ? [] : ['streamer' as const])],
      status: 'incomplete',
    };
  }

  public save(role: AccountRole, { userId, ...token }: AccessTokenWithUserId): void {
    const roles = role === 'both' ? (['bot', 'streamer'] as const) : [role];

    if (role !== 'both') {
      const other = role === 'bot' ? 'streamer' : 'bot';

      if (this.settings.find(SETTINGS[other]) === userId) {
        throw new Error(
          `This account is already the ${other}. Log in to Twitch with the ${role} account, or use the role "both"`,
        );
      }
    }

    this.tokens.save(userId, token);
    roles.forEach((name) => this.settings.save(SETTINGS[name], userId));
  }
}
