
const {
  EmbedBuilder,
  PermissionFlagsBits,
  ChannelType
} = require('discord.js');

const { logChannelId } = require('../config');

async function log(client, message, guild = null) {
  try {
    let channel = null;

    // Moderation logs go to the channel inside the affected server.
    if (guild) {
      const channels = await guild.channels.fetch();

      channel = channels.find(ch =>
        ch &&
        ch.type === ChannelType.GuildText &&
        ch.name.toLowerCase() === 'moderation-logs-from-bot'
      );

      if (!channel) {
        console.error(
          `[LOG] #moderation-logs-from-bot not found in ${guild.name}.`
        );
        return false;
      }
    } else {
      // Preserve the existing global logging destination for other logs.
      if (!logChannelId) return false;

      channel = await client.channels.fetch(logChannelId);
    }

    if (!channel || !channel.isTextBased() || !channel.guild) {
      console.error('[LOG] Log channel is unavailable.');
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
      console.error(
        `[LOG] Missing permissions in #${channel.name} (${channel.guild.name}).`
      );
      return false;
    }

    const embed = new EmbedBuilder()
      .setColor(0x2ECC71)
      .setTitle('🛡️ Grand CC Manager | Moderation Log')
      .setDescription(
        String(message || 'No details provided.').slice(0, 4000)
      )
      .setTimestamp()
      .setFooter({
        text: 'Grand CC Manager • Moderation System'
      });

    await channel.send({
      embeds: [embed],
      allowedMentions: { parse: [] }
    });

    console.log(
      `[LOG] Successfully submitted log in ${channel.guild.name}.`
    );

    return true;

  } catch (error) {
    console.error('[LOG] Log delivery failed:', error.stack || error);
    return false;
  }
}

module.exports = { log };
