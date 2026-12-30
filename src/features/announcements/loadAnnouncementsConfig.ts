const ANNOUNCEMENTS_VARIABLES = [
  'ANNOUNCEMENTS_CHAELLYN_ROLE_ID',
  'ANNOUNCEMENTS_CHANNEL_ID',
  'ANNOUNCEMENTS_DUO_ROLE_ID',
  'ANNOUNCEMENTS_GALATEA_ROLE_ID',
];
const REQUIRED = [...ANNOUNCEMENTS_VARIABLES, 'TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET'];

export type Roles = {
  chaellyn: string;
  duo: string;
  galateafr: string;
};

export type AnnouncementsConfig = {
  channelId: string;
  clientId: string;
  clientSecret: string;
  roles: Roles;
};

export type AnnouncementsConfigResult =
  | { config: AnnouncementsConfig; status: 'enabled' }
  | { problems: string[]; status: 'invalid' }
  | { status: 'disabled' };

/**
 * Read the settings of the live announcements, which are optional
 */
export function loadAnnouncementsConfig(env: NodeJS.ProcessEnv): AnnouncementsConfigResult {
  if (ANNOUNCEMENTS_VARIABLES.every((name) => !env[name])) {
    return { status: 'disabled' };
  }

  const problems = REQUIRED.filter((name) => !env[name]).map((name) => `${name} is missing`);

  if (problems.length) {
    return { problems, status: 'invalid' };
  }

  return {
    config: {
      channelId: env.ANNOUNCEMENTS_CHANNEL_ID!,
      clientId: env.TWITCH_CLIENT_ID!,
      clientSecret: env.TWITCH_CLIENT_SECRET!,
      roles: {
        chaellyn: env.ANNOUNCEMENTS_CHAELLYN_ROLE_ID!,
        duo: env.ANNOUNCEMENTS_DUO_ROLE_ID!,
        galateafr: env.ANNOUNCEMENTS_GALATEA_ROLE_ID!,
      },
    },
    status: 'enabled',
  };
}
