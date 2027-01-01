
const fs = require('node:fs');
const path = require('node:path');
const { dataDir } = require('../config');

const absoluteDir = path.resolve(dataDir);
const statePath = path.join(absoluteDir, 'moderation-state.json');

const DEFAULT_SETTINGS = {
  active: false,
  features: {
    massTagging: true,
    linkFiltering: true,
    serverAdvertising: true,
    abusiveLanguage: true,
    autoWarnings: true,
    autoBan: false,
    autoMute: false
  }
};

function readState() {
  try {
    const data = JSON.parse(fs.readFileSync(statePath, 'utf8'));

    return {
      guilds:
        data.guilds && typeof data.guilds === 'object'
          ? data.guilds
          : {}
    };
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('[MODERATION SETTINGS] Read error:', error.message);
    }

    return { guilds: {} };
  }
}

function writeState(state) {
  fs.mkdirSync(absoluteDir, { recursive: true });

  const tempPath = `${statePath}.tmp`;

  fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tempPath, statePath);
}

function getModerationSettings(guildId) {
  if (!guildId) {
    throw new TypeError('A server ID is required.');
  }

  const state = readState();
  const saved = state.guilds[guildId] || {};

  return {
    active: saved.active === true,
    features: {
      ...DEFAULT_SETTINGS.features,
      ...(saved.features || {})
    }
  };
}

function isModerationActive(guildId) {
  return getModerationSettings(guildId).active;
}

function setModerationActive(guildId, active) {
  if (!guildId || typeof active !== 'boolean') {
    throw new TypeError('A valid server ID and boolean state are required.');
  }

  const state = readState();

  state.guilds[guildId] ||= {};
  state.guilds[guildId].active = active;

  writeState(state);
  return active;
}

function setFeatureEnabled(guildId, feature, enabled) {
  if (!guildId || typeof guildId !== 'string') {
    throw new TypeError('A valid server ID is required.');
  }

  if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS.features, feature)) {
    throw new Error(`Unknown moderation feature: ${feature}`);
  }

  if (typeof enabled !== 'boolean') {
    throw new TypeError('Feature state must be true or false.');
  }

  const state = readState();

  state.guilds[guildId] ||= {};
  state.guilds[guildId].features ||= {};
  state.guilds[guildId].features[feature] = enabled;

  writeState(state);

  console.log(
    `[MODERATION SETTINGS] ${guildId}: ${feature} ${enabled ? 'ON' : 'OFF'}`
  );

  return enabled;
}

module.exports = {
  getModerationSettings,
  isModerationActive,
  setModerationActive,
  setFeatureEnabled,
  DEFAULT_SETTINGS
};
