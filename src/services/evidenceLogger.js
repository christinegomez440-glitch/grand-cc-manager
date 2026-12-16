
const {
  EmbedBuilder,
  ChannelType,
  PermissionFlagsBits
} = require('discord.js');

const { ownerIds } = require('../config');

const notifiedServers = new Set();

async function notifyOwners(client, guildName, guildId, problem) {
  if (notifiedServers.has(guildId)) return;

  notifiedServers.add(guildId);

  for (const ownerId of ownerIds) {
    try {
      const owner = await client.users.fetch(ownerId);

      await owner.send(
        `⚠️ **Moderation Evidence Logging Problem**\n\n` +
        `Server: ${guildName}\n` +
        `Server ID: ${guildId}\n\n` +
        `Problem: ${problem}\n\n` +
        `Please check the #moderation-evidence channel inside the Security Moderations category and verify the bot's permissions.`
      );
    } catch (error) {
      console.error('[EVIDENCE] Could not notify owner:', error.message);
    }
  }
}

async function logEvidence(message, reason) {
  try {
    const guild = message.guild;

    if (!guild) {
      console.error('[EVIDENCE] Message has no guild.');
      return false;
    }

    // Fetch the server's channels.
    const channels = await guild.channels.fetch();

    // Find the Security Moderations category.
    const category = channels.find(channel =>
      channel &&
      channel.type === ChannelType.GuildCategory &&
      channel.name.trim().toLowerCase() === 'grand cc bot | support'
    );

    if (!category) {
      const problem = 'Security Moderations category was not found.';

      console.error(`[EVIDENCE] ${problem} Server: ${guild.name}`);

      await notifyOwners(
        message.client,
        guild.name,
        guild.id,
        problem
      );

      return false;
    }

    // Find the evidence channel inside that category.
    const evidenceChannel = channels.find(channel =>
      channel &&
      channel.type === ChannelType.GuildText &&
      channel.name.trim().toLowerCase() === 'moderation-evidence' &&
      channel.parentId === category.id
    );

    if (!evidenceChannel) {
      const problem =
        '#moderation-evidence was not found inside Security Moderations.';

      console.error(`[EVIDENCE] ${problem} Server: ${guild.name}`);

      await notifyOwners(
        message.client,
        guild.name,
        guild.id,
        problem
      );

      return false;
    }

    // Check the bot's permissions in the evidence channel.
    const botMember = await guild.members.fetchMe();

    const permissions = evidenceChannel.permissionsFor(botMember);

    const requiredPermissions = [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks
    ];

    if (!permissions || !permissions.has(requiredPermissions)) {
      const problem =
        'The bot is missing View Channel, Send Messages, or Embed Links permission.';

      console.error(`[EVIDENCE] ${problem} Server: ${guild.name}`);

      await notifyOwners(
        message.client,
        guild.name,
        guild.id,
        problem
      );

      return false;
    }

    // Collect original message attachments.
    const attachmentList = [...message.attachments.values()]
      .map(file => `${file.name || 'Attachment'}: ${file.url}`)
      .join('\n');

    const content = message.content || 'No text content.';

    // Create the evidence embed.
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
          value: String(reason || 'Unspecified violation').slice(0, 1024)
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
          value: (attachmentList || 'No attachments.').slice(0, 1024)
        }
      )
      .setTimestamp(message.createdAt)
      .setFooter({
        text: `Message ID: ${message.id}`
      });

    // Submit evidence.
    await evidenceChannel.send({
      embeds: [embed],
      allowedMentions: { parse: [] }
    });

    console.log(
      `[EVIDENCE] Successfully submitted evidence in ${guild.name}.`
    );

    return true;

  } catch (error) {
    console.error(
      '[EVIDENCE] Evidence logging failed:',
      error.stack || error
    );

    if (message.guild) {
      await notifyOwners(
        message.client,
        message.guild.name,
        message.guild.id,
        `Evidence submission failed: ${error.message}`
      );
    }

    return false;
  }
}

module.exports = { logEvidence };
