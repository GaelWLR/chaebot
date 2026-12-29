const DEFAULT_PORT = 3000;
const REQUIRED = ['OVERLAY_TOKEN', 'TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET'];

export type BossConfig = {
  clientId: string;
  clientSecret: string;
  guildId: string | null;
  overlayPort: number;
  overlayToken: string;
};

export type BossConfigResult =
  { config: BossConfig; status: 'enabled' } | { problems: string[]; status: 'invalid' } | { status: 'disabled' };

/**
 * Read the settings of the boss game, which is optional
 */
export function loadBossConfig(env: NodeJS.ProcessEnv): BossConfigResult {
  const missing = REQUIRED.filter((name) => !env[name]);

  if (missing.length === REQUIRED.length) {
    return { status: 'disabled' };
  }

  const overlayPort = Number(env.OVERLAY_PORT || DEFAULT_PORT);
  const problems = missing.map((name) => `${name} is missing`);

  if (!Number.isInteger(overlayPort) || overlayPort < 1 || overlayPort > 65_535) {
    problems.push('OVERLAY_PORT must be a port number');
  }

  if (problems.length) {
    return { problems, status: 'invalid' };
  }

  return {
    config: {
      clientId: env.TWITCH_CLIENT_ID!,
      clientSecret: env.TWITCH_CLIENT_SECRET!,
      guildId: env.DISCORD_GUILD_ID || null,
      overlayPort,
      overlayToken: env.OVERLAY_TOKEN!,
    },
    status: 'enabled',
  };
}
