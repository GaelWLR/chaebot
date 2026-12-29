import { Feature } from '../../core/types/index.js';
import * as commands from './commands/index.js';

export const legacy: Feature = {
  commands: Object.values(commands),
  name: 'legacy',
};
