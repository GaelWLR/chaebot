import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ActionRowBuilder, ButtonBuilder, EmbedBuilder } from 'discord.js';

import { buildMessage } from '../../../src/features/announcements/buildMessage.js';
import type { Announcement, Channel, Kind } from '../../../src/features/announcements/types.js';

const ROLES = { chaellyn: '111', duo: '333', galateafr: '222' };

function announcement(kind: Kind, channel: Channel, title = 'Playing', game = 'Game'): Announcement {
  return { kind, stream: { channel, game, id: '1', startedAt: new Date('2026-12-30T20:00:00Z'), title } };
}

function build(value: Announcement) {
  const { allowedMentions, components, content, embeds, enforceNonce, nonce } = buildMessage(value, ROLES);

  const sent = {
    allowedMentions,
    content,
    embeds: (embeds as EmbedBuilder[]).map((embed) => embed.toJSON()),
    enforceNonce,
    nonce,
    rows: (components as ActionRowBuilder<ButtonBuilder>[]).map((row) => row.toJSON()),
  };

  return JSON.parse(JSON.stringify(sent)) as typeof sent;
}

function embed(channel: Channel, title: string) {
  return { fields: [{ name: 'Jeu', value: 'Game' }], title, url: `https://www.twitch.tv/${channel}` };
}

function row(...buttons: [label: string, channel: Channel][]) {
  return {
    components: buttons.map(([label, channel]) => ({
      label,
      style: 5,
      type: 2,
      url: `https://www.twitch.tv/${channel}`,
    })),
    type: 1,
  };
}

test('announces chaellyn alone', () => {
  assert.deepEqual(build(announcement('solo', 'chaellyn')), {
    allowedMentions: { roles: ['111'] },
    content: '<@&111> Chaellyn est en live !',
    embeds: [embed('chaellyn', 'Playing')],
    enforceNonce: true,
    nonce: 'solo-1',
    rows: [row(['Regarder le live', 'chaellyn'])],
  });
});

test('announces galateafr alone', () => {
  assert.deepEqual(build(announcement('solo', 'galateafr')), {
    allowedMentions: { roles: ['222'] },
    content: '<@&222> Galatea est en live !',
    embeds: [embed('galateafr', 'Playing')],
    enforceNonce: true,
    nonce: 'solo-1',
    rows: [row(['Regarder le live', 'galateafr'])],
  });
});

test('announces a duo with three roles, two links and the embed of the tagging stream', () => {
  assert.deepEqual(build(announcement('duo', 'galateafr', 'With @chaellyn')), {
    allowedMentions: { roles: ['333', '111', '222'] },
    content: '<@&333> <@&111> <@&222> Chaellyn et Galatea sont en live ensemble !',
    embeds: [embed('galateafr', 'With @chaellyn')],
    enforceNonce: true,
    nonce: 'duo-1',
    rows: [row(['Regarder Chaellyn', 'chaellyn'], ['Regarder Galatea', 'galateafr'])],
  });
});

test('replaces an empty title with the sentence of the announcement', () => {
  assert.equal(build(announcement('solo', 'chaellyn', '')).embeds[0]?.title, 'Chaellyn est en live !');
  assert.equal(build(announcement('solo', 'galateafr', '')).embeds[0]?.title, 'Galatea est en live !');
  assert.equal(
    build(announcement('duo', 'chaellyn', '')).embeds[0]?.title,
    'Chaellyn et Galatea sont en live ensemble !',
  );
});

test('leaves out the field of an empty game', () => {
  assert.equal(build(announcement('solo', 'chaellyn', 'Playing', '')).embeds[0]?.fields, undefined);
});
