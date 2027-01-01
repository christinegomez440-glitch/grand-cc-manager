
const { PermissionFlagsBits } = require('discord.js');
const fs = require('node:fs');
const path = require('node:path');

const { logEvidence } = require('./evidenceLogger');
const { loadModerationRules } = require('./rules');
const { issueWarning } = require('./warningManager');
const { log } = require('./logging');
const { getModerationSettings } = require('./moderationSwitch');

// Load the original abusive words dictionary.
// Do not modify knowledge/abusive-words.json.
const abusiveWordsPath = path.join(
  __dirname,
  '../../knowledge/abusive-words.json'
);

let dictionaryWords = [];

try {
  const parsedWords = JSON.parse(
    fs.readFileSync(abusiveWordsPath, 'utf8')
  );

  if (Array.isArray(parsedWords)) {
    dictionaryWords = parsedWords.filter(
      word => typeof word === 'string' && word.trim()
    );
  } else {
    console.error(
      '[MODERATION] Abusive words dictionary must be a JSON array.'
    );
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

// Load severity configuration.
const severityPath = path.join(
  __dirname,
  '../../knowledge/abuse-severity.json'
);

let severityConfig = {
  default: 'moderate',
  durations_ms: {
    low: 20 * 60 * 1000,
    moderate: 30 * 60 * 1000,
    high: 2 * 60 * 60 * 1000,
    extreme: 24 * 60 * 60 * 1000
  },
  words: {},
  low: [],
  moderate: [],
  high: [],
  extreme: []
};

try {
  if (fs.existsSync(severityPath)) {
    const parsed = JSON.parse(
      fs.readFileSync(severityPath, 'utf8')
    );

    severityConfig = {
      ...severityConfig,
      ...parsed,
      durations_ms: {
        ...severityConfig.durations_ms,
        ...(parsed.durations_ms || {})
      },
      words: {
        ...(parsed.words || {})
      }
    };

    console.log('[MODERATION] Abuse severity settings loaded.');
  } else {
    console.error(
      '[MODERATION] abuse-severity.json is missing. Moderate severity will be used.'
    );
  }
} catch (error) {
  console.error(
    '[MODERATION] Failed to load abuse-severity.json:',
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

// Normalise text and separate words.
function normaliseText(text) {
  return String(text)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

// Strict exact-word matching only.
function containsBlockedLanguage(text, blockedWords = []) {
  const normalisedMessage = normaliseText(text);

  if (!normalisedMessage) return false;

  const messageWords = new Set(
    normalisedMessage.split(/\s+/)
  );

  const allBlockedWords = [
    ...dictionaryWords,
    ...blockedWords
  ];

  const uniqueWords = [
    ...new Set(
      allBlockedWords
        .filter(word => typeof word === 'string' && word.trim())
        .map(word => normaliseText(word))
        .filter(Boolean)
    )
  ];

  return uniqueWords.some(word => {
    if (word.includes(' ')) return false;
    return messageWords.has(word);
  });
}

// Find severity of the exact matched word.
// Unlisted words use Moderate severity.
function getAbuseSeverity(text, blockedWords = []) {
  const messageWords = new Set(
    normaliseText(text).split(/\s+/)
  );

  const allBlockedWords = [
    ...dictionaryWords,
    ...blockedWords
  ];

  const matchedWords = [
    ...new Set(
      allBlockedWords
        .filter(word => typeof word === 'string' && word.trim())
        .map(word => normaliseText(word))
        .filter(word =>
          word &&
          !word.includes(' ') &&
          messageWords.has(word)
        )
    )
  ];

  const levels = ['extreme', 'high', 'moderate', 'low'];

  for (const matchedWord of matchedWords) {
    // Supports the words object in abuse-severity.json.
    const configuredLevel = severityConfig.words?.[matchedWord];

    if (levels.includes(configuredLevel)) {
      return {
        level: configuredLevel,
        word: matchedWord,
        duration: Number(
          severityConfig.durations_ms[configuredLevel]
        )
      };
    }
  }

  // Also supports severity arrays if you use them.
  for (const level of levels) {
    const severityWords = Array.isArray(severityConfig[level])
      ? severityConfig[level].map(normaliseText)
      : [];

    const matched = matchedWords.find(word =>
      severityWords.includes(word)
    );

    if (matched) {
      return {
        level,
        word: matched,
        duration: Number(severityConfig.durations_ms[level])
      };
    }
  }

  const fallback = severityConfig.default || 'moderate';

  const safeLevel = levels.includes(fallback)
    ? fallback
    : 'moderate';

  return {
    level: safeLevel,
    word: matchedWords[0] || 'unlisted word',
    duration: Number(severityConfig.durations_ms[safeLevel])
  };
}

// Handle a detected violation.
async function issueAutoWarning(message, reason, policy, settings) {
  // Save evidence before deleting the original message.
  await logEvidence(message, reason);

  if (policy.delete_message) {
    try {
      await message.delete();
    } catch (error) {
      console.error(
        '[MODERATION] Message deletion failed:',
        error.message
      );
    }
  }

  // Automatic warnings have their own independent switch.
  if (policy.warn && settings.features.autoWarnings) {
    try {
      await issueWarning(
        message.guild,
        message.author,
        'AUTO_MODERATION',
        reason,
        message.client,
        message.channel,
        {
          // Auto-Ban has its own independent switch.
          autoBan: settings.features.autoBan === true,
          warningLimit: 3
          publicReason: reason.startsWith(
    'Using prohibited abusive language.'
  )
    ? 'Using prohibited abusive language.'
    : reason
}
      );
    } catch (error) {
      console.error(
        '[MODERATION] Warning processing failed:',
        error
      );
    }
  }

  await log(
    message.client,
    `Auto-moderation: ${message.author.tag} (${message.author.id}) in #${message.channel.name}: ${reason}`
  );
}

// Automatic mute applies only to abusive-language violations.
async function applyAbuseMute(message, severity) {
  const duration = Number(severity.duration);

  if (!Number.isFinite(duration) || duration <= 0) {
    console.error('[MODERATION] Invalid mute duration.');
    return;
  }

  try {
    let member = message.member;

    if (!member) {
      member = await message.guild.members.fetch(message.author.id);
    }

    if (!member.moderatable) {
      console.error(
        `[MODERATION] Cannot mute ${message.author.tag}. Check bot permissions and role hierarchy.`
      );
      return;
    }

    const durationMinutes = Math.round(duration / 60000);

    await member.timeout(
      duration,
      `Automatic abusive-language moderation: ${severity.level} severity`
    );

    const muteReason =
      `Automatic mute applied to ${message.author.tag} (${message.author.id}). ` +
      `Severity: ${severity.level.toUpperCase()}. ` +
      `Duration: ${durationMinutes} minutes. ` +
      `Matched word: ${severity.word}.`;

    // Record the automatic mute in the evidence channel.
    await logEvidence(message, muteReason);

    await log(message.client, muteReason);

    console.log(`[MODERATION] ${muteReason}`);
  } catch (error) {
    console.error(
      '[MODERATION] Automatic mute failed:',
      error
    );
  }
}

async function handleMessage(message) {
  if (!message.guild || message.author.bot) return;

  const rules = loadModerationRules();

  // Only moderate approved servers.
  const approvedGuilds = rules.enabled_guild_ids || [];

  if (!approvedGuilds.includes(message.guild.id)) return;

  // Load settings for this individual server.
  const settings = getModerationSettings(message.guild.id);

  // Master moderation switch.
  if (!settings.active) return;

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

  if (
    settings.features.massTagging &&
    checkMassTagging(message, massTagPolicy)
  ) {
    await issueAutoWarning(
      message,
      'Mass tagging is not allowed. Please avoid repeatedly mentioning members.',
      {
        ...massTagPolicy,
        delete_message: false
      },
      settings
    );

    return;
  }

  // Link moderation.
  const linkPolicy = rules.links || {};

  if (
    settings.features.linkFiltering &&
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
      linkPolicy,
      settings
    );

    return;
  }

  // Server advertising moderation.
  const adPolicy = rules.server_advertising || {};

  const phrases = (adPolicy.detect_phrases || [])
    .map(x => x.toLowerCase());

  const advertising =
    settings.features.serverAdvertising &&
    adPolicy.enabled &&
    (
      (adPolicy.detect_invites && hasInvite(text)) ||
      phrases.some(phrase => text.toLowerCase().includes(phrase))
    );

  if (advertising) {
    await issueAutoWarning(
      message,
      'Server advertising is not allowed.',
      adPolicy,
      settings
    );

    return;
  }

  // Exact-word abusive language moderation.
  const abusePolicy = rules.abusive_language || {};

  if (
    settings.features.abusiveLanguage &&
    abusePolicy.enabled &&
    containsBlockedLanguage(
      text,
      abusePolicy.blocked_words || []
    )
  ) {
    const severity = getAbuseSeverity(
      text,
      abusePolicy.blocked_words || []
    );

    const reason =
      `Using prohibited abusive language. ` +
      `Severity: ${severity.level.toUpperCase()}. ` +
      `Matched word: ${severity.word}.`;

    // Keep the existing evidence, deletion and warning system.
    await issueAutoWarning(
      message,
      reason,
      abusePolicy,
      settings
    );

    // Automatic mute has its own independent toggle.
    if (settings.features.autoMute) {
      await applyAbuseMute(message, severity);
    }

    return;
  }
}

module.exports = { handleMessage };
