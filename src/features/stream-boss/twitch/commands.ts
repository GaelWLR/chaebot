import type { BossEngine } from '../boss/engine.js';
import type { LinkService } from '../boss/links.js';
import { RULES } from '../boss/rules.js';
import { BossState, Victory } from '../boss/types.js';
import type { AvatarSwitch } from '../overlay/avatarSwitch.js';
import { localize, translate } from '../translate.js';

const INTEGER = /^\d+$/;
const INVISIBLE_CHARACTERS = /[\p{Cf}\u034F\u{E0000}-\u{E0FFF}]/gu;
const MAX_LENGTH = 500;
const MAX_REMEMBERED_IDS = 500;
const MODERATOR_BADGES = ['broadcaster', 'lead_moderator', 'moderator'];
const NUMBER = /^[-+]?\d+([.,e]\d+)?$/;
const REPLY_COOLDOWN_MS = 30_000;

export type ChatMessage = {
  badges: string[];
  broadcasterId: string;
  displayName: string;
  id: string;
  sourceBroadcasterId: string | null;
  text: string;
  userId: string;
};

/**
 * Create the function that runs the commands of the Twitch chat, and announce the fight there
 */
export function createChatHandler({
  avatars,
  engine,
  getLanguage,
  links,
  now = () => new Date(),
  send,
}: {
  avatars: AvatarSwitch;
  engine: BossEngine;
  getLanguage: () => string;
  links: LinkService;
  now?: () => Date;
  send: (text: string) => Promise<void>;
}): (message: ChatMessage) => Promise<void> {
  const linkedRepliesAt = new Map<string, number>();
  const receivedIds = new Set<string>();
  let lastStatusAt = -Infinity;

  const t = (key: string, options?: Record<string, unknown>) => translate(getLanguage(), key, options);
  const getName = ({ definition }: BossState) => localize(getLanguage(), definition.name);

  const say = async (text: string) => {
    try {
      await send(text.slice(0, MAX_LENGTH));
    } catch (error) {
      console.error('Twitch message not sent:', error);
    }
  };

  const attack = async ({ displayName, userId }: ChatMessage) => {
    const result = engine.attack({ displayName, platform: 'twitch', userId });

    if (result.status !== 'attacked' || result.defeated || result.state.phase === 'live') {
      return;
    }

    const { combo, damage, outcome } = result.attack;
    const text = t(`chat_attack_${outcome}`, { damage, hp: result.state.hp, user: displayName });

    await say(combo && outcome !== 'miss' ? `${text} ${t('boss_combo')}` : text);
  };

  const link = async ({ displayName, userId }: ChatMessage, [code = '']: string[]) => {
    const result = links.redeem({ code, twitchUserId: userId });

    if (result === 'throttled') {
      return;
    }

    if (result === 'already-linked') {
      const time = now().getTime();

      if (time - (linkedRepliesAt.get(userId) ?? -Infinity) < REPLY_COOLDOWN_MS) {
        return;
      }

      linkedRepliesAt.set(userId, time);
    }

    await say(`@${displayName} ${t(`chat_link_${result.replace('-', '_')}`)}`);
  };

  const showStatus = async () => {
    const time = now().getTime();

    if (time - lastStatusAt < REPLY_COOLDOWN_MS) {
      return;
    }

    lastStatusAt = time;

    const state = engine.getState();

    await say(state ? t('boss_status', { hp: state.hp, maxHp: state.maxHp, name: getName(state) }) : t('boss_none'));
  };

  const start = async ({ displayName }: ChatMessage, args: string[]) => {
    const [bossKey, hp] = args.length === 1 && NUMBER.test(args[0]) ? [undefined, args[0]] : args;
    const { status } = engine.start({
      bossKey,
      hp: hp === undefined ? undefined : INTEGER.test(hp) ? Number(hp) : NaN,
      startedBy: `twitch:${displayName}`,
    });

    if (status !== 'started') {
      const key = `boss_start_${status.replaceAll('-', '_')}`;

      await say(`@${displayName} ${t(key, { keys: engine.getBossKeys().join(', '), max: RULES.maxHp })}`);
    }
  };

  const switchAvatars = async ({ displayName }: ChatMessage, [value]: string[]) => {
    const isValid = value === 'on' || value === 'off';

    if (isValid) {
      avatars.set(value === 'on');
    }

    const text = t(avatars.isEnabled() ? 'chat_avatars_on' : 'chat_avatars_off');

    await say(`@${displayName} ${isValid ? text : `${text} ${t('chat_avatars_usage')}`}`);
  };

  const manageBoss = async (message: ChatMessage, [action, ...args]: string[]) => {
    if (!action) {
      return showStatus();
    }

    if (!message.badges.some((badge) => MODERATOR_BADGES.includes(badge))) {
      return;
    }

    if (action === 'start') {
      await start(message, args);
    } else if (action === 'avatar') {
      await switchAvatars(message, args);
    } else if (action === 'cancel' && !engine.cancel()) {
      await say(`@${message.displayName} ${t('boss_none')}`);
    }
  };

  const commands = new Map<string, (message: ChatMessage, args: string[]) => Promise<void>>([
    ['!attack', attack],
    ['!boss', manageBoss],
    ['!link', link],
  ]);

  engine.on('boss-cancelled', (state) => say(t('boss_cancelled', { name: getName(state) })));
  engine.on('boss-defeated', (state, victory) => say(getVictoryText(state, victory)));
  engine.on('boss-started', (state) =>
    say(
      t('chat_boss_started', {
        hp: state.maxHp,
        line: localize(getLanguage(), state.definition.lines.spawn),
        name: getName(state),
      }),
    ),
  );

  function getVictoryText(state: BossState, { comboCount, finisher, participants }: Victory): string {
    const getText = (count: number) => {
      const names = participants.slice(0, count).join(', ');
      const others = participants.length - count;

      const text = t('chat_boss_defeated', {
        finisher: finisher ?? t('support_anonymous'),
        name: getName(state),
        participants: others ? `${names} ${t('chat_others', { count: others })}.` : `${names}.`,
      });

      return comboCount ? `${text} ${t('boss_combo_count', { count: comboCount })}` : text;
    };
    let count = participants.length;

    while (count > 1 && getText(count).length > MAX_LENGTH) {
      count--;
    }

    return getText(count);
  }

  function isNew(id: string): boolean {
    if (receivedIds.has(id)) {
      return false;
    }

    receivedIds.add(id);

    if (receivedIds.size > MAX_REMEMBERED_IDS) {
      receivedIds.delete(receivedIds.values().next().value!);
    }

    return true;
  }

  return async (message) => {
    const { broadcasterId, id, sourceBroadcasterId, text } = message;

    if (sourceBroadcasterId && sourceBroadcasterId !== broadcasterId) {
      return;
    }

    const [name, ...args] = text.replace(INVISIBLE_CHARACTERS, '').trim().toLowerCase().split(/\s+/);
    const command = commands.get(name);

    if (!command || !isNew(id)) {
      return;
    }

    try {
      await command(message, args);
    } catch (error) {
      console.error(`Twitch command "${name}" failed:`, error);
    }
  };
}
