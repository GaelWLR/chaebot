import { CHANNELS, type Announcement, type Channel, type State, type Stream } from './types.js';

const MAX_ANNOUNCED_AGE = 30 * 60_000;
const SAME_LIVE_DELAY = 10 * 60_000;

/**
 * Choose what to announce among the live channels which are not announced yet and started recently
 */
export function chooseAnnouncements(state: State, streams: Stream[], now: Date): Announcement[] {
  const pending = streams.filter(({ channel }) => {
    const current = state[channel];

    return current?.announced === null && now.getTime() - Date.parse(current.startedAt) < MAX_ANNOUNCED_AGE;
  });

  if (!pending.length) {
    return [];
  }

  const tagging = CHANNELS.map((channel) => streams.find((stream) => stream.channel === channel)).find(
    (stream) => stream && tagsOtherChannel(stream),
  );

  if (tagging) {
    return [{ kind: 'duo', stream: tagging }];
  }

  return pending.map((stream) => ({ kind: 'solo', stream }));
}

/**
 * Record a sent announcement, a duo covering every channel seen live at the same check
 */
export function markAnnounced(state: State, { kind, stream }: Announcement): State {
  const seenAt = state[stream.channel]?.lastSeenAt;
  const next: State = { ...state };

  for (const channel of CHANNELS) {
    const current = state[channel];

    if (current && (channel === stream.channel || (kind === 'duo' && current.lastSeenAt === seenAt))) {
      next[channel] = { ...current, announced: kind };
    }
  }

  return next;
}

/**
 * Record the live channels, and silence those joining an announced duo
 */
export function observe(state: State, streams: Stream[], now: Date): State {
  const next: State = { ...state };

  for (const { channel, id, startedAt } of streams) {
    const previous = state[channel];
    const isSameLive =
      previous && (previous.streamId === id || startedAt.getTime() - Date.parse(previous.lastSeenAt) < SAME_LIVE_DELAY);

    next[channel] = {
      announced: isSameLive ? previous.announced : null,
      lastSeenAt: now.toISOString(),
      startedAt: isSameLive ? previous.startedAt : startedAt.toISOString(),
      streamId: id,
    };
  }

  for (const { channel } of streams) {
    const current = next[channel]!;

    if (current.announced === null && isInDuo(next[otherChannel(channel)], now)) {
      next[channel] = { ...current, announced: 'covered' };
    }
  }

  return next;
}

function isInDuo(state: State[Channel], now: Date): boolean {
  return state?.announced === 'duo' && now.getTime() - Date.parse(state.lastSeenAt) < SAME_LIVE_DELAY;
}

function otherChannel(channel: Channel): Channel {
  return CHANNELS.find((other) => other !== channel)!;
}

function tagsOtherChannel({ channel, title }: Stream): boolean {
  return new RegExp(`(?<!\\w)@${otherChannel(channel)}(?!\\w)`, 'i').test(title);
}
