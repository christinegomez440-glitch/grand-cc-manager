const fs = require('node:fs');
const path = require('node:path');

const rulesPath = path.join(process.cwd(), 'rules', 'moderation.json');

function loadModerationRules() {
  try {
    return JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
  } catch (error) {
    console.error('Could not read rules/moderation.json:', error.message);
    return {};
  }
}

module.exports = { loadModerationRules };
