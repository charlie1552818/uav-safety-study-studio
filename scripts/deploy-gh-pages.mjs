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
  // Ensure remote gh-pages shares main's blob history so encrypted .pdf.enc files are never re-uploaded
  runRoot(['push', '-f', 'origin', 'HEAD:refs/heads/gh-pages']);
  try {
    execFileSync('git', ['branch', '-D', 'gh-pages'], { cwd: rootDir, stdio: 'ignore' });
  } catch {
    // ignore
  }
  runRoot(['worktree', 'add', '-b', 'gh-pages', worktreeDir, 'HEAD']);

  const runWt = (args) =>
    execFileSync('git', args, { cwd: worktreeDir, stdio: 'inherit' });

  // Clear all tracked files from worktree root (except .git)
  for (const entry of fs.readdirSync(worktreeDir)) {
    if (entry === '.git') continue;
    fs.rmSync(path.join(worktreeDir, entry), { recursive: true, force: true });
  }

  // Copy production dist/ into worktree root (docs-enc/*.pdf.enc keep identical blob hashes)
  for (const entry of fs.readdirSync(distDir)) {
    fs.cpSync(path.join(distDir, entry), path.join(worktreeDir, entry), { recursive: true });
  }
  // Ensure GitHub Pages serves files cleanly without Jekyll processing
  fs.writeFileSync(path.join(worktreeDir, '.nojekyll'), '');

  runWt(['add', '-A']);
  runWt(['commit', '-m', `Deploy UAV Safety Study Studio (${new Date().toISOString().slice(0, 10)})`]);
  runWt(['push', '--progress', 'origin', 'gh-pages']);
  console.log('Successfully deployed dist/ to gh-pages reusing shared blobs.');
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
