import { Feature } from '../core/types/index.js';
import { announcements } from './announcements/index.js';
import { legacy } from './legacy/index.js';
import { rpg } from './rpg/index.js';
import { streamBoss } from './stream-boss/index.js';

export const features: Feature[] = [announcements, legacy, rpg, streamBoss];
