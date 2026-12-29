import diceService from '../../core/services/dice.js';
import { Feature } from '../../core/types/index.js';
import * as commands from './commands/index.js';

export const rpg: Feature = {
  commands: Object.values(commands),
  matchCommand: (name) => (name.match(diceService.regex) ? commands.roll : null),
  name: 'rpg',
};
