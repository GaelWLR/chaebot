import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, roleMention } from 'discord.js';
import type { MessageCreateOptions } from 'discord.js';

import type { Roles } from './loadAnnouncementsConfig.js';
import { CHANNELS, type Announcement, type Channel } from './types.js';

const NAMES: Record<Channel, string> = { chaellyn: 'Chaellyn', galateafr: 'Galatea' };

/**
 * Build the Discord message of a live announcement, mentioning only the roles it concerns
 */
export function buildMessage({ kind, stream }: Announcement, roles: Roles): MessageCreateOptions {
  const isDuo = kind === 'duo';
  const channels = isDuo ? CHANNELS : [stream.channel];
  const mentioned = [...(isDuo ? [roles.duo] : []), ...channels.map((channel) => roles[channel])];
  const sentence = isDuo
    ? `${channels.map((channel) => NAMES[channel]).join(' et ')} sont en live ensemble !`
    : `${NAMES[stream.channel]} est en live !`;
  const embed = new EmbedBuilder().setTitle(stream.title || sentence).setURL(linkOf(stream.channel));

  if (stream.game) {
    embed.addFields({ name: 'Jeu', value: stream.game });
  }

  const buttons = channels.map((channel) =>
    new ButtonBuilder()
      .setLabel(isDuo ? `Regarder ${NAMES[channel]}` : 'Regarder le live')
      .setStyle(ButtonStyle.Link)
      .setURL(linkOf(channel)),
  );

  return {
    allowedMentions: { roles: mentioned },
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)],
    content: `${mentioned.map(roleMention).join(' ')} ${sentence}`,
    embeds: [embed],
    enforceNonce: true,
    nonce: `${kind}-${stream.id}`,
  };
}

function linkOf(channel: Channel): string {
  return `https://www.twitch.tv/${channel}`;
}
