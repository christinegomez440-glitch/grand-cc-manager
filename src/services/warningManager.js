
const { EmbedBuilder } = require('discord.js');
const { addWarning } = require('./storage');
const { log } = require('./logging');
const { logModerationAction } = require('./evidenceLogger');

async function issueWarning(
  guild,
  user,
  moderatorId,
  reason,
  client,
  channel,
  options = {}
) {
  const warnings = addWarning(
    guild.id,
    user.id,
    moderatorId,
    reason
  );

  const warningLimit = options.warningLimit || 3;
  let banned = false;
  let banError = null;

  console.log(
    `[WARNING SYSTEM] ${user.tag}: ${warnings.length} warnings`
  );

  const moderator =
    moderatorId === 'AUTO_MODERATION'
      ? 'Grand CC Manager (Auto Moderation)'
      : moderatorId;

  // Keep the complete reason in moderator evidence logs.
  await logModerationAction(client, guild, {
    action: 'Warning',
    player: `${user.tag} (${user.id})`,
    moderator,
    reason,
    extra: `Total warnings: ${warnings.length}`
  });

  await log(
    client,
    `WARNING ISSUED\n` +
    `Player: ${user.tag} (${user.id})\n` +
    `Moderator: ${moderator}\n` +
    `Total warnings: ${warnings.length}\n` +
    `Reason: ${reason}`
  );

  // Automatic permanent ban, only when enabled for this server.
  if (
    options.autoBan === true &&
    warnings.length >= warningLimit
  ) {
    try {
      await guild.members.ban(user.id, {
        reason: `Automatic ban: reached ${warningLimit} warnings.`
      });

      banned = true;

      await logModerationAction(client, guild, {
        action: 'Automatic Ban',
        player: `${user.tag} (${user.id})`,
        moderator: 'Grand CC Manager (Auto Moderation)',
        reason: `Reached ${warningLimit} warnings.`,
        extra: 'Permanently banned automatically.'
      });

      await log(
        client,
        `AUTOMATIC BAN\n` +
        `Player: ${user.tag} (${user.id})\n` +
        `Server: ${guild.name}\n` +
        `Reason: Reached ${warningLimit} warnings.`
      );

    } catch (error) {
      banError = error.message;

      console.error(
        `[WARNING SYSTEM] Automatic ban failed for ${user.tag}:`,
        error
      );
    }
  }

  // Public-facing reason can be different from the private evidence reason.
  const publicReason = options.publicReason || reason;

  const embed = new EmbedBuilder()
    .setColor(banned ? 0xE74C3C : 0xF1C40F)
    .setTitle(banned ? '🔨 Automatic Ban' : '⚠️ Warning Notice')
    .setDescription(
      banned
        ? `${user} received their ${warningLimit}th warning and was permanently banned.`
        : `${user} has been warned.`
    )
    .addFields(
      {
        name: 'Total Warnings',
        value: `${warnings.length}`,
        inline: true
      },
      {
        name: 'Reason',
        value: String(publicReason).slice(0, 1024)
      }
    )
    .setTimestamp();

  if (channel) {
    try {
      await channel.send({
        content: `${user}`,
        embeds: [embed],
        allowedMentions: { users: [user.id] }
      });
    } catch (error) {
      console.error('[WARNING SYSTEM] Public warning failed:', error);
    }
  }

  try {
    await user.send({ embeds: [embed] });
  } catch (error) {
    console.log(`[WARNING SYSTEM] Could not DM ${user.tag}`);
  }

  return {
    warnings,
    banned,
    banError
  };
}

module.exports = { issueWarning };
