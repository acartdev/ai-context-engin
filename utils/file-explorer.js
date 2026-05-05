const fs = require('fs');
const path = require('path');

const DEFAULT_FILE_EXCLUDE = {
  '**/.git': true,
  '**/.svn': true,
  '**/.hg': true,
  '**/CVS': true,
  '**/.DS_Store': true,
  '**/Thumbs.db': true,
  '**/node_modules': true,
  '**/dist': true,
  '**/build': true,
  '**/.next': true,
  '**/.turbo': true,
  '**/coverage': true,
};

const DEFAULT_SEARCH_EXCLUDE = {
  '**/node_modules': true,
  '**/dist': true,
  '**/build': true,
  '**/.next': true,
  '**/.turbo': true,
  '**/coverage': true,
};

function stripJsonComments(source) {
  let output = '';
  let inString = false;
  let quote = '';
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inString) {
      output += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = '';
      }
      continue;
    }

    if (char === '"' || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') index += 1;
      output += '\n';
      continue;
    }

    if (char === '/' && next === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
        if (source[index] === '\n') output += '\n';
        index += 1;
      }
      index += 1;
      continue;
    }

    output += char;
  }

  return output.replace(/,\s*([}\]])/g, '$1');
}

function readVscodeSettings(projectPath) {
  const settingsPath = path.join(projectPath, '.vscode', 'settings.json');
  try {
    const raw = fs.readFileSync(settingsPath, 'utf8');
    return {
      settings: JSON.parse(stripJsonComments(raw)),
      settingsPath,
    };
  } catch (_) {
    return { settings: {}, settingsPath: null };
  }
}

function normalizeRelative(relativePath) {
  return relativePath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/g, '');
}

function resolveInsideProject(projectPath, relativePath = '') {
  const root = path.resolve(projectPath);
  const target = path.resolve(root, normalizeRelative(relativePath));
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new Error('Path is outside the selected project.');
  }
  return { root, target };
}

function mergeExcludeSettings(defaults, userSettings) {
  const merged = { ...defaults };
  const entries = userSettings && typeof userSettings === 'object' ? Object.entries(userSettings) : [];

  for (const [pattern, enabled] of entries) {
    if (enabled === false) {
      delete merged[pattern];
    } else if (enabled) {
      merged[pattern] = enabled;
    }
  }

  return merged;
}

function escapeRegex(value) {
  return value.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
}

function globToRegex(pattern) {
  let normalized = normalizeRelative(pattern);
  if (!normalized) return /^$/;

  if (!normalized.includes('/')) normalized = `**/${normalized}`;

  let regex = '^';
  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];
    const next = normalized[index + 1];
    const nextNext = normalized[index + 2];

    if (char === '*' && next === '*' && nextNext === '/') {
      regex += '(?:.*/)?';
      index += 2;
    } else if (char === '*' && next === '*') {
      regex += '.*';
      index += 1;
    } else if (char === '*') {
      regex += '[^/]*';
    } else if (char === '?') {
      regex += '[^/]';
    } else {
      regex += escapeRegex(char);
    }
  }

  regex += '$';
  return new RegExp(regex);
}

function compileExcludes(excludeMap) {
  return Object.keys(excludeMap)
    .filter((pattern) => excludeMap[pattern])
    .map((pattern) => globToRegex(pattern));
}

function isExcluded(relativePath, excludeRegexes) {
  const normalized = normalizeRelative(relativePath);
  return excludeRegexes.some((regex) => regex.test(normalized));
}

function loadExplorerConfig(projectPath) {
  const { settings, settingsPath } = readVscodeSettings(projectPath);
  const fileExclude = mergeExcludeSettings(DEFAULT_FILE_EXCLUDE, settings['files.exclude']);
  const searchExclude = mergeExcludeSettings(
    { ...fileExclude, ...DEFAULT_SEARCH_EXCLUDE },
    settings['search.exclude']
  );

  return {
    fileExclude: compileExcludes(fileExclude),
    searchExclude: compileExcludes(searchExclude),
    settingsPath,
  };
}

async function hasVisibleChildren(absPath, relativePath, excludeRegexes) {
  try {
    const children = await fs.promises.readdir(absPath, { withFileTypes: true });
    for (const child of children) {
      const childRelativePath = normalizeRelative(path.posix.join(relativePath, child.name));
      if (!isExcluded(childRelativePath, excludeRegexes)) return true;
    }
  } catch (_) {
    return false;
  }

  return false;
}

async function createEntry(projectRoot, absPath, relativePath, dirent, excludeRegexes) {
  const isDirectory = dirent.isDirectory() && !dirent.isSymbolicLink();
  return {
    name: dirent.name,
    type: isDirectory ? 'folder' : 'file',
    path: absPath,
    relativePath,
    hasChildren: isDirectory ? await hasVisibleChildren(absPath, relativePath, excludeRegexes) : false,
    projectRoot,
  };
}

async function listProjectDirectory(projectPath, relativePath = '') {
  const { root, target } = resolveInsideProject(projectPath, relativePath);
  const normalizedRelativePath = normalizeRelative(relativePath);
  const { fileExclude, settingsPath } = loadExplorerConfig(root);
  const dirents = await fs.promises.readdir(target, { withFileTypes: true });
  const entries = [];
  let hiddenCount = 0;

  for (const dirent of dirents) {
    const childRelativePath = normalizeRelative(path.posix.join(normalizedRelativePath, dirent.name));
    if (isExcluded(childRelativePath, fileExclude)) {
      hiddenCount += 1;
      continue;
    }

    const absPath = path.join(root, childRelativePath);
    entries.push(await createEntry(root, absPath, childRelativePath, dirent, fileExclude));
  }

  entries.sort((first, second) => {
    if (first.type !== second.type) return first.type === 'folder' ? -1 : 1;
    return first.name.localeCompare(second.name, undefined, { sensitivity: 'base' });
  });

  return {
    success: true,
    entries,
    relativePath: normalizedRelativePath,
    hiddenCount,
    configSource: settingsPath ? '.vscode/settings.json' : 'default',
  };
}

async function searchProjectFiles(projectPath, query, limit = 120) {
  const { root } = resolveInsideProject(projectPath, '');
  const normalizedQuery = String(query || '').trim().toLowerCase();
  const numericLimit = Math.max(1, Math.min(Number(limit) || 120, 300));
  const { searchExclude, settingsPath } = loadExplorerConfig(root);

  if (!normalizedQuery) {
    return {
      success: true,
      matches: [],
      scanned: 0,
      truncated: false,
      configSource: settingsPath ? '.vscode/settings.json' : 'default',
    };
  }

  const matches = [];
  const queue = [''];
  let scanned = 0;
  let truncated = false;
  const maxScanned = 10000;

  while (queue.length > 0 && scanned < maxScanned && matches.length < numericLimit) {
    const currentRelativePath = queue.shift();
    const currentAbsPath = path.join(root, currentRelativePath);
    let dirents = [];

    try {
      dirents = await fs.promises.readdir(currentAbsPath, { withFileTypes: true });
    } catch (_) {
      continue;
    }

    for (const dirent of dirents) {
      const childRelativePath = normalizeRelative(path.posix.join(currentRelativePath, dirent.name));
      if (isExcluded(childRelativePath, searchExclude)) continue;

      scanned += 1;
      const isDirectory = dirent.isDirectory() && !dirent.isSymbolicLink();
      const haystack = `${dirent.name}\n${childRelativePath}`.toLowerCase();

      if (haystack.includes(normalizedQuery)) {
        matches.push({
          name: dirent.name,
          type: isDirectory ? 'folder' : 'file',
          path: path.join(root, childRelativePath),
          relativePath: childRelativePath,
          hasChildren: false,
          projectRoot: root,
        });
        if (matches.length >= numericLimit) break;
      }

      if (isDirectory) queue.push(childRelativePath);
      if (scanned >= maxScanned) break;
    }
  }

  truncated = queue.length > 0 || scanned >= maxScanned || matches.length >= numericLimit;

  return {
    success: true,
    matches,
    scanned,
    truncated,
    configSource: settingsPath ? '.vscode/settings.json' : 'default',
  };
}

module.exports = {
  listProjectDirectory,
  searchProjectFiles,
};
