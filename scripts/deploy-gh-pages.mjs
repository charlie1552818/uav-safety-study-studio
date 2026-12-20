import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');

if (!fs.existsSync(distDir)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

const runRoot = (args) =>
  execFileSync('git', args, { cwd: rootDir, stdio: 'inherit' });

const worktreeDir = path.join(os.tmpdir(), `uav-safety-study-ghpages-${Date.now()}`);

try {
  try {
    execFileSync('git', ['branch', '-D', 'gh-pages'], { cwd: rootDir, stdio: 'ignore' });
  } catch {
    // ignore
  }

  runRoot(['worktree', 'add', '--orphan', '-b', 'gh-pages', worktreeDir]);

  for (const entry of fs.readdirSync(distDir)) {
    fs.cpSync(path.join(distDir, entry), path.join(worktreeDir, entry), { recursive: true });
  }

  const runWt = (args) =>
    execFileSync('git', args, { cwd: worktreeDir, stdio: 'inherit' });

  runWt(['add', '-A']);
  runWt(['commit', '-m', `Deploy UAV Safety Study Studio (${new Date().toISOString().slice(0, 10)})`]);
  runWt(['push', '-f', '--progress', 'origin', 'gh-pages']);
  console.log('Successfully deployed dist/ to gh-pages using shared blob store.');
} finally {
  try {
    execFileSync('git', ['worktree', 'remove', '--force', worktreeDir], {
      cwd: rootDir,
      stdio: 'ignore',
    });
  } catch {
    // ignore
  }
  fs.rmSync(worktreeDir, { recursive: true, force: true });
}
