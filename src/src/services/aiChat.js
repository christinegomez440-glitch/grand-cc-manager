
const { askGemini } = require('./ai');

const conversations = new Map();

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

  const conversationKey = `${message.guild.id}:${message.channel.id}:${message.author.id}`;
  const history = conversations.get(conversationKey) || [];

  const contextualQuestion = [
    ...history,
    `Player: ${question}`,
    'Grand CC Manager:'
  ].join('\n');

  try {
    await message.channel.sendTyping();

    const answer = await askGemini(contextualQuestion);

    const reply = answer.slice(0, 1900);

    await message.reply(reply);

    history.push(`Player: ${question}`, `Grand CC Manager: ${reply}`);

    conversations.set(conversationKey, history.slice(-10));
  } catch (error) {
    console.error('AI chat error:', error);
    await message.reply('Sorry, I am having trouble answering right now. Please try again later.');
  }
}

module.exports = { handleAiMessage };
