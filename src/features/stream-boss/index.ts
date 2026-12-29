import { Feature } from '../../core/types/index.js';
import { startBossGame } from './bossGame.js';

export const streamBoss: Feature = {
  commands: [],
  name: 'stream-boss',
  start: startBossGame,
};
