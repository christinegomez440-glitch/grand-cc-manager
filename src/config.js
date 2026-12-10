require('dotenv').config();

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const ownerIds = (process.env.OWNER_IDS || '')
  .split(',')
  .map(x => x.trim())
  .filter(Boolean);

module.exports = {
  token: required('DISCORD_TOKEN'),
  clientId: required('CLIENT_ID'),
  guildId: required('GUILD_ID'),
  ownerIds,
  logChannelId: process.env.LOG_CHANNEL_ID || '',
  dataDir: process.env.DATA_DIR || 'data'
};
