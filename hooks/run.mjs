#!/usr/bin/env node
// Cross-platform zero-dependency launcher for docthin Python hooks (fail-open if Python 3 is unavailable).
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

function isPython3(cmd) {
  const probe = spawnSync(
    cmd,
    ['-S', '-c', 'import sys; sys.exit(0 if sys.version_info[0] >= 3 else 1)'],
    {
      encoding: 'utf8',
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    }
  );
  return !probe.error && probe.status === 0;
}

const candidates =
  process.platform === 'win32'
    ? [
        ['py', ['-3', '-S', script], false],
        ['python', ['-S', script], true],
        ['python3', ['-S', script], false],
      ]
    : [
        ['python3', ['-S', script], false],
        ['python', ['-S', script], true],
      ];

for (const [cmd, args, needsVersionCheck] of candidates) {
  if (needsVersionCheck && !isPython3(cmd)) continue;
  const pythonCmd = cmd === 'py' ? 'py -3' : cmd;
  const res = spawnSync(cmd, args, {
    input: stdin,
    encoding: 'utf8',
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
      DOCTHIN_PYTHON_CMD: pythonCmd,
    },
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
