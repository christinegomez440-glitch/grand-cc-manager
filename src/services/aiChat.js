const { askGemini } = require('./ai');

const conversations = new Map();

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

async function handleAiMessage(message) {
  if (!message.guild || message.author.bot) return;

  const botId = message.client.user.id;
  const mentioned = message.mentions.has(message.client.user);

  let isFollowUp = false;

  if (message.reference?.messageId) {
    try {
      const repliedMessage = await message.channel.messages.fetch(
        message.reference.messageId
      );

      isFollowUp = repliedMessage.author.id === botId;
    } catch {
      isFollowUp = false;
    }
  }

  if (!mentioned && !isFollowUp) return;

  const question = message.content
    .replace(new RegExp(`<@!?${botId}>`, 'g'), '')
    .trim();

  if (!question) {
    return message.reply('Hello! 💜 What would you like to know?');
  }

  const conversationKey =
    `${message.guild.id}:${message.channel.id}:${message.author.id}`;

  const history = conversations.get(conversationKey) || [];

  const contextualQuestion = [
    ...history,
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
      `Player: ${question}`,
      `Grand CC Manager: ${answer.slice(0, 1800)}`
    );

    conversations.set(conversationKey, history.slice(-10));

  } catch (error) {
    console.error('AI chat error:', error);

    await message.reply(
      'Sorry, I am having trouble answering right now. Please try again later.'
    );
  }
}

module.exports = { handleAiMessage };
