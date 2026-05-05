const fs = require('fs/promises');
const path = require('path');

async function loadMemory(projectPath) {
  const memoryPath = path.join(projectPath, '.claude', 'config.md');

  try {
    return await fs.readFile(memoryPath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return '';
    throw err;
  }
}

module.exports = { loadMemory };
