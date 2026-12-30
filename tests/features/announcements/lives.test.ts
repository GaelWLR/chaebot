import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chooseAnnouncements, markAnnounced, observe } from '../../../src/features/announcements/lives.js';
import type { Channel, State, Stream } from '../../../src/features/announcements/types.js';

const START = Date.parse('2026-12-30T20:00:00Z');
const HOUR = 60 * 60_000;
const MINUTE = 60_000;

function at(offset: number): Date {
  return new Date(START + offset);
}

function live(channel: Channel, offset = 0, title = 'Playing', id = `${channel}-1`): Stream {
  return { channel, game: 'Game', id, startedAt: at(offset), title };
}

function run(state: State, streams: Stream[], now: Date) {
  const observed = observe(state, streams, now);
  const announcements = chooseAnnouncements(observed, streams, now);

  return { announcements, state: announcements.reduce(markAnnounced, observed) };
}

function sent({ announcements }: ReturnType<typeof run>) {
  return announcements.map(({ kind, stream }) => `${kind} ${stream.channel}`);
}

test('announces each channel alone', () => {
  const first = run({}, [live('chaellyn')], at(MINUTE));
  const second = run(first.state, [live('galateafr', HOUR)], at(HOUR + MINUTE));

  assert.deepEqual(sent(first), ['solo chaellyn']);
  assert.deepEqual(sent(second), ['solo galateafr']);
});

test('announces two channels starting together as two solos', () => {
  const result = run({}, [live('chaellyn'), live('galateafr')], at(MINUTE));

  assert.deepEqual(sent(result), ['solo chaellyn', 'solo galateafr']);
});

test('announces one duo, from chaellyn, when both titles tag the other', () => {
  const streams = [live('galateafr', 0, 'With @chaellyn'), live('chaellyn', 0, 'With @galateafr')];

  assert.deepEqual(sent(run({}, streams, at(MINUTE))), ['duo chaellyn']);
});

test('announces a duo from the only live title tagging the other channel', () => {
  assert.deepEqual(sent(run({}, [live('chaellyn', 0, 'With @GalateaFR!')], at(MINUTE))), ['duo chaellyn']);
  assert.deepEqual(sent(run({}, [live('galateafr', 0, '@chaellyn and me')], at(MINUTE))), ['duo galateafr']);
});

test('ignores a longer name and a name without @', () => {
  for (const title of ['With @galateafr2', 'With galateafr', 'mail@galateafr']) {
    assert.deepEqual(sent(run({}, [live('chaellyn', 0, title)], at(MINUTE))), ['solo chaellyn'], title);
  }
});

test('stays silent for the second channel of an announced duo, even once the first ends', () => {
  const duo = live('chaellyn', 0, 'With @galateafr');
  const second = live('galateafr', 2 * HOUR);
  const first = run({}, [duo], at(MINUTE));
  const joined = run(first.state, [duo, second], at(2 * HOUR + MINUTE));
  const alone = run(joined.state, [second], at(2 * HOUR + 2 * MINUTE));

  assert.deepEqual(sent(joined), []);
  assert.deepEqual(sent(alone), []);
});

test('ignores a tag added during an announced live', () => {
  const first = run({}, [live('chaellyn')], at(MINUTE));
  const tagged = run(first.state, [live('chaellyn', 0, 'With @galateafr')], at(2 * MINUTE));

  assert.deepEqual(sent(tagged), []);
});

test('announces a duo when the second channel starts with the tag', () => {
  const first = run({}, [live('chaellyn')], at(MINUTE));
  const streams = [live('chaellyn'), live('galateafr', HOUR, 'With @chaellyn')];

  assert.deepEqual(sent(run(first.state, streams, at(HOUR + MINUTE))), ['duo galateafr']);
});

test('treats a new stream as the same live under 10 minutes after it was last seen', () => {
  const { state } = run({}, [live('chaellyn')], at(MINUTE));
  const soon = live('chaellyn', 11 * MINUTE - 1000, 'Back', 'chaellyn-2');
  const late = live('chaellyn', 11 * MINUTE, 'Back', 'chaellyn-2');

  assert.deepEqual(sent(run(state, [soon], at(12 * MINUTE))), []);
  assert.deepEqual(sent(run(state, [late], at(12 * MINUTE))), ['solo chaellyn']);
});

test('keeps a stream announced after a long time without any check', () => {
  const { state } = run({}, [live('chaellyn')], at(MINUTE));

  assert.deepEqual(sent(run(state, [live('chaellyn')], at(2 * HOUR))), []);
});

test('announces only a live started less than 30 minutes ago', () => {
  assert.deepEqual(sent(run({}, [live('chaellyn')], at(29 * MINUTE))), ['solo chaellyn']);
  assert.deepEqual(sent(run({}, [live('chaellyn')], at(30 * MINUTE))), []);
});

test('chooses an announcement again until it is marked as sent', () => {
  const streams = [live('chaellyn'), live('galateafr', 0, 'With @chaellyn')];
  const observed = observe({}, streams, at(MINUTE));
  const failed = chooseAnnouncements(observed, streams, at(MINUTE));
  const retried = run(observed, streams, at(2 * MINUTE));

  assert.deepEqual(retried.announcements, failed);
  assert.deepEqual(sent(retried), ['duo galateafr']);
});

function check(state: State, minutes: number, ...streams: Stream[]) {
  return run(state, streams, at(minutes * MINUTE));
}

test('announces a new live of the duo channel while the silenced channel is still live', () => {
  const duo = live('chaellyn', 0, 'With @galateafr');
  const joining = live('galateafr', 65 * MINUTE);
  const first = check({}, 0, duo);
  const joined = check(first.state, 66, duo, joining);
  const left = check(joined.state, 70, joining);
  const back = check(left.state, 90, live('chaellyn', 90 * MINUTE, 'Back', 'chaellyn-2'), joining);

  assert.deepEqual(sent(joined), []);
  assert.deepEqual(sent(back), ['solo chaellyn']);
});

test('does not let a silenced channel silence in turn', () => {
  const joining = live('galateafr', 65 * MINUTE);
  const returning = live('chaellyn', 90 * MINUTE, 'Back', 'chaellyn-2');
  const first = check({}, 0, live('chaellyn', 0, 'With @galateafr'));
  const seen = check(first.state, 60, live('chaellyn', 0, 'With @galateafr'));
  const joined = check(seen.state, 65, joining);
  const back = check(joined.state, 90, returning, joining);
  const gone = check(back.state, 91, returning);
  const again = check(gone.state, 111, returning, live('galateafr', 111 * MINUTE, 'Back', 'galateafr-2'));

  assert.deepEqual(sent(joined), []);
  assert.deepEqual(sent(back), ['solo chaellyn']);
  assert.deepEqual(sent(again), ['solo galateafr']);
});

test('silences the second channel until the duo was last seen 10 minutes ago', () => {
  const { state } = check({}, 1, live('chaellyn', 0, 'With @galateafr'));
  const soon = 11 * MINUTE - 1000;
  const late = 11 * MINUTE;

  assert.deepEqual(sent(run(state, [live('galateafr', soon)], at(soon))), []);
  assert.deepEqual(sent(run(state, [live('galateafr', late)], at(late))), ['solo galateafr']);
});

test('keeps the start of a live across a short cut', () => {
  const first = check({}, 120, live('chaellyn'));
  const back = check(first.state, 124, live('chaellyn', 123 * MINUTE, 'Back', 'chaellyn-2'));

  assert.deepEqual(sent(first), []);
  assert.deepEqual(sent(back), []);
});

test('records a duo sent while both channels are live on both of them', () => {
  const streams = [live('chaellyn', 0, 'With @galateafr'), live('galateafr')];
  const first = check({}, 1, ...streams);

  assert.equal(first.state.chaellyn?.announced, 'duo');
  assert.equal(first.state.galateafr?.announced, 'duo');
  assert.deepEqual(sent(check(first.state, 2, ...streams)), []);
});
