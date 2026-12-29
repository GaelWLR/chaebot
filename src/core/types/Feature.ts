import type { Client } from 'discord.js';

import { Command } from './Command.js';

export type RunningFeature = { stop: () => Promise<void> };

export type Feature = {
  commands: Command[];
  matchCommand?: (name: string) => Command | null;
  name: string;
  start?: (client: Client) => Promise<RunningFeature | null>;
};
