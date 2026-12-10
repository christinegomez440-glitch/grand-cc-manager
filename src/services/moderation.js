const { loadModerationRules } = require('./rules');
const config = require('../config');
const { issueWarning } = require('./warningManager');
const { log } = require('./logging');

function hasUrl(text) {
  return /(https?:\/\/|www\.)\S+/i.test(text);
}

function hasInvite(text) {
  return /(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)[\w-]+/i.test(text);
}

function hasAllowedDomain(text, allowed = []) {
  const matches = text.match(/https?:\/\/[^\s]+|www\.[^\s]+/gi) || [];
  if (!matches.length) return false;

  return matches.every(raw => {
    try {
      const hostname = new URL(
        raw.startsWith('www.') ? `https://${raw}` : raw
      ).hostname.toLowerCase();

      return allowed.some(domain =>
        hostname === domain || hostname.endsWith(`.${domain}`)
      );
    } catch {
      return false;
    }
  });
}

async function issueAutoWarning(message, reason, policy) {
  if (policy.delete_message) {
    try {
  await message.delete();
} catch (error) {
  console.error('Message deletion failed:', error);
}
  }

  if (policy.warn) {
    const result = await issueWarning(
      message.guild,
      message.author,
      'AUTO_MODERATION',
      reason,
      message.client
    );

    const total = result.warnings.length;

    let notification;

    if (result.banned) {
      notification = `You received your third warning in **${message.guild.name}** and have been permanently banned. Reason: ${reason}`;
    } else if (result.banError) {
      notification = `You received warning ${total} in **${message.guild.name}**. The automatic ban failed. Administrators have been notified.`;
    } else {
      notification = `You received warning ${total} of 3 in **${message.guild.name}**: ${reason}`;
    }

    try {
      await message.author.send(notification);
    } catch {}
  }

  await log(
    message.client,
    `Auto-moderation: ${message.author.tag} (${message.author.id}) in #${message.channel.name}: ${reason}`
  );
}

async function handleMessage(message) {
  if (!message.guild || message.author.bot) return;

  if (message.guild.id !== config.guildId) return;

  const rules = loadModerationRules();

  const exemptUsers = rules.exempt_user_ids || [];
  const exemptRoles = rules.exempt_roles || [];
  const exemptChannels = rules.exempt_channels || [];

  if (
    exemptUsers.includes(message.author.id) ||
    exemptChannels.includes(message.channel.id) ||
    message.member?.roles.cache.some(role => exemptRoles.includes(role.id))
  ) return;

  const text = message.content || '';

  const linkPolicy = rules.links || {};

  if (
    linkPolicy.enabled &&
    hasUrl(text) &&
    !(linkPolicy.allow_links &&
      hasAllowedDomain(text, linkPolicy.allowed_domains || []))
  ) {
    await issueAutoWarning(
      message,
      'Posting links is not allowed.',
      linkPolicy
    );
    return;
  }

  const adPolicy = rules.server_advertising || {};
  const phrases = (adPolicy.detect_phrases || [])
    .map(x => x.toLowerCase());

  const advertising = adPolicy.enabled && (
    (adPolicy.detect_invites && hasInvite(text)) ||
    phrases.some(phrase => text.toLowerCase().includes(phrase))
  );

  if (advertising) {
    await issueAutoWarning(
      message,
      'Server advertising is not allowed.',
      adPolicy
    );
  }
}

module.exports = { handleMessage };

