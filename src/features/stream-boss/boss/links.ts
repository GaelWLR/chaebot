import { randomInt } from 'crypto';

import type { LinkRepository } from '../database/repositories.js';

const CODE_LIFETIME_MS = 600_000;
const MAX_FAILURES = 5;
const THROTTLE_MS = 600_000;

export type CreateCodeResult = { code: string; expiresAt: Date; status: 'created' } | { status: 'already-linked' };

export type RedeemResult = 'already-linked' | 'invalid' | 'linked' | 'throttled';

export class LinkService {
  private readonly blockedUntil = new Map<string, Date>();
  private readonly failures = new Map<string, Date[]>();
  private readonly generateCode: () => string;
  private readonly links: LinkRepository;
  private readonly now: () => Date;

  constructor({
    generateCode = () => String(randomInt(1_000_000)).padStart(6, '0'),
    links,
    now = () => new Date(),
  }: {
    generateCode?: () => string;
    links: LinkRepository;
    now?: () => Date;
  }) {
    this.generateCode = generateCode;
    this.links = links;
    this.now = now;
  }

  /**
   * Create the code that proves the ownership of a Discord account
   */
  public createCode(discordUserId: string): CreateCodeResult {
    if (this.links.findLinked({ platform: 'discord', userId: discordUserId })) {
      return { status: 'already-linked' };
    }

    const expiresAt = new Date(this.now().getTime() + CODE_LIFETIME_MS);
    let code = this.generateCode();

    while (this.links.findCode(code)) {
      code = this.generateCode();
    }

    this.links.saveCode(discordUserId, code, expiresAt);

    return { code, expiresAt, status: 'created' };
  }

  /**
   * Link a Twitch account to the Discord account that asked for the code
   */
  public redeem({ code, twitchUserId }: { code: string; twitchUserId: string }): RedeemResult {
    const now = this.now();

    if (this.isBlocked(twitchUserId, now)) {
      return 'throttled';
    }

    if (this.links.findLinked({ platform: 'twitch', userId: twitchUserId })) {
      return 'already-linked';
    }

    const found = this.links.findCode(code);

    if (!found || found.expiresAt <= now) {
      this.addFailure(twitchUserId, now);

      return 'invalid';
    }

    this.links.create(found.discordUserId, twitchUserId, now);
    this.links.deleteCode(found.discordUserId);
    this.failures.delete(twitchUserId);

    return 'linked';
  }

  /**
   * Remove the link of a Discord account
   */
  public unlink(discordUserId: string): boolean {
    return this.links.delete(discordUserId);
  }

  private addFailure(twitchUserId: string, now: Date): void {
    const since = now.getTime() - THROTTLE_MS;
    const failures = [...(this.failures.get(twitchUserId) ?? []), now].filter((date) => date.getTime() > since);

    if (failures.length >= MAX_FAILURES) {
      this.blockedUntil.set(twitchUserId, new Date(now.getTime() + THROTTLE_MS));
      this.failures.delete(twitchUserId);
    } else {
      this.failures.set(twitchUserId, failures);
    }
  }

  private isBlocked(twitchUserId: string, now: Date): boolean {
    const blockedUntil = this.blockedUntil.get(twitchUserId);

    if (blockedUntil && blockedUntil > now) {
      return true;
    }

    this.blockedUntil.delete(twitchUserId);

    return false;
  }
}
