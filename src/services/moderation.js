
const { PermissionFlagsBits } = require('discord.js');
const fs = require('fs');
const path = require('path');

const { loadModerationRules } = require('./rules');
const { issueWarning } = require('./warningManager');
const { log } = require('./logging');
const { isModerationActive } = require('./moderationSwitch');

// Load the abusive words dictionary.
const abusiveWordsPath = path.join(
  __dirname,
  '../../knowledge/abusive-words.json'
);

let dictionaryWords = [];

try {
  const fileContent = fs.readFileSync(abusiveWordsPath, 'utf8');
  const parsedWords = JSON.parse(fileContent);

  if (Array.isArray(parsedWords)) {
    dictionaryWords = parsedWords.filter(
      word => typeof word === 'string' && word.trim()
    );
  } else {
    console.error('Abusive words dictionary must be a JSON array.');
  }

  console.log(
    `[MODERATION] Loaded ${dictionaryWords.length} abusive words.`
  );
} catch (error) {
  console.error(
    '[MODERATION] Failed to load abusive-words.json:',
    error.message
  );
}

// Track repeated individual mentions per user.
const mentionTracker = new Map();

function checkMassTagging(message, policy) {
  if (!policy.enabled) return false;

  const now = Date.now();
  const key = `${message.guild.id}:${message.author.id}`;
  const cooldown = (policy.cooldown_seconds || 30) * 1000;

  const mentions = message.mentions.users.size;

  if (mentions === 0) return false;

  if (mentions >= (policy.mentions_per_message || 3)) {
    mentionTracker.delete(key);
    return true;
  }

  const timestamps = (mentionTracker.get(key) || [])
    .filter(time => now - time <= cooldown);

  timestamps.push(now);
  mentionTracker.set(key, timestamps);

  if (timestamps.length >= (policy.repeated_mentions || 3)) {
    mentionTracker.delete(key);
    return true;
  }

  return false;
}

function extractUrls(text) {
  return text.match(
    /(?:https?:\/\/|www\.)[^\s]+|(?<![@\w\.-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?:\/[^\s]*)?/gi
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

        return cleanDomain && (
          hostname === cleanDomain ||
          hostname.endsWith(`.${cleanDomain}`)
        );
      });
    } catch {
      return false;
    }
  });
}

// Normalise text to make simple obfuscation harder to bypass.
function normaliseText(text) {
  return String(text)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/([^\p{L}\p{N])+/gu, ' ')
    .trim();
}

// Build a pattern that recognises words with punctuation inserted
// between their letters, while preserving word boundaries.
function buildBlockedPattern(word) {
  const parts = normaliseText(word).split(/\s+/).filter(Boolean);

  if (!parts.length) return null;

  const escapedParts = parts.map(part =>
    [...part]
      .map(char => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[^\\p{L}\\p{N}]*')
  );

  const pattern = escapedParts.join('[^\\p{L}\\p{N}]+');

  return new RegExp(
    `(^|[^\\p{L}\\p{N}_])${pattern}($|[^\\p{L}\\p{N}_])`,
    'iu'
  );
}

function containsBlockedLanguage(text, blockedWords = []) {
  const allBlockedWords = [
    ...dictionaryWords,
    ...blockedWords
  ];

  const uniqueWords = [
    ...new Set(
      allBlockedWords
        .filter(word => typeof word === 'string' && word.trim())
        .map(word => word.trim())
    )
  ];

  return uniqueWords.some(word => {
    try {
      const pattern = buildBlockedPattern(word);
      return pattern ? pattern.test(text) : false;
    } catch (error) {
      console.error('Invalid abusive word pattern:', word, error);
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
    await issueWarning(
      message.guild,
      message.author,
      'AUTO_MODERATION',
      reason,
      message.client,
      message.channel
    );
  }

  await log(
    message.client,
    `Auto-moderation: ${message.author.tag} (${message.author.id}) in #${message.channel.name}: ${reason}`
  );
}

async function handleMessage(message) {
  // Stop all automatic moderation when the switch is OFF.
  if (!isModerationActive()) return;

  if (!message.guild || message.author.bot) return;

  const rules = loadModerationRules();

  // Only moderate servers explicitly approved by the owner.
  const approvedGuilds = rules.enabled_guild_ids || [];

  if (!approvedGuilds.includes(message.guild.id)) return;

  const exemptUsers = rules.exempt_user_ids || [];
  const exemptRoles = rules.exempt_roles || [];
  const exemptChannels = rules.exempt_channels || [];

  // Exempt administrators, selected users, roles and channels.
  if (
    message.member?.permissions.has(PermissionFlagsBits.Administrator) ||
    exemptUsers.includes(message.author.id) ||
    exemptChannels.includes(message.channel.id) ||
    message.member?.roles.cache.some(role =>
      exemptRoles.includes(role.id)
    )
  ) {
    return;
  }

  const text = message.content || '';

  // Mass tagging moderation.
  const massTagPolicy = rules.mass_tagging || {};

  if (checkMassTagging(message, massTagPolicy)) {
    await issueAutoWarning(
      message,
      'Mass tagging is not allowed. Please avoid repeatedly mentioning members.',
      {
        ...massTagPolicy,
        delete_message: false
      }
    );

    return;
  }

  // Link moderation.
  const linkPolicy = rules.links || {};

  if (
    linkPolicy.enabled &&
    hasUrl(text) &&
    !containsOnlyGifLinks(text) &&
    !(
      linkPolicy.allow_links &&
      hasAllowedDomain(text, linkPolicy.allowed_domains || [])
    )
  ) {
    await issueAutoWarning(
      message,
      'Posting links is not allowed.',
      linkPolicy
    );

    return;
  }

  // Server advertising moderation.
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

  // Multilingual abusive language moderation.
  const abusePolicy = rules.abusive_language || {};

  if (
    abusePolicy.enabled &&
    containsBlockedLanguage(
      text,
      abusePolicy.blocked_words || []
    )
  ) {
    await issueAutoWarning(
      message,
      'Using prohibited abusive language.',
      abusePolicy
    );

    return;
  }
}

module.exports = { handleMessage };


