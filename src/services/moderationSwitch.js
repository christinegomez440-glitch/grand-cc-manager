const fs = require('node:fs');
const path = require('node:path');

const dataDirectory = path.join(process.cwd(), 'data');
const statePath = path.join(dataDirectory, 'moderation-state.json');

function readState() {
  try {
    const data = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    return data.active === true;
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('[MODERATION SWITCH] Could not read state:', error.message);
    }

    // Automatic moderation is OFF by default.
    return false;
  }
}

function isModerationActive() {
  return readState();
}

function setModerationActive(active) {
  if (typeof active !== 'boolean') {
    throw new TypeError('Moderation state must be true or false.');
  }

  fs.mkdirSync(dataDirectory, { recursive: true });

  fs.writeFileSync(
    statePath,
    JSON.stringify({ active }, null, 2),
    'utf8'
  );

  console.log(
    `[MODERATION SWITCH] Automatic moderation ${active ? 'ACTIVATED' : 'DEACTIVATED'}.`
  );

  return active;
}

module.exports = {
  isModerationActive,
  setModerationActive
};
