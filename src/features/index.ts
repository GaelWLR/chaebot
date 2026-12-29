import { Feature } from '../core/types/index.js';
import { legacy } from './legacy/index.js';
import { rpg } from './rpg/index.js';

export const features: Feature[] = [legacy, rpg];
