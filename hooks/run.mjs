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

const utf8Env = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };

function isPython3(cmd, prefixArgs = []) {
  const probe = spawnSync(
    cmd,
    [...prefixArgs, '-S', '-c', 'import sys; sys.exit(0 if sys.version_info[0] >= 3 else 1)'],
    {
      encoding: 'utf8',
      windowsHide: true,
      env: utf8Env,
    }
  );
  return !probe.error && probe.status === 0;
}

function resolveCandidates() {
  if (Object.prototype.hasOwnProperty.call(process.env, 'DOCTHIN_PYTHON')) {
    const custom = String(process.env.DOCTHIN_PYTHON || '').trim();
    if (!custom) return [];
    return [[custom, [], ['-S', script], true]];
  }
  return process.platform === 'win32'
    ? [
        ['py', ['-3'], ['-3', '-S', script], false],
        ['python', [], ['-S', script], true],
        ['python3', [], ['-S', script], false],
      ]
    : [
        ['python3', [], ['-S', script], false],
        ['python', [], ['-S', script], true],
      ];
}

for (const [cmd, probePrefix, args, needsVersionCheck] of resolveCandidates()) {
  if (needsVersionCheck && !isPython3(cmd, probePrefix)) continue;
  const pythonCmd = cmd === 'py' ? 'py -3' : cmd;
  const res = spawnSync(cmd, args, {
    input: stdin,
    encoding: 'utf8',
    windowsHide: true,
    env: {
      ...utf8Env,
      DOCTHIN_PYTHON_CMD: pythonCmd,
    },
  });
  if (res.error) continue;
  // On Windows, Store aliases (exit 9009) or an empty `py` launcher (exit 103) fail before running Python.
  // Lazily probe Python 3 only on silent-stdout failures so real hook exits (e.g., precommit block exit 2) are preserved.
  if (process.platform === 'win32' && res.status !== 0 && !res.stdout && !isPython3(cmd, probePrefix)) {
    continue;
  }
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.status ?? 0);
}

// Fail open if no working Python 3 runtime is installed so the user is never blocked.
process.exit(0);
