import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { isValidHp, RULES } from './rules.js';
import { BossDefinition, Localized } from './types.js';

const KEY_PATTERN = /^(?=.*[a-z])[a-z0-9-]+$/;

/**
 * Load the valid bosses of a folder, keyed by folder name
 */
export function loadCatalog(directory: string): Map<string, BossDefinition> {
  const catalog = new Map<string, BossDefinition>();

  if (!existsSync(directory)) {
    console.error(`Boss folder not found: ${directory}`);

    return catalog;
  }

  const folders = readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory());

  for (const { name: key } of folders.sort((a, b) => a.name.localeCompare(b.name))) {
    try {
      catalog.set(key, loadBoss(directory, key));
    } catch (error) {
      console.error(`Boss "${key}" ignored: ${error instanceof Error ? error.message : error}`);
    }
  }

  return catalog;
}

function loadBoss(directory: string, key: string): BossDefinition {
  if (!KEY_PATTERN.test(key)) {
    throw new Error('the folder name can only have lowercase letters, digits and hyphens, with at least one letter');
  }

  const data = JSON.parse(readFileSync(join(directory, key, 'boss.json'), 'utf-8'));
  const imagePath = join(directory, key, 'image.svg');

  if (!isValidHp(data?.hp)) {
    throw new Error(`hp must be an integer from 1 to ${RULES.maxHp}`);
  }

  if (!existsSync(imagePath)) {
    throw new Error('image.svg is missing');
  }

  return {
    hp: data.hp,
    imagePath,
    key,
    lines: {
      defeat: readLocalized(data.lines?.defeat, 'lines.defeat'),
      spawn: readLocalized(data.lines?.spawn, 'lines.spawn'),
    },
    name: readLocalized(data.name, 'name'),
  };
}

function readLocalized(value: Partial<Localized> | undefined, field: string): Localized {
  const { en, fr } = value ?? {};

  if (typeof en !== 'string' || typeof fr !== 'string' || !en.trim() || !fr.trim()) {
    throw new Error(`${field} needs a text in "en" and in "fr"`);
  }

  return { en, fr };
}
