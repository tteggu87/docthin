#!/usr/bin/env node
// Sync the 16 unpatched upstream Paperthin skills into flattened skills/<name>/ while protecting the 4 patched wrappers.
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  chmodSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathsOverlap, realOrResolved } from './sync-repo-docs.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const PATCHED_SKILLS = new Set(['sip', 're0-loop', 'recap0', 'nba']);

export const UPSTREAM_SKILL_MAP = Object.freeze({
  crossthink: 'skills/depth/crossthink',
  debloat: 'skills/depth/debloat',
  demock: 'skills/depth/demock',
  detool: 'skills/depth/detool',
  elon: 'skills/depth/elon',
  factchk: 'skills/depth/factchk',
  hate: 'skills/depth/hate',
  macrothink: 'skills/depth/macrothink',
  mandela: 'skills/depth/mandela',
  multithink: 'skills/mesh/multithink',
  re0: 'skills/depth/re0',
  're0-style': 'skills/depth/re0-style',
  readback: 'skills/depth/readback',
  scopechk: 'skills/depth/scopechk',
  shower: 'skills/depth/shower',
  whychk: 'skills/depth/whychk',
});

function parseArgs(argv) {
  const opts = {
    source: null,
    ref: 'upstream/main',
    skills: [],
    dryRun: false,
    targetRoot: join(ROOT, 'skills'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--source' && argv[i + 1]) {
      opts.source = resolve(argv[++i]);
    } else if (arg === '--ref' && argv[i + 1]) {
      opts.ref = argv[++i];
    } else if (arg === '--skill' && argv[i + 1]) {
      opts.skills.push(argv[++i]);
    } else if (arg === '--target-root' && argv[i + 1]) {
      opts.targetRoot = resolve(argv[++i]);
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '-h' || arg === '--help') {
      console.log(
        [
          'Usage: node scripts/sync-paperthin.mjs [options]',
          '',
          'Options:',
          '  --source <path>       Sync from a local LilMGenius/paperthin checkout instead of git ref',
          '  --ref <git-ref>       Git ref to read from (default: upstream/main)',
          '  --skill <name>        Sync only the named unpatched skill (repeatable)',
          '  --target-root <dir>   Destination skills root (default: skills/)',
          '  --dry-run             Print planned sync actions without writing',
        ].join('\n')
      );
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

function copyTree(srcDir, dstDir) {
  mkdirSync(dstDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === '__pycache__' || entry.name === '.DS_Store') continue;
    const src = join(srcDir, entry.name);
    const dst = join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyTree(src, dst);
    } else if (entry.isFile()) {
      copyFileSync(src, dst);
      const mode = statSync(src).mode & 0o777;
      chmodSync(dst, mode & 0o111 ? 0o755 : 0o644);
    }
  }
}

function extractFromGitRef(ref, upstreamRelPath, destDir) {
  const stage = mkdtempSync(join(tmpdir(), 'docthin-paperthin-sync-'));
  try {
    const archive = spawnSync('git', ['archive', '--format=tar', ref, upstreamRelPath], {
      cwd: ROOT,
      maxBuffer: 32 * 1024 * 1024,
    });
    if (archive.error || archive.status !== 0) {
      const msg = (archive.stderr || '').toString('utf8').trim();
      throw new Error(`git archive failed for ${ref}:${upstreamRelPath}: ${msg}`);
    }
    const untar = spawnSync('tar', ['-xf', '-', '-C', stage], {
      input: archive.stdout,
    });
    if (untar.error || untar.status !== 0) {
      const msg = (untar.stderr || '').toString('utf8').trim();
      throw new Error(`tar extract failed for ${upstreamRelPath}: ${msg}`);
    }
    const extracted = join(stage, upstreamRelPath);
    if (!existsSync(join(extracted, 'SKILL.md'))) {
      throw new Error(`extracted skill missing SKILL.md: ${upstreamRelPath}`);
    }
    rmSync(destDir, { recursive: true, force: true });
    copyTree(extracted, destDir);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

function gitShortRev(cwd, ref) {
  const res = spawnSync('git', ['rev-parse', '--short', ref], { cwd, encoding: 'utf8', windowsHide: true });
  if (res.error || res.status !== 0) return null;
  return (res.stdout || '').trim() || null;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const selected = opts.skills.length > 0 ? opts.skills : Object.keys(UPSTREAM_SKILL_MAP);

  for (const name of selected) {
    if (PATCHED_SKILLS.has(name)) {
      console.error(`Refusing to overwrite patched skill "${name}". Update it manually.`);
      process.exit(2);
    }
    if (!UPSTREAM_SKILL_MAP[name]) {
      console.error(`Unknown upstream paperthin skill: "${name}"`);
      process.exit(2);
    }
  }

  const commit = opts.source ? gitShortRev(opts.source, 'HEAD') : gitShortRev(ROOT, opts.ref);

  for (const name of selected) {
    const upstreamRel = UPSTREAM_SKILL_MAP[name];
    const destDir = join(opts.targetRoot, name);
    if (opts.source) {
      const srcDir = join(opts.source, upstreamRel);
      if (!existsSync(join(srcDir, 'SKILL.md'))) {
        console.error(`Source skill not found: ${srcDir}`);
        process.exit(2);
      }
      if (pathsOverlap(srcDir, destDir)) {
        console.error(`Refusing to sync overlapping source (${srcDir}) and target (${destDir}) directories.`);
        process.exit(2);
      }
    }
    if (opts.dryRun) {
      const origin = opts.source ? join(opts.source, upstreamRel) : `${opts.ref}:${upstreamRel}`;
      console.log(`[dry-run] ${origin} -> ${relative(ROOT, destDir) || destDir}`);
      continue;
    }
    if (opts.source) {
      const srcDir = realOrResolved(join(opts.source, upstreamRel));
      rmSync(destDir, { recursive: true, force: true });
      copyTree(srcDir, destDir);
    } else {
      extractFromGitRef(opts.ref, upstreamRel, destDir);
    }
    const revSuffix = commit ? ` (${commit})` : '';
    console.log(`synced ${name} from ${opts.source ? opts.source : opts.ref}${revSuffix}`);
  }
}

if (process.argv[1] && realOrResolved(process.argv[1]) === realOrResolved(fileURLToPath(import.meta.url))) {
  main();
}
