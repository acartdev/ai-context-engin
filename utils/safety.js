const BLOCKED_COMMANDS = [
  /rm\s+-rf/,
  /\bsudo\b/,
  /git\s+push\s+--force/,
  /curl\b[\s\S]*\|\s*sh\b/,
  /wget\b[\s\S]*\|\s*sh\b/,
];

function guardCommand(command) {
  const blocked = BLOCKED_COMMANDS.find((pattern) => pattern.test(command));
  if (blocked) return { valid: false, reason: `Blocked command pattern: ${blocked}` };
  return { valid: true };
}

function validateDiff(diffContent) {
  if (!diffContent || typeof diffContent !== 'string') {
    return { valid: false, reason: 'Empty diff' };
  }

  if (!/(^diff --git|^---\s|^\+\+\+\s)/m.test(diffContent)) {
    return { valid: false, reason: 'Expected a unified diff' };
  }

  const files = new Set();
  let changedLines = 0;

  for (const line of diffContent.split('\n')) {
    const fileMatch = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (fileMatch) files.add(fileMatch[2]);

    const plusMinusFile = line.match(/^(?:---|\+\+\+)\s+(?:a\/|b\/)?(.+)$/);
    if (plusMinusFile && plusMinusFile[1] !== '/dev/null') files.add(plusMinusFile[1]);

    if (/^[+-]/.test(line) && !/^(---|\+\+\+)/.test(line)) changedLines += 1;
  }

  if (files.size > 5) return { valid: false, reason: 'Diff touches more than 5 files' };
  if (changedLines > 200) return { valid: false, reason: 'Diff changes more than 200 lines' };

  for (const file of files) {
    if (/(^|\/)\.env($|\.|\/)|secret|private[-_]?key/i.test(file)) {
      return { valid: false, reason: `Protected file path: ${file}` };
    }
  }

  return { valid: true, files: [...files], changedLines };
}

module.exports = { validateDiff, guardCommand };
