import { Feature } from '../../core/types/index.js';
import { startAnnouncements } from './startAnnouncements.js';

export const announcements: Feature = {
  commands: [],
  name: 'announcements',
  start: startAnnouncements,
};
