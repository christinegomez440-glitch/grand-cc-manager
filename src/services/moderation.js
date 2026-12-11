const { PermissionFlagsBits } = require('discord.js');
const { loadModerationRules } = require('./rules');
const { issueWarning } = require('./warningManager');
const { log } = require('./logging');

function extractUrls(text) {
  return text.match(
    /(?:https?:\/\/|www\.)[^\s]+|(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?:\/[^\s]*)?/gi
  ) || [];
}

function cleanUrl(raw) {
  return raw.replace(/[),.!?;:'"]+$/g, '');
}

function hasUrl(text) {
  return extractUrls(text).length > 0;
}

function containsOnlyGifLinks(text) {
  const urls = extractUrls(text);

  if (!urls.length) return false;

  const gifDomains = [
  'tenor.com',
  'giphy.com',
  'klipy.com'
];

  return urls.every(raw => {
    try {
      const url = cleanUrl(raw);
      const hostname = new URL(
        /^https?:\/\//i.test(url) ? url : `https://${url}`
      ).hostname.toLowerCase();

      return gifDomains.some(domain =>
        hostname === domain || hostname.endsWith(`.${domain}`)
      );
    } catch {
      return false;
    }
  });
}

function hasInvite(text) {
  return /(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)[\w-]+/i.test(text);
}

function hasAllowedDomain(text, allowed = []) {
  const matches = extractUrls(text);
  if (!matches.length) return false;

  return matches.every(raw => {
    try {
      const url = cleanUrl(raw);
      const hostname = new URL(
        url.startsWith('www.') || !/^https?:\/\//i.test(url)
          ? `https://${url}`
          : url
      ).hostname.toLowerCase();

      return allowed.some(domain => {
        const cleanDomain = domain.toLowerCase().trim();
        return cleanDomain &&
          (hostname === cleanDomain ||
           hostname.endsWith(`.${cleanDomain}`));
      });
    } catch {
      return false;
    }
  });
}

function containsBlockedLanguage(text, blockedWords = []) {
  const normalised = text.toLowerCase();

  return blockedWords.some(word => {
    if (typeof word !== 'string' || !word.trim()) return false;

    const escaped = word.trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+');

    const pattern = new RegExp(
      `(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`,
      'iu'
    );

    return pattern.test(normalised);
  });
}

async function issueAutoWarning(message, reason, policy) {
  console.log('[PUNISHMENT DEBUG]', {
  messageId: message.id,
  user: message.author.tag,
  reason,
  content: message.content,
  attachments: [...message.attachments.values()].map(a => ({
    name: a.name,
    url: a.url,
    contentType: a.contentType
  })),
  embeds: message.embeds.map(e => ({
    url: e.url,
    provider: e.provider?.name,
    image: e.image?.url,
    video: e.video?.url
  }))
});
  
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

  const rules = loadModerationRules();

  // Only moderate servers explicitly approved by the owner.
  const approvedGuilds = rules.enabled_guild_ids || [];

  if (!approvedGuilds.includes(message.guild.id)) return;

  const exemptUsers = rules.exempt_user_ids || [];
  const exemptRoles = rules.exempt_roles || [];
  const exemptChannels = rules.exempt_channels || [];

  if (
  message.member?.permissions.has(PermissionFlagsBits.Administrator) ||
  exemptUsers.includes(message.author.id) ||
  exemptChannels.includes(message.channel.id) ||
  message.member?.roles.cache.some(role => exemptRoles.includes(role.id))
) return;
  
  const text = message.content || '';

  // Link moderation
  const linkPolicy = rules.links || {};

  console.log('[GIF DEBUG]', {
  content: message.content,
  attachments: [...message.attachments.values()].map(a => ({
    name: a.name,
    contentType: a.contentType,
    url: a.url
  })),
  embeds: message.embeds.map(e => ({
    url: e.url,
    provider: e.provider?.name,
    image: e.image?.url,
    video: e.video?.url
  }))
});
  
  if (
    linkPolicy.enabled &&
    hasUrl(text) &&
    !containsOnlyGifLinks(text) &&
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

  // Server advertising moderation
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
    return;
  }

  // Abusive language moderation
  const abusePolicy = rules.abusive_language || {};

  if (
    abusePolicy.enabled &&
    containsBlockedLanguage(text, abusePolicy.blocked_words || [])
  ) {
    await issueAutoWarning(
      message,
      'Using prohibited abusive language.',
      abusePolicy
    );
  }
}

module.exports = { handleMessage };
