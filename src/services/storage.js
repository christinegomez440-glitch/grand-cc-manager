const fs = require('node:fs');
const path = require('node:path');
const { dataDir } = require('../config');

const absoluteDir = path.resolve(dataDir);
fs.mkdirSync(absoluteDir, { recursive: true });
const warningsFile = path.join(absoluteDir, 'warnings.json');

function readWarnings() {
  try { return JSON.parse(fs.readFileSync(warningsFile, 'utf8')); }
  catch { return {}; }
}

function writeWarnings(data) {
  fs.writeFileSync(warningsFile, JSON.stringify(data, null, 2));
}

function addWarning(guildId, userId, moderatorId, reason) {
  const all = readWarnings();
  const key = `${guildId}:${userId}`;
  all[key] ||= [];
  const entry = {
    id: `${Date.now()}`,
    moderatorId,
    reason,
    createdAt: new Date().toISOString()
  };
  all[key].push(entry);
  writeWarnings(all);
  return all[key];
}

function getWarnings(guildId, userId) {
  const all = readWarnings();
  return all[`${guildId}:${userId}`] || [];
}

module.exports = { addWarning, getWarnings };
