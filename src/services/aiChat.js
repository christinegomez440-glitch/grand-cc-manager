
const fs = require('node:fs');
const path = require('node:path');
const { askGemini } = require('./ai');

const conversations = new Map();
const playerCooldowns = new Map();

const PLAYER_COOLDOWN_MS = 5000;

const dataDirectory = path.join(process.cwd(), 'data');
const channelsPath = path.join(dataDirectory, 'ai-channels.json');

function readAiChannels() {
  try {
    const data = JSON.parse(fs.readFileSync(channelsPath, 'utf8'));

    return data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : {};
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('[AI CHAT] Could not read AI channel settings:', error.message);
    }

    return {};
  }
}

function setAiChannels(guildId, channelIds) {
  if (!guildId || typeof guildId !== 'string') {
    throw new TypeError('A valid server ID is required.');
  }

  if (!Array.isArray(channelIds)) {
    throw new TypeError('Channel IDs must be an array.');
  }

  const cleanIds = [
    ...new Set(
      channelIds.filter(
        id => typeof id === 'string' && id.trim()
      )
    )
  ];

  const data = readAiChannels();

  data[guildId] = cleanIds;

  fs.mkdirSync(dataDirectory, { recursive: true });

  fs.writeFileSync(
    channelsPath,
    JSON.stringify(data, null, 2),
    'utf8'
  );

  console.log(
    `[AI CHAT] Updated allowed channels for server ${guildId}: ${cleanIds.length} channel(s).`
  );

  return cleanIds;
}

function getAiChannels(guildId) {
  if (!guildId) return [];

  const data = readAiChannels();

  return Array.isArray(data[guildId]) ? data[guildId] : [];
}

function isAiChannelAllowed(guildId, channelId) {
  return getAiChannels(guildId).includes(channelId);
}

function splitMessage(text, maxLength = 1900) {
  const chunks = [];

  while (text.length > maxLength) {
    let splitAt = text.lastIndexOf('\n', maxLength);

    if (splitAt < maxLength / 2) {
      splitAt = text.lastIndexOf(' ', maxLength);
    }

    if (splitAt <= 0) splitAt = maxLength;

    chunks.push(text.slice(0, splitAt));
    text = text.slice(splitAt).trimStart();
  }

  if (text) chunks.push(text);

  return chunks;
}

function getPlayerQuestion(content, botId) {
  const cleanedContent = content
    .replace(new RegExp(`<@!?${botId}>`, 'g'), '')
    .trim();

  const match = cleanedContent.match(
    /^\s*Nick_Name\s*:\s*([^\r\n]+)\s*[\r\n]+\s*Question\s*:\s*([\s\S]*?)\s*$/i
  );

  if (!match) return null;

  const nickname = match[1].trim();
  const question = match[2].trim();

  if (!nickname || nickname.length > 50 || !question) {
    return null;
  }

  return { nickname, question };
}

async function handleAiMessage(message) {
  if (!message.guild || message.author.bot) return;

  // AI is disabled unless this channel has been selected.
  if (!isAiChannelAllowed(message.guild.id, message.channel.id)) {
    return;
  }

  const botId = message.client.user.id;

  // The player must tag Grand CC Manager.
  if (!message.mentions.has(message.client.user)) {
    return;
  }

  const parsed = getPlayerQuestion(message.content, botId);

  if (!parsed) {
    return message.reply(
      '⚠️ **Incorrect question format!**\n\n' +
      'Please use this format:\n\n' +
      '```text\n' +
      'Nick_Name: Your_InGame_Name\n\n' +
      'Question: Write your question here.\n' +
      '```\n\n' +
      'Remember to tag Grand CC Manager.'
    );
  }

  const { nickname, question } = parsed;

  const conversationKey =
    `${message.guild.id}:${message.channel.id}:${message.author.id}`;

  // Prevent repeated requests from the same player.
  const now = Date.now();
  const lastRequest = playerCooldowns.get(conversationKey) || 0;

  if (now - lastRequest < PLAYER_COOLDOWN_MS) {
    const remaining = Math.ceil(
      (PLAYER_COOLDOWN_MS - (now - lastRequest)) / 1000
    );

    return message.reply(
      `⏳ Please wait ${remaining} second(s) before asking another question.`
    );
  }

  playerCooldowns.set(conversationKey, now);

  const history = conversations.get(conversationKey) || [];

  const contextualQuestion = [
    ...history,
    `Player nickname: ${nickname}`,
    `Player: ${question}`,
    'Grand CC Manager:'
  ].join('\n');

  try {
    await message.channel.sendTyping();

    const answer = await askGemini(contextualQuestion);
    const chunks = splitMessage(answer);

    if (!chunks.length) {
      return message.reply('Sorry, I could not generate an answer.');
    }

    await message.reply(chunks[0]);

    for (const chunk of chunks.slice(1)) {
      await message.channel.send(chunk);
    }

    history.push(
      `Player (${nickname}): ${question}`,
      `Grand CC Manager: ${answer.slice(0, 1800)}`
    );

    conversations.set(conversationKey, history.slice(-10));

  } catch (error) {
    console.error('[AI CHAT] Error:', error);

    // Do not penalise a player when the queue is full.
    if (error.code === 'QUEUE_FULL') {
      playerCooldowns.delete(conversationKey);

      return message.reply(
        '⏳ Our AI assistant is currently handling many questions. Please try again in a little while.'
      );
    }

    await message.reply(
      '⚠️ Grand CC Manager is temporarily unable to answer. Please try again shortly.'
    );
  }
}

module.exports = {
  handleAiMessage,
  setAiChannels,
  getAiChannels,
  isAiChannelAllowed
};
