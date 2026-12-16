
const {
  EmbedBuilder,
  PermissionFlagsBits
} = require('discord.js');

const { logChannelId } = require('../config');

async function log(client, message) {
  if (!logChannelId) {
    console.error('[LOG] LOG_CHANNEL_ID is not configured.');
    return false;
  }

  try {
    const channel = await client.channels.fetch(logChannelId);

    if (!channel || !channel.isTextBased() || !channel.guild) {
      console.error('[LOG] Configured log channel is unavailable.');
      return false;
    }

    const botMember = await channel.guild.members.fetchMe();
    const permissions = channel.permissionsFor(botMember);

    if (
      !permissions ||
      !permissions.has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks
      ])
    ) {
      console.error('[LOG] Bot is missing permissions in the log channel.');
      return false;
    }

    const embed = new EmbedBuilder()
      .setColor(0x2ECC71)
      .setTitle('🛡️ Grand CC Manager | Moderation Log')
      .setDescription(String(message || 'No details provided.').slice(0, 4000))
      .setTimestamp()
      .setFooter({
        text: 'Grand CC Manager • Moderation System'
      });

    await channel.send({
      embeds: [embed],
      allowedMentions: { parse: [] }
    });

    console.log('[LOG] Moderation log submitted successfully.');
    return true;

  } catch (error) {
    console.error('[LOG] Log delivery failed:', error.stack || error);
    return false;
  }
}

module.exports = { log };
