
const fs = require('node:fs');
const path = require('node:path');
const { dataDir } = require('../config');

const absoluteDir = path.resolve(dataDir);
const statePath = path.join(absoluteDir, 'moderation-state.json');

// Default feature settings when moderation is activated.
const DEFAULT_SETTINGS = {
  active: false,
  features: {
    massTagging: true,
    linkFiltering: true,
    serverAdvertising: true,
    abusiveLanguage: true,
    autoWarnings: true,
    autoMute: true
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
      console.error(
        '[MODERATION SETTINGS] Could not read settings:',
        error.message
      );
    }

    return { guilds: {} };
  }
}

function writeState(state) {
  fs.mkdirSync(absoluteDir, { recursive: true });

  const tempPath = `${statePath}.tmp`;

  fs.writeFileSync(
    tempPath,
    JSON.stringify(state, null, 2),
    'utf8'
  );

  fs.renameSync(tempPath, statePath);
}

function getModerationSettings(guildId) {
  if (!guildId) {
    throw new TypeError('A server ID is required.');
  }

  const state = readState();
  const saved = state.guilds[guildId] || {};
  const savedFeatures = saved.features || {};

  // Migrate the old autoBan setting to autoMute.
  // An existing autoMute setting always takes priority.
  const autoMute =
    typeof savedFeatures.autoMute === 'boolean'
      ? savedFeatures.autoMute
      : typeof savedFeatures.autoBan === 'boolean'
        ? savedFeatures.autoBan
        : DEFAULT_SETTINGS.features.autoMute;

  const features = {
    ...DEFAULT_SETTINGS.features,
    ...savedFeatures,
    autoMute
  };

  // Remove the old setting from the returned configuration.
  delete features.autoBan;

  return {
    active: saved.active === true,
    features
  };
}

function isModerationActive(guildId) {
  return getModerationSettings(guildId).active;
}

function setModerationActive(guildId, active) {
  if (!guildId || typeof guildId !== 'string') {
    throw new TypeError('A valid server ID is required.');
  }

  if (typeof active !== 'boolean') {
    throw new TypeError('Moderation state must be true or false.');
  }

  const state = readState();

  state.guilds[guildId] ||= {};
  state.guilds[guildId].active = active;

  writeState(state);

  console.log(
    `[MODERATION SETTINGS] Server ${guildId}: ${active ? 'ACTIVATED' : 'DEACTIVATED'}`
  );

  return active;
}

function setFeatureEnabled(guildId, feature, enabled) {
  if (!guildId || typeof guildId !== 'string') {
    throw new TypeError('A valid server ID is required.');
  }

  if (!Object.prototype.hasOwnProperty.call(
    DEFAULT_SETTINGS.features,
    feature
  )) {
    throw new Error(`Unknown moderation feature: ${feature}`);
  }

  if (typeof enabled !== 'boolean') {
    throw new TypeError('Feature state must be true or false.');
  }

  const state = readState();

  state.guilds[guildId] ||= {};
  state.guilds[guildId].features ||= {};

  // Remove the obsolete autoBan setting.
  delete state.guilds[guildId].features.autoBan;

  state.guilds[guildId].features[feature] = enabled;

  writeState(state);

  console.log(
    `[MODERATION SETTINGS] Server ${guildId}: ${feature} ${enabled ? 'ON' : 'OFF'}`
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
