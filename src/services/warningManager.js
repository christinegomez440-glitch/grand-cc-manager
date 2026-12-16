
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

  const autoBanEnabled = options.autoBan !== false;
  const warningLimit = options.warningLimit || 3;

  console.log(
    `[WARNING SYSTEM] ${user.tag}: ${warnings.length}/${warningLimit} warnings`
  );

  const moderator =
    moderatorId === 'AUTO_MODERATION'
      ? 'Grand CC Manager (Auto Moderation)'
      : moderatorId;

  // Log the warning in the green evidence channel.
  await logModerationAction(client, guild, {
    action: 'Warning',
    player: `${user.tag} (${user.id})`,
    moderator,
    reason,
    extra: `Warning count: ${warnings.length}/${warningLimit}`
  });

  // Keep the existing general log.
  await log(
    client,
    `WARNING ISSUED\n` +
    `Player: ${user.tag} (${user.id})\n` +
    `Moderator: ${moderator}\n` +
    `Warning count: ${warnings.length}/${warningLimit}\n` +
    `Reason: ${reason}`
  );

  let banned = false;
  let banError = null;

  // Automatically ban after reaching the warning limit.
  if (autoBanEnabled && warnings.length >= warningLimit) {
    console.log(`[WARNING SYSTEM] Attempting permanent ban for ${user.tag}`);

    try {
      await guild.members.ban(user.id, {
        reason: `Automatic permanent ban: reached ${warningLimit} warnings. Latest violation: ${reason}`
      });

      banned = true;

      console.log(`[WARNING SYSTEM] BAN SUCCESS: ${user.tag}`);

      // Log successful automatic ban in the green evidence channel.
      await logModerationAction(client, guild, {
        action: 'Automatic Ban',
        player: `${user.tag} (${user.id})`,
        moderator: 'Grand CC Manager (Automatic Warning System)',
        reason: `Reached ${warningLimit} warnings.`,
        extra: `Latest violation: ${reason}`
      });

      await log(
        client,
        `AUTOMATIC BAN SUCCESSFUL\n` +
        `Player: ${user.tag} (${user.id})\n` +
        `Action: Permanent ban\n` +
        `Reason: Reached ${warningLimit} warnings.\n` +
        `Latest violation: ${reason}`
      );

    } catch (error) {
      banError = error.message;

      console.error(`[WARNING SYSTEM] BAN FAILED: ${user.tag}`, error);

      await log(
        client,
        `AUTOMATIC BAN FAILED\n` +
        `Player: ${user.tag} (${user.id})\n` +
        `Error: ${error.message}`
      );
    }
  }

  const embed = new EmbedBuilder()
    .setColor(banned ? 0xE74C3C : 0xF1C40F)
    .setTitle('⚠️ Warning Notice')
    .setDescription(`${user} has been warned.`)
    .addFields(
      {
        name: 'Warning',
        value: `${warnings.length}/${warningLimit}`,
        inline: true
      },
      {
        name: 'Reason',
        value: String(reason).slice(0, 1024)
      }
    )
    .setTimestamp();

  if (banned) {
    embed.addFields({
      name: 'Action',
      value: 'The player has been permanently banned.'
    });
  } else if (banError) {
    embed.addFields({
      name: 'Action',
      value: 'The automatic ban failed. Administrators have been notified.'
    });
  } else if (!autoBanEnabled && warnings.length >= warningLimit) {
    embed.addFields({
      name: 'Action',
      value: 'The warning limit was reached, but automatic banning is disabled.'
    });
  }

  // Public warning notice.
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

  // Private warning notice.
  try {
    await user.send({ embeds: [embed] });
  } catch (error) {
    console.log(`[WARNING SYSTEM] Could not DM ${user.tag}`);
  }

  return { warnings, banned, banError };
}

module.exports = { issueWarning };
