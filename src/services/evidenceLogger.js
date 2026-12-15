
const { EmbedBuilder, ChannelType } = require('discord.js');
const { ownerIds } = require('../config');

const notifiedServers = new Set();

async function notifyOwners(client, guildName, guildId) {
  if (notifiedServers.has(guildId)) return;

  notifiedServers.add(guildId);

  for (const ownerId of ownerIds) {
    try {
      const owner = await client.users.fetch(ownerId);

      await owner.send(
        `⚠️ **Moderation Evidence Channel Missing**\n\n` +
        `Server: ${guildName}\n` +
        `Server ID: ${guildId}\n\n` +
        `Please create #moderation-evidence inside the Security Moderations category.`
      );
    } catch (error) {
      console.error('[EVIDENCE] Could not notify owner:', error.message);
    }
  }
}

async function logEvidence(message, reason) {
  try {
    const guild = message.guild;

    // Find the Security Moderations category.
    const channels = await guild.channels.fetch();

    const category = channels.find(channel =>
      channel.type === ChannelType.GuildCategory &&
      channel.name.toLowerCase() === 'security moderations'
    );

    // Find the evidence channel inside that category.
    const evidenceChannel = channels.find(channel =>
      channel.name === 'moderation-evidence' &&
      channel.parentId === category?.id &&
      channel.isTextBased()
    );

    if (!evidenceChannel) {
      console.error(
        `[EVIDENCE] Missing #moderation-evidence in ${guild.name}`
      );

      await notifyOwners(message.client, guild.name, guild.id);
      return false;
    }

    const attachmentList = [...message.attachments.values()]
      .map(file => `${file.name || 'Attachment'}: ${file.url}`)
      .join('\n');

    const content = message.content || 'No text content.';

    const embed = new EmbedBuilder()
      .setTitle('🚨 Moderation Violation Evidence')
      .setColor(0xE74C3C)
      .addFields(
        {
          name: 'Player',
          value: `${message.author.tag}\nID: ${message.author.id}`
        },
        {
          name: 'Violation',
          value: reason
        },
        {
          name: 'Channel',
          value: `<#${message.channel.id}>`
        },
        {
          name: 'Original Message',
          value: content.slice(0, 1024)
        },
        {
          name: 'Attachments / Images',
          value: (attachmentList || 'No attachments.')
            .slice(0, 1024)
        }
      )
      .setTimestamp(message.createdAt)
      .setFooter({
        text: `Message ID: ${message.id}`
      });

    await evidenceChannel.send({
      embeds: [embed],
      allowedMentions: { parse: [] }
    });

    return true;

  } catch (error) {
    console.error('[EVIDENCE] Evidence logging failed:', error);

    await notifyOwners(
      message.client,
      message.guild.name,
      message.guild.id
    );

    return false;
  }
}

module.exports = { logEvidence };
