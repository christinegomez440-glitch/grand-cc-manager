
const {
  EmbedBuilder,
  ChannelType,
  PermissionFlagsBits
} = require('discord.js');

const { ownerIds } = require('../config');

const notifiedServers = new Set();

async function notifyOwners(client, guild, problem) {
  if (notifiedServers.has(guild.id)) return;

  notifiedServers.add(guild.id);

  for (const ownerId of ownerIds) {
    try {
      const owner = await client.users.fetch(ownerId);

      await owner.send(
        `⚠️ **Moderation Evidence Logging Problem**\n\n` +
        `Server: ${guild.name}\n` +
        `Server ID: ${guild.id}\n\n` +
        `Problem: ${problem}\n\n` +
        `Please check #moderation-evidence inside the Grand CC Bot | Support category and verify the bot's permissions.`
      );
    } catch (error) {
      console.error('[EVIDENCE] Could not notify owner:', error.message);
    }
  }
}

async function logModerationAction({
  guild,
  action,
  user,
  moderator,
  reason,
  message = null
}) {
  try {
    if (!guild) {
      console.error('[EVIDENCE] No server provided.');
      return false;
    }

    const channels = await guild.channels.fetch();

    const category = channels.find(channel =>
      channel &&
      channel.type === ChannelType.GuildCategory &&
      channel.name.trim().toLowerCase() === 'grand cc bot | support'
    );

    if (!category) {
      await notifyOwners(clientFor(message), guild,
        'Grand CC Bot | Support category was not found.');
      return false;
    }

    const evidenceChannel = channels.find(channel =>
      channel &&
      channel.type === ChannelType.GuildText &&
      channel.name.trim().toLowerCase() === 'moderation-evidence' &&
      channel.parentId === category.id
    );

    if (!evidenceChannel) {
      await notifyOwners(clientFor(message), guild,
        '#moderation-evidence was not found inside Grand CC Bot | Support.');
      return false;
    }

    const botMember = await guild.members.fetchMe();
    const permissions = evidenceChannel.permissionsFor(botMember);

    const requiredPermissions = [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks
    ];

    if (!permissions || !permissions.has(requiredPermissions)) {
      await notifyOwners(clientFor(message), guild,
        'The bot is missing View Channel, Send Messages, or Embed Links permission.');
      return false;
    }

    const targetUser = user || message?.author;
    const moderatorText = typeof moderator === 'string'
      ? moderator
      : moderator?.tag || moderator?.username || 'Grand CC Manager (Automatic)';

    const attachmentList = message
      ? [...message.attachments.values()]
          .map(file => `${file.name || 'Attachment'}: ${file.url}`)
          .join('\n')
      : '';

    const embed = new EmbedBuilder()
      .setColor(0x2ECC71)
      .setTitle(`🛡️ Moderation Action: ${String(action || 'UNKNOWN').toUpperCase()}`)
      .addFields(
        {
          name: 'Player',
          value: targetUser
            ? `${targetUser.tag || targetUser.username || 'Unknown'}\nID: ${targetUser.id}`
            : 'Unknown player'
        },
        {
          name: 'Moderator',
          value: moderatorText
        },
        {
          name: 'Reason',
          value: String(reason || 'No reason provided').slice(0, 1024)
        }
      )
      .setTimestamp();

    if (message) {
      embed.addFields(
        {
          name: 'Original Channel',
          value: `<#${message.channel.id}>`
        },
        {
          name: 'Original Message',
          value: String(message.content || 'No text content.').slice(0, 1024)
        },
        {
          name: 'Attachments / Images',
          value: (attachmentList || 'No attachments.').slice(0, 1024)
        }
      );

      embed.setFooter({
        text: `Message ID: ${message.id}`
      });
    }

    await evidenceChannel.send({
      embeds: [embed],
      allowedMentions: { parse: [] }
    });

    console.log(
      `[EVIDENCE] ${action} logged successfully in ${guild.name}.`
    );

    return true;

  } catch (error) {
    console.error('[EVIDENCE] Logging failed:', error.stack || error);

    if (guild) {
      await notifyOwners(
        clientFor(message),
        guild,
        `Evidence submission failed: ${error.message}`
      );
    }

    return false;
  }
}

// Compatibility wrapper for existing automatic-message moderation.
function logEvidence(message, reason) {
  return logModerationAction({
    guild: message?.guild,
    action: 'Automatic Moderation',
    user: message?.author,
    moderator: 'Grand CC Manager (Automatic Moderation)',
    reason,
    message
  });
}

// Gets the Discord client from the message when available.
function clientFor(message) {
  return message?.client;
}

module.exports = {
  logEvidence,
  logModerationAction
};
