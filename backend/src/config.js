const fs = require('fs');
const path = require('path');

let cached = null;

function loadConfig() {
  if (cached) return cached;
  const raw = fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8');
  cached = JSON.parse(raw);
  return cached;
}

module.exports = { loadConfig };
