import { EventEmitter } from 'events';
import type { DatabaseSync } from 'node:sqlite';

import { transaction } from '../database/database.js';
import { Boss, BossRepository, Identity, LinkRepository, SupportRepository } from '../database/repositories.js';
import dice from '../../../core/services/dice.js';
import { isValidHp, nextParisDay, parisDay, resolveAttack, resolveSupport, RULES } from './rules.js';
import {
  AttackView,
  BossDefinition,
  BossState,
  Phase,
  Platform,
  RollDie,
  Support,
  SupportView,
  Victory,
} from './types.js';

const RECENT_ATTACKS = 5;

export type AttackResult =
  | { attack: AttackView; defeated: boolean; state: BossState; status: 'attacked' }
  | { availableAt: Date; status: 'cooldown' }
  | { status: 'no-boss' };

export type BossEvents = {
  'boss-attacked': [state: BossState, attack: AttackView];
  'boss-cancelled': [state: BossState];
  'boss-defeated': [state: BossState, victory: Victory];
  'boss-started': [state: BossState];
  'boss-supported': [state: BossState, support: SupportView];
  'phase-changed': [state: BossState];
};

export type StartResult =
  | { state: BossState; status: 'started' }
  | { status: 'already-active' | 'empty-catalog' | 'invalid-hp' | 'unknown-boss' };

export type SupportResult =
  | { defeated: boolean; state: BossState; status: 'supported'; support: SupportView }
  | { status: 'ignored' | 'no-boss' };

export class BossEngine {
  private readonly bosses: BossRepository;
  private readonly catalog: Map<string, BossDefinition>;
  private readonly database: DatabaseSync;
  private readonly emitter = new EventEmitter();
  private readonly links: LinkRepository;
  private readonly now: () => Date;
  private phase: Phase = 'offline';
  private readonly random: () => number;
  private readonly rollDie: RollDie;
  private readonly supports: SupportRepository;

  constructor({
    bosses,
    catalog,
    database,
    links,
    now = () => new Date(),
    random = Math.random,
    rollDie = (sides) => dice.roll(sides),
  }: {
    bosses: BossRepository;
    catalog: Map<string, BossDefinition>;
    database: DatabaseSync;
    links: LinkRepository;
    now?: () => Date;
    random?: () => number;
    rollDie?: RollDie;
  }) {
    this.bosses = bosses;
    this.catalog = catalog;
    this.database = database;
    this.links = links;
    this.now = now;
    this.random = random;
    this.rollDie = rollDie;
    this.supports = new SupportRepository(database);

    this.cancelOrphan();
  }

  /**
   * Attack the active boss, unless the player has to wait
   */
  public attack({ displayName, platform, userId }: Identity & { displayName: string }): AttackResult {
    const now = this.now();
    const player = { platform, userId };

    const result = transaction(this.database, (): AttackResult => {
      const boss = this.bosses.findActive();

      if (!boss) {
        return { status: 'no-boss' };
      }

      const linked = this.links.findLinked(player);
      const availableAt = this.getAvailableAt(boss.id, player, linked, now);

      if (availableAt) {
        return { availableAt, status: 'cooldown' };
      }

      const combo = linked !== null && this.bosses.hasAttacked(boss.id, linked);
      const { damage, outcome, roll } = resolveAttack({
        combo,
        phase: this.phase,
        remainingHp: boss.hp,
        rollDie: this.rollDie,
      });
      const attack = { combo, damage, displayName, outcome, platform, userId };
      const hp = boss.hp - damage;

      this.bosses.addAttack({
        ...attack,
        bossId: boss.id,
        createdAt: now,
        phase: this.phase,
        roll,
      });
      this.applyHp(boss.id, hp, now);

      return { attack, defeated: hp === 0, state: this.toState({ ...boss, hp }), status: 'attacked' };
    });

    if (result.status === 'attacked') {
      this.emit('boss-attacked', result.state, result.attack);

      if (result.defeated) {
        this.emit('boss-defeated', result.state, this.getVictory(result.state.id, displayName));
      }
    }

    return result;
  }

  /**
   * Cancel the active boss
   */
  public cancel(): boolean {
    const state = this.getState();

    if (!state) {
      return false;
    }

    this.bosses.end(state.id, 'cancelled', this.now());
    this.emit('boss-cancelled', state);

    return true;
  }

  public getBossKeys(): string[] {
    return [...this.catalog.keys()];
  }

  public getState(): BossState | null {
    const boss = this.bosses.findActive();

    return boss && this.toState(boss);
  }

  public off<E extends keyof BossEvents>(event: E, listener: (...args: BossEvents[E]) => unknown): void {
    this.emitter.off(event, listener as (...args: unknown[]) => void);
  }

  public on<E extends keyof BossEvents>(event: E, listener: (...args: BossEvents[E]) => unknown): void {
    this.emitter.on(event, listener as (...args: unknown[]) => void);
  }

  /**
   * Change the rules depending on whether the stream is live
   */
  public setPhase(phase: Phase): void {
    if (phase === this.phase) {
      return;
    }

    this.phase = phase;

    const state = this.getState();

    if (state) {
      this.emit('phase-changed', state);
    }
  }

  /**
   * Start a boss, picked at random when no key is given
   */
  public start({ bossKey, hp, startedBy }: { bossKey?: string; hp?: number; startedBy: string }): StartResult {
    if (this.bosses.findActive()) {
      return { status: 'already-active' };
    }

    if (!this.catalog.size) {
      return { status: 'empty-catalog' };
    }

    if (hp !== undefined && !isValidHp(hp)) {
      return { status: 'invalid-hp' };
    }

    const definition = bossKey === undefined ? this.pickBoss() : this.catalog.get(bossKey);

    if (!definition) {
      return { status: 'unknown-boss' };
    }

    this.bosses.create({ bossKey: definition.key, hp: hp ?? definition.hp, startedAt: this.now(), startedBy });

    const state = this.getState()!;

    this.emit('boss-started', state);

    return { state, status: 'started' };
  }

  /**
   * Turn a follow, a sub, bits or a raid into a special hit
   */
  public support(support: Support): SupportResult {
    const now = this.now();
    const { displayName, eventId, type, userId } = support;

    const result = transaction(this.database, (): SupportResult => {
      const boss = this.bosses.findActive();

      if (!boss) {
        return { status: 'no-boss' };
      }

      if (this.supports.hasEvent(eventId) || (type === 'follow' && userId && this.supports.hasFollowed(userId))) {
        return { status: 'ignored' };
      }

      const { characters, damage } = resolveSupport({
        previousBits: userId ? this.supports.countBits(boss.id, userId) : 0,
        remainingHp: boss.hp,
        rollDie: this.rollDie,
        support,
      });
      const hp = boss.hp - damage;
      const kind = 'count' in support ? { count: support.count, type: support.type } : { type: support.type };

      this.supports.add({ ...support, bossId: boss.id, createdAt: now, damage });
      this.applyHp(boss.id, hp, now);

      return {
        defeated: hp === 0,
        state: this.toState({ ...boss, hp }),
        status: 'supported',
        support: { ...kind, characters, damage, displayName, userId },
      };
    });

    if (result.status === 'supported') {
      this.emit('boss-supported', result.state, result.support);

      if (result.defeated) {
        this.emit('boss-defeated', result.state, this.getVictory(result.state.id, displayName));
      }
    }

    return result;
  }

  private applyHp(bossId: number, hp: number, now: Date): void {
    this.bosses.setHp(bossId, hp);

    if (hp === 0) {
      this.bosses.end(bossId, 'defeated', now);
    }
  }

  private cancelOrphan(): void {
    const boss = this.bosses.findActive();

    if (boss && !this.catalog.has(boss.bossKey)) {
      console.error(`Boss "${boss.bossKey}" cancelled: its files are missing or invalid`);
      this.bosses.end(boss.id, 'cancelled', this.now());
    }
  }

  private emit<E extends keyof BossEvents>(event: E, ...args: BossEvents[E]): void {
    for (const listener of this.emitter.listeners(event)) {
      const onError = (error: unknown) => console.error(`"${event}" listener failed:`, error);

      try {
        Promise.resolve(listener(...args)).catch(onError);
      } catch (error) {
        onError(error);
      }
    }
  }

  private getAvailableAt(bossId: number, player: Identity, linked: Identity | null, now: Date): Date | null {
    if (this.phase === 'offline') {
      const last = this.bosses.findLastAttackDate(bossId, player, 'offline');

      return last && parisDay(last) === parisDay(now) ? nextParisDay(now) : null;
    }

    const last = Math.max(
      ...[player, linked].map(
        (identity) => (identity && this.bosses.findLastAttackDate(bossId, identity, 'live'))?.getTime() ?? -Infinity,
      ),
    );
    const availableAt = last + RULES.liveCooldownMs;

    return availableAt > now.getTime() ? new Date(availableAt) : null;
  }

  private getVictory(bossId: number, finisher: string | null): Victory {
    const players = new Map<string, { name: string; platforms: Set<Platform> }>();
    const getKey = (platform: Platform, userId: string) => {
      const linked = platform === 'twitch' ? this.links.findLinked({ platform, userId }) : null;

      return linked ? `discord:${linked.userId}` : `${platform}:${userId}`;
    };

    for (const { displayName, platform, userId } of this.bosses.findAttacks(bossId)) {
      const key = getKey(platform, userId);
      const platforms = players.get(key)?.platforms ?? new Set();

      players.set(key, { name: displayName, platforms: platforms.add(platform) });
    }

    for (const { displayName, userId } of this.supports.findNamed(bossId)) {
      const key = getKey('twitch', userId);

      if (!players.has(key)) {
        players.set(key, { name: displayName, platforms: new Set() });
      }
    }

    const entries = [...players.values()];

    return {
      comboCount: entries.filter(({ platforms }) => platforms.size > 1).length,
      finisher,
      participants: entries.map(({ name }) => name),
    };
  }

  private pickBoss(): BossDefinition {
    const definitions = [...this.catalog.values()];
    const lastKey = this.bosses.findLastBossKey();
    const others = definitions.filter(({ key }) => key !== lastKey);
    const candidates = others.length ? others : definitions;

    return candidates[Math.floor(this.random() * candidates.length)];
  }

  private toState({ bossKey, hp, id, maxHp }: Boss): BossState {
    return {
      definition: this.catalog.get(bossKey)!,
      enraged: hp <= maxHp * RULES.enragedRatio,
      hp,
      id,
      maxHp,
      phase: this.phase,
      recentAttacks: this.bosses.findRecentAttacks(id, RECENT_ATTACKS),
    };
  }
}
