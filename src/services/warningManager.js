const { addWarning } = require('./storage');
const { log } = require('./logging');

async function issueWarning(guild, user, moderatorId, reason, client) {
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

  return { warnings, banned, banError };
}

module.exports = { issueWarning };

