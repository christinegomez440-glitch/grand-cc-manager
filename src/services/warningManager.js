
const { EmbedBuilder } = require('discord.js');
const { addWarning } = require('./storage');
const { log } = require('./logging');

async function issueWarning(guild, user, moderatorId, reason, client, channel) {
  const warnings = addWarning(
    guild.id,
    user.id,
    moderatorId,
    reason
  );

  console.log(
    `[WARNING SYSTEM] ${user.tag}: ${warnings.length}/3 warnings`
  );

  let banned = false;
  let banError = null;

  if (warnings.length >= 3) {
    console.log(`[WARNING SYSTEM] Attempting permanent ban for ${user.tag}`);

    try {
      await guild.members.ban(user.id, {
        reason: `Automatic permanent ban: reached 3 warnings. Latest violation: ${reason}`
      });

      banned = true;

      console.log(`[WARNING SYSTEM] BAN SUCCESS: ${user.tag}`);

      await log(
        client,
        `AUTOMATIC BAN: ${user.tag} (${user.id}) reached ${warnings.length} warnings.`
      );
    } catch (error) {
      banError = error.message;

      console.error(`[WARNING SYSTEM] BAN FAILED: ${user.tag}`, error);

      await log(
        client,
        `BAN FAILED: ${user.tag} (${user.id}). Error: ${error.message}`
      );
    }
  }

  const embed = new EmbedBuilder()
    .setColor(banned ? 0xE74C3C : 0xF1C40F)
    .setTitle('⚠️ Warning Notice')
    .setDescription(`${user} has been warned.`)
    .addFields(
      { name: 'Warning', value: `${warnings.length}/3`, inline: true },
      { name: 'Reason', value: reason }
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
  }

  // Public warning in the channel where the violation happened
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

  // Private warning in the player's DMs
  try {
    await user.send({ embeds: [embed] });
  } catch (error) {
    console.log(`[WARNING SYSTEM] Could not DM ${user.tag}`);
  }

  return { warnings, banned, banError };
}

module.exports = { issueWarning };

