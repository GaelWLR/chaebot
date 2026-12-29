import { Outcome, Phase, RollDie, SupportKind } from './types.js';

const HOUR_MS = 3_600_000;

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'Europe/Paris',
  year: 'numeric',
});

export const RULES = {
  bitsPerDamage: 20,
  comboBonus: 2,
  damageDie: 8,
  enragedRatio: 0.25,
  giftBonus: 4,
  hitDie: 20,
  liveCooldownMs: 300_000,
  maxCharacters: 15,
  maxHp: 100_000,
  minRaidCharacters: 10,
  offlineMultiplier: 3,
  raidersPerExtraCharacter: 10,
  subDamage: 16,
};

/**
 * Check that a boss can have the given health points
 */
export function isValidHp(hp: unknown): hp is number {
  return typeof hp === 'number' && Number.isInteger(hp) && hp >= 1 && hp <= RULES.maxHp;
}

/**
 * Get the start of the next day in Paris
 */
export function nextParisDay(date: Date): Date {
  const today = parisDay(date);
  let time = Math.floor(date.getTime() / HOUR_MS) * HOUR_MS;

  while (parisDay(new Date(time)) === today) {
    time += HOUR_MS;
  }

  return new Date(time);
}

/**
 * Get the day in Paris, formatted as YYYY-MM-DD
 */
export function parisDay(date: Date): string {
  return dayFormat.format(date);
}

/**
 * Roll an attack and compute its damage
 */
export function resolveAttack({
  combo,
  phase,
  remainingHp,
  rollDie,
}: {
  combo: boolean;
  phase: Phase;
  remainingHp: number;
  rollDie: RollDie;
}): { damage: number; outcome: Outcome; roll: number } {
  const roll = rollDie(RULES.hitDie);

  if (roll === 1) {
    return { damage: 0, outcome: 'miss', roll };
  }

  const critical = roll === RULES.hitDie;
  const dice = rollDie(RULES.damageDie) + (critical ? rollDie(RULES.damageDie) : 0);
  const damage = (dice + (combo ? RULES.comboBonus : 0)) * (phase === 'offline' ? RULES.offlineMultiplier : 1);

  return { damage: Math.min(damage, remainingHp), outcome: critical ? 'critical' : 'hit', roll };
}

/**
 * Compute the damage of a Twitch support and the number of characters shown on screen
 */
export function resolveSupport({
  previousBits,
  remainingHp,
  rollDie,
  support,
}: {
  previousBits: number;
  remainingHp: number;
  rollDie: RollDie;
  support: SupportKind;
}): { characters: number; damage: number } {
  let characters = 1;
  let damage: number;

  switch (support.type) {
    case 'bits':
      damage =
        Math.floor((previousBits + support.count) / RULES.bitsPerDamage) -
        Math.floor(previousBits / RULES.bitsPerDamage);
      break;
    case 'follow':
      damage = rollDie(RULES.damageDie);
      break;
    case 'gift':
      characters += support.count;
      damage = RULES.subDamage + support.count * RULES.giftBonus;
      break;
    case 'raid':
      characters = getRaidCharacters(support.count);
      damage = rollDie(RULES.damageDie) + characters;
      break;
    case 'sub':
      damage = RULES.subDamage;
      break;
  }

  return { characters: Math.min(characters, RULES.maxCharacters), damage: Math.min(damage, remainingHp) };
}

function getRaidCharacters(raiders: number): number {
  const extra = Math.max(0, Math.floor((raiders - RULES.minRaidCharacters) / RULES.raidersPerExtraCharacter));

  return Math.min(RULES.minRaidCharacters + extra, RULES.maxCharacters);
}
