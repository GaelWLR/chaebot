import type { DatabaseSync } from 'node:sqlite';

import { BossEngine } from '../../../../src/features/stream-boss/boss/engine.js';
import { LinkService } from '../../../../src/features/stream-boss/boss/links.js';
import { BossDefinition } from '../../../../src/features/stream-boss/boss/types.js';
import { openDatabase } from '../../../../src/features/stream-boss/database/database.js';
import {
  BossRepository,
  LinkRepository,
  SettingRepository,
} from '../../../../src/features/stream-boss/database/repositories.js';
import { AvatarSwitch } from '../../../../src/features/stream-boss/overlay/avatarSwitch.js';

export const createDefinition = (key: string): BossDefinition => ({
  hp: 300,
  imagePath: `/${key}.svg`,
  key,
  lines: { defeat: { en: 'Ouch', fr: 'Aïe' }, spawn: { en: 'Hello', fr: 'Bonjour' } },
  name: { en: `Boss ${key}`, fr: `Le boss ${key}` },
});

export function createGame({ database = openDatabase(':memory:'), keys = ['bug'] } = {}) {
  const clock = { now: new Date('2026-12-28T12:00:00Z') };
  const rolls: number[] = [];
  const bosses = new BossRepository(database as DatabaseSync);
  const linkRepository = new LinkRepository(database as DatabaseSync);
  const catalog = new Map(keys.map((key) => [key, createDefinition(key)]));
  const now = () => clock.now;

  const engine = new BossEngine({
    bosses,
    catalog,
    database: database as DatabaseSync,
    links: linkRepository,
    now,
    random: () => 0,
    rollDie: (sides) => rolls.shift() ?? (sides === 20 ? 10 : 4),
  });

  return {
    advance: (ms: number) => {
      clock.now = new Date(clock.now.getTime() + ms);
    },
    avatars: new AvatarSwitch(new SettingRepository(database as DatabaseSync)),
    bosses,
    catalog,
    clock,
    database,
    engine,
    linkRepository,
    links: new LinkService({ links: linkRepository, now }),
    now,
    rolls,
  };
}

export const discord = { displayName: 'Alice', platform: 'discord', userId: 'd1' } as const;
export const twitch = { displayName: 'alice_ttv', platform: 'twitch', userId: 't1' } as const;

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
