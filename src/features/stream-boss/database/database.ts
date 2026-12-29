import { mkdirSync } from 'fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'path';

const BUSY_TIMEOUT_MS = 5000;

export const DATABASE_PATH = join(process.cwd(), 'data', 'bot.sqlite');

const MIGRATIONS = [
  `
    CREATE TABLE bosses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      boss_key TEXT NOT NULL,
      max_hp INTEGER NOT NULL,
      hp INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled', 'defeated')),
      started_by TEXT NOT NULL,
      discord_message_id TEXT,
      started_at TEXT NOT NULL,
      ended_at TEXT
    ) STRICT;

    CREATE UNIQUE INDEX bosses_single_active ON bosses (status) WHERE status = 'active';

    CREATE TABLE attacks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      boss_id INTEGER NOT NULL REFERENCES bosses (id),
      platform TEXT NOT NULL CHECK (platform IN ('discord', 'twitch')),
      platform_user_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      phase TEXT NOT NULL CHECK (phase IN ('live', 'offline')),
      roll INTEGER NOT NULL,
      outcome TEXT NOT NULL CHECK (outcome IN ('critical', 'hit', 'miss')),
      combo INTEGER NOT NULL,
      damage INTEGER NOT NULL,
      created_at TEXT NOT NULL
    ) STRICT;

    CREATE INDEX attacks_boss ON attacks (boss_id);
    CREATE INDEX attacks_player ON attacks (platform, platform_user_id, phase, created_at);

    CREATE TABLE supports (
      event_id TEXT NOT NULL PRIMARY KEY,
      boss_id INTEGER NOT NULL REFERENCES bosses (id),
      type TEXT NOT NULL CHECK (type IN ('bits', 'follow', 'gift', 'raid', 'sub')),
      count INTEGER,
      twitch_user_id TEXT,
      display_name TEXT,
      damage INTEGER NOT NULL,
      created_at TEXT NOT NULL
    ) STRICT;

    CREATE INDEX supports_boss ON supports (boss_id);
    CREATE INDEX supports_viewer ON supports (twitch_user_id, type);

    CREATE TABLE links (
      discord_user_id TEXT NOT NULL UNIQUE,
      twitch_user_id TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE link_codes (
      discord_user_id TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE settings (
      key TEXT NOT NULL PRIMARY KEY,
      value TEXT NOT NULL
    ) STRICT;

    CREATE TABLE twitch_tokens (
      twitch_user_id TEXT NOT NULL PRIMARY KEY,
      token TEXT NOT NULL,
      updated_at TEXT NOT NULL
    ) STRICT;
  `,
];

/**
 * Open the database and bring its schema up to date
 */
export function openDatabase(path: string): DatabaseSync {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }

  const database = new DatabaseSync(path, { timeout: BUSY_TIMEOUT_MS });

  database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const row = database.prepare('PRAGMA user_version').get() as { user_version: number };

  for (let version = row.user_version; version < MIGRATIONS.length; version++) {
    transaction(database, () => {
      database.exec(MIGRATIONS[version]);
      database.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }

  return database;
}

/**
 * Run the callback in a transaction, cancelled if it throws
 */
export function transaction<T>(database: DatabaseSync, callback: () => T): T {
  database.exec('BEGIN IMMEDIATE');

  try {
    const result = callback();

    database.exec('COMMIT');

    return result;
  } catch (error) {
    database.exec('ROLLBACK');

    throw error;
  }
}
