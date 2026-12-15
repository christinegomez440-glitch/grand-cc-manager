
const fs = require('node:fs');
const path = require('node:path');

const dataDirectory = path.join(process.cwd(), 'data');
const statePath = path.join(dataDirectory, 'moderation-state.json');

const DEFAULT_STATE = {
  guilds: {}
};

function readState() {
  try {
    const data = JSON.parse(fs.readFileSync(statePath, 'utf8'));

    // Support migration from the previous global state format.
    if (typeof data.active === 'boolean' && !data.guilds) {
      return {
        guilds: {}
      };
    }

    return {
      guilds:
        data.guilds && typeof data.guilds === 'object'
          ? data.guilds
          : {}
    };
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error(
        '[MODERATION SWITCH] Could not read state:',
        error.message
      );
    }

    return { ...DEFAULT_STATE };
  }
}

function writeState(state) {
  fs.mkdirSync(dataDirectory, { recursive: true });

  fs.writeFileSync(
    statePath,
    JSON.stringify(state, null, 2),
    'utf8'
  );
}

function isModerationActive(guildId) {
  if (!guildId) return false;

  const state = readState();

  return state.guilds[guildId]?.active === true;
}

function setModerationActive(guildId, active) {
  if (!guildId || typeof guildId !== 'string') {
    throw new TypeError('A valid server ID is required.');
  }

  if (typeof active !== 'boolean') {
    throw new TypeError('Moderation state must be true or false.');
  }

  const state = readState();

  state.guilds[guildId] = {
    ...(state.guilds[guildId] || {}),
    active
  };

  writeState(state);

  console.log(
    `[MODERATION SWITCH] Server ${guildId}: automatic moderation ${active ? 'ACTIVATED' : 'DEACTIVATED'}.`
  );

  return active;
}

module.exports = {
  isModerationActive,
  setModerationActive
};
