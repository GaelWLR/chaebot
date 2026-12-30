export const CHANNELS = ['chaellyn', 'galateafr'] as const;

export type Channel = (typeof CHANNELS)[number];

export type Kind = 'duo' | 'solo';

export type Stream = { channel: Channel; game: string; id: string; startedAt: Date; title: string };

export type ChannelState = {
  announced: Kind | 'covered' | null;
  lastSeenAt: string;
  startedAt: string;
  streamId: string;
};

export type State = Partial<Record<Channel, ChannelState>>;

export type Announcement = { kind: Kind; stream: Stream };
