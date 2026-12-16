
const {
  EmbedBuilder,
  ChannelType,
  PermissionFlagsBits
} = require('discord.js');

const { ownerIds } = require('../config');

const CATEGORY_NAME = 'grand cc bot | support';
const EVIDENCE_CHANNEL_NAME = 'moderation-evidence';
const GREEN = 0x2ECC71;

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
        `Please check #moderation-evidence inside Grand CC Bot | Support.`
      );
    } catch (error) {
      console.error('[EVIDENCE] Owner notification failed:', error.message);
    }
  }
}

async function getEvidenceChannel(guild, client) {
  const channels = await guild.channels.fetch();

  const category = channels.find(channel =>
    channel &&
    channel.type === ChannelType.GuildCategory &&
    channel.name.trim().toLowerCase() === CATEGORY_NAME
  );

  if (!category) {
    throw new Error(`Category "${CATEGORY_NAME}" was not found.`);
  }

  const evidenceChannel = channels.find(channel =>
    channel &&
    channel.type === ChannelType.GuildText &&
    channel.name.trim().toLowerCase() === EVIDENCE_CHANNEL_NAME &&
    channel.parentId === category.id
  );

  if (!evidenceChannel) {
    throw new Error(`#${EVIDENCE_CHANNEL_NAME} was not found inside the category.`);
  }

  const botMember = await guild.members.fetchMe();
  const permissions = evidenceChannel.permissionsFor(botMember);

  const required = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.EmbedLinks
  ];

  if (!permissions || !permissions.has(required)) {
    throw new Error(
      'Bot is missing View Channel, Send Messages, or Embed Links permission.'
    );
  }

  return evidenceChannel;
}

// Green log for successful moderation actions.
async function logModerationAction(client, guild, details = {}) {
  try {
    if (!guild) return false;

    const channel = await getEvidenceChannel(guild, client);

    const embed = new EmbedBuilder()
      .setColor(GREEN)
      .setTitle(`🟢 ${String(details.action || 'Moderation Action').toUpperCase()}`)
      .addFields(
        {
          name: 'Player',
          value: String(details.player || 'Unknown').slice(0, 1024)
        },
        {
          name: 'Moderator',
          value: String(details.moderator || 'Grand CC Manager').slice(0, 1024)
        },
        {
          name: 'Reason',
          value: String(details.reason || 'No reason provided').slice(0, 1024)
        }
      )
      .setTimestamp();

    if (details.extra) {
      embed.addFields({
        name: 'Additional Information',
        value: String(details.extra).slice(0, 1024)
      });
    }

    await channel.send({
      embeds: [embed],
      allowedMentions: { parse: [] }
    });

    console.log(
      `[EVIDENCE] ${details.action || 'Moderation action'} logged in ${guild.name}.`
    );

    return true;
  } catch (error) {
    console.error('[EVIDENCE] Moderation action logging failed:', error.message);

    if (guild) {
      await notifyOwners(client, guild, error.message);
    }

    return false;
  }
}

// Preserve original automatic moderation evidence logging.
async function logEvidence(message, reason) {
  try {
    const guild = message.guild;

    if (!guild) return false;

    const channel = await getEvidenceChannel(guild, message.client);

    const attachmentList = [...message.attachments.values()]
      .map(file => `${file.name || 'Attachment'}: ${file.url}`)
      .join('\n');

    const embed = new EmbedBuilder()
      .setColor(GREEN)
      .setTitle('🟢 AUTOMATIC MODERATION EVIDENCE')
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
          value: (message.content || 'No text content.').slice(0, 1024)
        },
        {
          name: 'Attachments / Images',
          value: (attachmentList || 'No attachments.').slice(0, 1024)
        }
      )
      .setTimestamp(message.createdAt)
      .setFooter({ text: `Message ID: ${message.id}` });

    await channel.send({
      embeds: [embed],
      allowedMentions: { parse: [] }
    });

    return true;
  } catch (error) {
    console.error('[EVIDENCE] Automatic evidence logging failed:', error.message);

    if (message.guild) {
      await notifyOwners(message.client, message.guild, error.message);
    }

    return false;
  }
}

module.exports = {
  logEvidence,
  logModerationAction
};
