import type { AccessToken } from '@twurple/auth';
import type { DatabaseSync } from 'node:sqlite';

import { AttackView, Phase, Platform, Support } from '../boss/types.js';

export type Attack = AttackView & {
  bossId: number;
  createdAt: Date;
  phase: Phase;
  roll: number;
};

export type Boss = { bossKey: string; discordMessageId: string | null; hp: number; id: number; maxHp: number };

export type Identity = { platform: Platform; userId: string };

type AttackRow = Omit<AttackView, 'combo'> & { combo: number };

const ATTACK_COLUMNS = `
  combo, damage, display_name AS displayName, outcome, platform, platform_user_id AS userId
`;

const BOSS_COLUMNS = 'id, boss_key AS bossKey, discord_message_id AS discordMessageId, hp, max_hp AS maxHp';

export class BossRepository {
  constructor(private readonly database: DatabaseSync) {}

  public addAttack(attack: Attack): void {
    this.database
      .prepare(
        `INSERT INTO attacks
          (boss_id, platform, platform_user_id, display_name, phase, roll, outcome, combo, damage, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        attack.bossId,
        attack.platform,
        attack.userId,
        attack.displayName,
        attack.phase,
        attack.roll,
        attack.outcome,
        Number(attack.combo),
        attack.damage,
        attack.createdAt.toISOString(),
      );
  }

  public create(boss: { bossKey: string; hp: number; startedAt: Date; startedBy: string }): number {
    const { lastInsertRowid } = this.database
      .prepare('INSERT INTO bosses (boss_key, max_hp, hp, started_by, started_at) VALUES (?, ?, ?, ?, ?)')
      .run(boss.bossKey, boss.hp, boss.hp, boss.startedBy, boss.startedAt.toISOString());

    return Number(lastInsertRowid);
  }

  public end(id: number, status: 'cancelled' | 'defeated', endedAt: Date): void {
    this.database
      .prepare('UPDATE bosses SET status = ?, ended_at = ? WHERE id = ?')
      .run(status, endedAt.toISOString(), id);
  }

  public findActive(): Boss | null {
    const row = this.database.prepare(`SELECT ${BOSS_COLUMNS} FROM bosses WHERE status = 'active'`).get();

    return (row as Boss | undefined) ?? null;
  }

  public findAttacks(bossId: number): AttackView[] {
    const rows = this.database.prepare(`SELECT ${ATTACK_COLUMNS} FROM attacks WHERE boss_id = ? ORDER BY id`);

    return (rows.all(bossId) as AttackRow[]).map((row) => ({ ...row, combo: Boolean(row.combo) }));
  }

  public findLastAttackDate(bossId: number, { platform, userId }: Identity, phase: Phase): Date | null {
    const row = this.database
      .prepare(
        `SELECT MAX(created_at) AS createdAt FROM attacks
        WHERE boss_id = ? AND platform = ? AND platform_user_id = ? AND phase = ?`,
      )
      .get(bossId, platform, userId, phase) as { createdAt: string | null };

    return row.createdAt ? new Date(row.createdAt) : null;
  }

  public findLastBossKey(): string | null {
    const row = this.database.prepare('SELECT boss_key AS bossKey FROM bosses ORDER BY id DESC LIMIT 1').get();

    return (row as { bossKey: string } | undefined)?.bossKey ?? null;
  }

  public findRecentAttacks(bossId: number, limit: number): AttackView[] {
    const rows = this.database.prepare(
      `SELECT ${ATTACK_COLUMNS} FROM attacks WHERE boss_id = ? ORDER BY id DESC LIMIT ?`,
    );

    return (rows.all(bossId, limit) as AttackRow[]).map((row) => ({ ...row, combo: Boolean(row.combo) }));
  }

  public hasAttacked(bossId: number, { platform, userId }: Identity): boolean {
    return Boolean(
      this.database
        .prepare('SELECT 1 FROM attacks WHERE boss_id = ? AND platform = ? AND platform_user_id = ? LIMIT 1')
        .get(bossId, platform, userId),
    );
  }

  public setDiscordMessageId(id: number, messageId: string): void {
    this.database.prepare('UPDATE bosses SET discord_message_id = ? WHERE id = ?').run(messageId, id);
  }

  public setHp(id: number, hp: number): void {
    this.database.prepare('UPDATE bosses SET hp = ? WHERE id = ?').run(hp, id);
  }
}

export class LinkRepository {
  constructor(private readonly database: DatabaseSync) {}

  public create(discordUserId: string, twitchUserId: string, createdAt: Date): void {
    this.database
      .prepare('INSERT INTO links (discord_user_id, twitch_user_id, created_at) VALUES (?, ?, ?)')
      .run(discordUserId, twitchUserId, createdAt.toISOString());
  }

  public delete(discordUserId: string): boolean {
    return this.database.prepare('DELETE FROM links WHERE discord_user_id = ?').run(discordUserId).changes > 0;
  }

  public deleteCode(discordUserId: string): void {
    this.database.prepare('DELETE FROM link_codes WHERE discord_user_id = ?').run(discordUserId);
  }

  public findCode(code: string): { discordUserId: string; expiresAt: Date } | null {
    const row = this.database
      .prepare('SELECT discord_user_id AS discordUserId, expires_at AS expiresAt FROM link_codes WHERE code = ?')
      .get(code) as { discordUserId: string; expiresAt: string } | undefined;

    return row ? { discordUserId: row.discordUserId, expiresAt: new Date(row.expiresAt) } : null;
  }

  /**
   * Get the same person's account on the other platform
   */
  public findLinked({ platform, userId }: Identity): Identity | null {
    const [from, to]: Platform[] = platform === 'discord' ? ['discord', 'twitch'] : ['twitch', 'discord'];
    const row = this.database
      .prepare(`SELECT ${to}_user_id AS userId FROM links WHERE ${from}_user_id = ?`)
      .get(userId);

    return row ? { platform: to, userId: String(row.userId) } : null;
  }

  public saveCode(discordUserId: string, code: string, expiresAt: Date): void {
    this.database
      .prepare(
        `INSERT INTO link_codes (discord_user_id, code, expires_at) VALUES (?, ?, ?)
          ON CONFLICT (discord_user_id) DO UPDATE SET code = excluded.code, expires_at = excluded.expires_at`,
      )
      .run(discordUserId, code, expiresAt.toISOString());
  }
}

export class SettingRepository {
  constructor(private readonly database: DatabaseSync) {}

  public find(key: string): string | null {
    const row = this.database.prepare('SELECT value FROM settings WHERE key = ?').get(key);

    return row ? String(row.value) : null;
  }

  public save(key: string, value: string): void {
    this.database
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
          ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, value);
  }
}

export class SupportRepository {
  constructor(private readonly database: DatabaseSync) {}

  public add(support: Support & { bossId: number; createdAt: Date; damage: number }): void {
    this.database
      .prepare(
        `INSERT INTO supports
          (event_id, boss_id, type, count, twitch_user_id, display_name, damage, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        support.eventId,
        support.bossId,
        support.type,
        'count' in support ? support.count : null,
        support.userId,
        support.displayName,
        support.damage,
        support.createdAt.toISOString(),
      );
  }

  public countBits(bossId: number, userId: string): number {
    const row = this.database
      .prepare(
        `SELECT COALESCE(SUM(count), 0) AS bits FROM supports
          WHERE boss_id = ? AND twitch_user_id = ? AND type = 'bits'`,
      )
      .get(bossId, userId) as { bits: number };

    return row.bits;
  }

  public findNamed(bossId: number): { displayName: string; userId: string }[] {
    return this.database
      .prepare(
        `SELECT display_name AS displayName, twitch_user_id AS userId FROM supports
          WHERE boss_id = ? AND twitch_user_id IS NOT NULL AND display_name IS NOT NULL ORDER BY rowid`,
      )
      .all(bossId) as { displayName: string; userId: string }[];
  }

  public hasEvent(eventId: string): boolean {
    return Boolean(this.database.prepare('SELECT 1 FROM supports WHERE event_id = ?').get(eventId));
  }

  public hasFollowed(userId: string): boolean {
    return Boolean(
      this.database.prepare(`SELECT 1 FROM supports WHERE twitch_user_id = ? AND type = 'follow' LIMIT 1`).get(userId),
    );
  }
}

export class TokenRepository {
  constructor(private readonly database: DatabaseSync) {}

  public find(twitchUserId: string): AccessToken | null {
    const row = this.database.prepare('SELECT token FROM twitch_tokens WHERE twitch_user_id = ?').get(twitchUserId);

    return row ? (JSON.parse(String(row.token)) as AccessToken) : null;
  }

  public save(twitchUserId: string, token: AccessToken): void {
    this.database
      .prepare(
        `INSERT INTO twitch_tokens (twitch_user_id, token, updated_at) VALUES (?, ?, ?)
          ON CONFLICT (twitch_user_id) DO UPDATE SET token = excluded.token, updated_at = excluded.updated_at`,
      )
      .run(twitchUserId, JSON.stringify(token), new Date().toISOString());
  }
}
