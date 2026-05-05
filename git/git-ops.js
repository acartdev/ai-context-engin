const { execFile, spawn } = require('child_process');

function runGit(projectPath, args, opts = {}) {
  return new Promise((resolve) => {
    execFile('git', args, { cwd: projectPath, maxBuffer: 16 * 1024 * 1024, ...opts }, (error, stdout, stderr) => {
      if (error) {
        resolve({ success: false, error: stderr.trim() || error.message, stdout });
        return;
      }

      resolve({ success: true, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

async function getGitLog(projectPath) {
  const result = await runGit(projectPath, [
    'log',
    '--pretty=format:%H%x1f%h%x1f%an%x1f%ar%x1f%s',
    '--max-count=50',
  ]);

  if (!result.success) return result;

  const commits = result.stdout
    ? result.stdout.split('\n').map((line) => {
        const [hash, shortHash, author, relativeDate, subject] = line.split('\x1f');
        return { hash, shortHash, author, relativeDate, subject };
      })
    : [];

  return { success: true, commits };
}

async function getDiff(projectPath, commitHash) {
  const result = await runGit(projectPath, ['show', '--format=medium', '--patch', '--stat', commitHash]);
  if (!result.success) return result;
  return { success: true, diff: result.stdout };
}

function applyDiff(projectPath, diffContent) {
  return new Promise((resolve) => {
    const child = spawn('git', ['apply', '--whitespace=fix', '-'], { cwd: projectPath });
    let stderr = '';
    let stdout = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (error) => {
      resolve({ success: false, error: error.message });
    });

    child.on('close', (code) => {
      if (code !== 0) {
        resolve({ success: false, error: stderr.trim() || `git apply exited ${code}`, stdout });
        return;
      }

      resolve({ success: true, stdout: stdout.trim() });
    });

    child.stdin.write(diffContent);
    child.stdin.end();
  });
}

async function commitChanges(projectPath, message) {
  const status = await runGit(projectPath, ['status', '--porcelain']);
  if (!status.success) return status;
  if (!status.stdout) return { success: false, error: 'No changes to commit' };

  const add = await runGit(projectPath, ['add', '-A']);
  if (!add.success) return add;

  return runGit(projectPath, ['commit', '-m', message || 'AI: update']);
}

async function revertCommit(projectPath, commitHash) {
  return runGit(projectPath, ['revert', '--no-edit', commitHash]);
}

module.exports = { getGitLog, getDiff, applyDiff, commitChanges, revertCommit };
