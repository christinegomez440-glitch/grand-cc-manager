const { logChannelId } = require('../config');

async function log(client, message) {
  if (!logChannelId) return;
  try {
    const channel = await client.channels.fetch(logChannelId);
    if (channel && channel.isTextBased()) await channel.send({ content: message });
  } catch (error) {
    console.error('Log delivery failed:', error.message);
  }
}

module.exports = { log };
