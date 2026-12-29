export type AttackView = {
  combo: boolean;
  damage: number;
  displayName: string;
  outcome: Outcome;
  platform: Platform;
  userId: string;
};

export type BossDefinition = {
  hp: number;
  imagePath: string;
  key: string;
  lines: { defeat: Localized; spawn: Localized };
  name: Localized;
};

export type BossState = {
  definition: BossDefinition;
  enraged: boolean;
  hp: number;
  id: number;
  maxHp: number;
  phase: Phase;
  recentAttacks: AttackView[];
};

export type Localized = { en: string; fr: string };

export type Outcome = 'critical' | 'hit' | 'miss';

export type Phase = 'live' | 'offline';

export type Platform = 'discord' | 'twitch';

export type RollDie = (sides: number) => number;

export type Support = SupportKind & { displayName: string | null; eventId: string; userId: string | null };

export type SupportKind = { count: number; type: 'bits' | 'gift' | 'raid' } | { type: 'follow' | 'sub' };

export type SupportView = SupportKind & {
  characters: number;
  damage: number;
  displayName: string | null;
  userId: string | null;
};

export type Victory = { comboCount: number; finisher: string | null; participants: string[] };
