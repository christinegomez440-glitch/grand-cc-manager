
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

  // Warnings are recorded but never trigger a permanent ban.
  const warningLimit = options.warningLimit || 3;

  console.log(
    `[WARNING SYSTEM] ${user.tag}: ${warnings.length} warnings`
  );

  const moderator =
    moderatorId === 'AUTO_MODERATION'
      ? 'Grand CC Manager (Auto Moderation)'
      : moderatorId;

  // Log the warning in the evidence channel.
  await logModerationAction(client, guild, {
    action: 'Warning',
    player: `${user.tag} (${user.id})`,
    moderator,
    reason,
    extra: `Total warnings: ${warnings.length}`
  });

  // Keep the existing general log.
  await log(
    client,
    `WARNING ISSUED\n` +
    `Player: ${user.tag} (${user.id})\n` +
    `Moderator: ${moderator}\n` +
    `Total warnings: ${warnings.length}\n` +
    `Reason: ${reason}`
  );

  const embed = new EmbedBuilder()
    .setColor(0xF1C40F)
    .setTitle('⚠️ Warning Notice')
    .setDescription(`${user} has been warned.`)
    .addFields(
      {
        name: 'Total Warnings',
        value: `${warnings.length}`,
        inline: true
      },
      {
        name: 'Reason',
        value: String(reason).slice(0, 1024)
      }
    )
    .setTimestamp();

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

  return { warnings };
}

module.exports = { issueWarning };
