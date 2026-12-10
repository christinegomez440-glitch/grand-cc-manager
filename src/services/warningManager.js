const { addWarning } = require('./storage');
const { log } = require('./logging');

async function issueWarning(guild, user, moderatorId, reason, client) {
  const warnings = addWarning(
    guild.id,
    user.id,
    moderatorId,
    reason
  );

  let banned = false;
  let banError = null;

  if (warnings.length >= 3) {
    try {
      await guild.members.ban(user.id, {
        reason: `Automatic ban: reached 3 warnings. Latest violation: ${reason}`
      });

      banned = true;

      await log(
        client,
        `AUTOMATIC BAN: ${user.tag} (${user.id}) reached ${warnings.length} warnings.`
      );
    } catch (error) {
      banError = error.message;

      await log(
        client,
        `BAN FAILED: ${user.tag} (${user.id}) reached ${warnings.length} warnings. Error: ${error.message}`
      );
    }
  }

  return { warnings, banned, banError };
}

module.exports = { issueWarning };
