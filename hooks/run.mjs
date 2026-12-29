#!/usr/bin/env node
// Cross-platform zero-dependency launcher for docthin Python hooks (fail-open if Python is unavailable).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const script = process.argv[2];
if (!script) process.exit(0);

let stdin = '';
try {
  stdin = readFileSync(0, 'utf8');
} catch {
  stdin = '';
}

const candidates =
  process.platform === 'win32'
    ? [
        ['python', ['-S', script]],
        ['py', ['-3', '-S', script]],
        ['python3', ['-S', script]],
      ]
    : [
        ['python3', ['-S', script]],
        ['python', ['-S', script]],
      ];

for (const [cmd, args] of candidates) {
  const res = spawnSync(cmd, args, {
    input: stdin,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (res.error) continue;
  // On Windows, the Microsoft Store python3 alias exits 9009 with no stdout.
  if (process.platform === 'win32' && res.status === 9009 && !res.stdout) continue;
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.status ?? 0);
}

// Fail open if no working Python 3 runtime is installed so the user is never blocked.
process.exit(0);
