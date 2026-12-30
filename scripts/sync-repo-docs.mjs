#!/usr/bin/env node
// Mirror DocTology's repo-docs-intelligence-bootstrap runtime files into skills/repo-docs-intelligence-bootstrap.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_NAME = 'repo-docs-intelligence-bootstrap';
const DEFAULT_TARGET = join(ROOT, 'skills', SKILL_NAME);
const SKILL_REL_IN_REPO = join('.agents', 'skills', SKILL_NAME);
const EXCLUDED_TOP = new Set(['evals', 'UPSTREAM.json']);
const EXCLUDED_ANY = new Set(['__pycache__', '.DS_Store']);

function parseArgs(argv) {
  const opts = {
    source: null,
    target: DEFAULT_TARGET,
    commit: null,
    skillCommit: null,
    dryRun: false,
    check: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--source' && argv[i + 1]) {
      opts.source = argv[++i];
    } else if (arg === '--target' && argv[i + 1]) {
      opts.target = resolve(argv[++i]);
    } else if (arg === '--commit' && argv[i + 1]) {
      opts.commit = argv[++i];
    } else if (arg === '--skill-commit' && argv[i + 1]) {
      opts.skillCommit = argv[++i];
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--check') {
      opts.check = true;
    } else if (arg === '-h' || arg === '--help') {
      console.log(
        [
          'Usage: node scripts/sync-repo-docs.mjs [options]',
          '',
          'Options:',
          '  --source <path>        Path to DocTology repo root or repo-docs-intelligence-bootstrap skill dir',
          '  --target <path>        Destination skill directory (default: skills/repo-docs-intelligence-bootstrap)',
          '  --commit <sha>         Override recorded DocTology repo commit SHA',
          '  --skill-commit <sha>   Override recorded last commit touching the skill',
          '  --dry-run              Show what would change without modifying files',
          '  --check                Exit 1 if target differs from source (no writes)',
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

function isSkillDir(dir) {
  return (
    existsSync(join(dir, 'SKILL.md')) &&
    existsSync(join(dir, 'scripts', 'repo_docs.py'))
  );
}

function matchSource(raw) {
  const candidate = resolve(raw);
  const nested = join(candidate, SKILL_REL_IN_REPO);
  if (isSkillDir(nested)) {
    return { skillDir: nested, repoRoot: candidate };
  }
  if (isSkillDir(candidate)) {
    return { skillDir: candidate, repoRoot: null };
  }
  return null;
}

export function resolveSource(explicitSource) {
  // Treat an explicit --source as authoritative; never silently fall back to autodiscovery.
  if (explicitSource) {
    return matchSource(explicitSource);
  }

  const candidates = [];
  if (process.env.DOCTOLOGY_DIR) candidates.push(process.env.DOCTOLOGY_DIR);
  const home = homedir();
  candidates.push(
    join(ROOT, '..', 'DocTology'),
    join(ROOT, '..', '..', 'DocTology'),
    join(home, 'DocTology'),
    join(home, '.claude', 'skills', SKILL_NAME),
    join(home, '.codex', 'skills', SKILL_NAME)
  );

  for (const raw of candidates) {
    const matched = matchSource(raw);
    if (matched) return matched;
  }
  return null;
}

const realpathNative = realpathSync.native || realpathSync;

export function realOrResolved(p) {
  const abs = resolve(p);
  const tail = [];
  let cur = abs;
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    tail.unshift(basename(cur));
    cur = parent;
  }
  try {
    const base = existsSync(cur) ? realpathNative(cur) : cur;
    return tail.length > 0 ? join(base, ...tail) : base;
  } catch {
    return abs;
  }
}

function isInsideOrSame(parent, child) {
  const p = process.platform === 'win32' ? parent.toLowerCase() : parent;
  const c = process.platform === 'win32' ? child.toLowerCase() : child;
  const rel = relative(p, c);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function pathAliases(p) {
  const abs = resolve(p);
  const aliases = new Set([abs, realOrResolved(abs)]);
  let cur = abs;
  while (true) {
    const parent = dirname(cur);
    if (parent === cur) break;
    const rp = realOrResolved(parent);
    const suffix = relative(parent, abs);
    if (suffix) aliases.add(join(rp, suffix));
    cur = parent;
  }
  return [...aliases];
}

export function pathsOverlap(a, b) {
  const realA = realOrResolved(a);
  const realB = realOrResolved(b);
  for (const aliasA of pathAliases(a)) {
    if (isInsideOrSame(realB, aliasA) || isInsideOrSame(aliasA, realB)) return true;
  }
  for (const aliasB of pathAliases(b)) {
    if (isInsideOrSame(realA, aliasB) || isInsideOrSame(aliasB, realA)) return true;
  }
  return false;
}

function gitOutput(cwd, args) {
  if (!cwd) return null;
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (res.error || res.status !== 0) return null;
  const out = (res.stdout || '').trim();
  return out || null;
}

export function collectFiles(baseDir) {
  const files = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const rel = relative(baseDir, full).split('\\').join('/');
      const parts = rel.split('/');
      if (EXCLUDED_TOP.has(parts[0])) continue;
      if (parts.some((p) => EXCLUDED_ANY.has(p))) continue;
      if (entry.name.endsWith('.pyc') || entry.name.endsWith('.pyo')) continue;
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        files.push({ rel, full });
      }
    }
  }
  if (existsSync(baseDir)) walk(baseDir);
  return files.sort((a, b) => a.rel.localeCompare(b.rel));
}

export function hashTree(files) {
  const h = createHash('sha256');
  for (const f of files) {
    h.update(f.rel);
    h.update('\0');
    const raw = readFileSync(f.full);
    // Normalize CRLF -> LF on text files so Windows git checkouts match UPSTREAM.json hashes.
    const normalized = raw.includes(0) ? raw : Buffer.from(raw.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
    h.update(normalized);
    h.update('\0');
  }
  return h.digest('hex');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const resolved = resolveSource(opts.source);
  if (!resolved) {
    if (opts.source) {
      console.error(`Invalid --source "${opts.source}": repo-docs-intelligence-bootstrap not found.`);
    } else {
      console.error(
        'Could not locate DocTology repo-docs-intelligence-bootstrap. Pass --source <path> or set DOCTOLOGY_DIR.'
      );
    }
    process.exit(2);
  }

  const srcFiles = collectFiles(resolved.skillDir);
  const srcHash = hashTree(srcFiles);
  const dstFiles = collectFiles(opts.target);
  const dstHash = dstFiles.length > 0 ? hashTree(dstFiles) : null;

  const commit = opts.commit || gitOutput(resolved.repoRoot, ['rev-parse', 'HEAD']);
  const skillCommit =
    opts.skillCommit ||
    gitOutput(resolved.repoRoot, ['log', '-n', '1', '--format=%H', '--', '.agents/skills/repo-docs-intelligence-bootstrap']);

  if (opts.check) {
    if (srcHash !== dstHash) {
      console.error(`drift detected: target (${dstHash || 'missing'}) != source (${srcHash})`);
      process.exit(1);
    }
    console.log(`sync-repo-docs ok: ${srcFiles.length} files match (${srcHash.slice(0, 12)})`);
    process.exit(0);
  }

  if (pathsOverlap(resolved.skillDir, opts.target)) {
    console.error(
      `Refusing to sync overlapping source (${resolved.skillDir}) and target (${opts.target}) directories.`
    );
    process.exit(2);
  }

  const realSkillDir = realOrResolved(resolved.skillDir);
  const realSrcFiles = collectFiles(realSkillDir);

  if (opts.dryRun) {
    console.log(
      `[dry-run] would sync ${realSrcFiles.length} files into ${relative(ROOT, opts.target) || opts.target} (sha256=${srcHash.slice(0, 12)}, changed=${srcHash !== dstHash})`
    );
    process.exit(0);
  }

  rmSync(opts.target, { recursive: true, force: true });
  mkdirSync(opts.target, { recursive: true });

  for (const f of realSrcFiles) {
    const dest = join(opts.target, f.rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(f.full, dest);
    const mode = statSync(f.full).mode & 0o777;
    if (f.rel.startsWith('scripts/') && (f.rel.endsWith('.py') || f.rel.endsWith('.sh'))) {
      chmodSync(dest, mode & 0o111 ? 0o755 : 0o644);
    } else {
      chmodSync(dest, 0o644);
    }
  }

  const upstreamMeta = {
    repository: 'https://github.com/tteggu87/DocTology',
    skill_path: '.agents/skills/repo-docs-intelligence-bootstrap',
    commit: commit || null,
    skill_commit: skillCommit || null,
    excluded: ['evals', '__pycache__', '.DS_Store'],
    file_count: srcFiles.length,
    tree_sha256: srcHash,
  };
  writeFileSync(join(opts.target, 'UPSTREAM.json'), `${JSON.stringify(upstreamMeta, null, 2)}\n`, 'utf8');

  console.log(
    `synced ${SKILL_NAME}: ${srcFiles.length} files (sha256=${srcHash.slice(0, 12)}, skill_commit=${(skillCommit || 'unknown').slice(0, 12)})`
  );
}

if (process.argv[1] && realOrResolved(process.argv[1]) === realOrResolved(fileURLToPath(import.meta.url))) {
  main();
}
