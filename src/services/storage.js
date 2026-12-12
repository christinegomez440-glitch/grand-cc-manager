const fs = require('node:fs');
const path = require('node:path');
const { dataDir } = require('../config');

const absoluteDir = path.resolve(dataDir);
fs.mkdirSync(absoluteDir, { recursive: true });

const warningsFile = path.join(absoluteDir, 'warnings.json');

function readWarnings() {
  try {
    return JSON.parse(fs.readFileSync(warningsFile, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

function writeWarnings(data) {
  const tempFile = `${warningsFile}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2));
  fs.renameSync(tempFile, warningsFile);
}

function addWarning(guildId, userId, moderatorId, reason) {
  const all = readWarnings();
  const key = `${guildId}:${userId}`;

  all[key] ||= [];

  all[key].push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    moderatorId,
    reason,
    createdAt: new Date().toISOString()
  });

  writeWarnings(all);
  return all[key];
}

function getWarnings(guildId, userId) {
  const all = readWarnings();
  return all[`${guildId}:${userId}`] || [];
}

function clearWarnings(guildId, userId) {
  const all = readWarnings();
  const key = `${guildId}:${userId}`;

  const previousCount = (all[key] || []).length;

  delete all[key];

  writeWarnings(all);

  return previousCount;
}

module.exports = {
  addWarning,
  getWarnings,
  clearWarnings
};

