#!/usr/bin/env node
// Idempotent installer/uninstaller for docthin global workflow instructions (~/.claude/CLAUDE.md, ~/.codex/AGENTS.md).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realOrResolved } from './sync-repo-docs.mjs';

export const START_MARKER = '<!-- docthin:start -->';
export const END_MARKER = '<!-- docthin:end -->';

export const WORKFLOW_BLOCK = [
  START_MARKER,
  '## Repo Docs Workflow (docthin)',
  '- **Fast path** (single-file or local fix preserving contracts): skip Repo Docs scaffolding and run focused tests.',
  '- **Full path** (multi-file, structural, entrypoint, or contract change):',
  '  1. Before editing: if `repo_docs.py` is available, run `orient --paths` to inspect structure and `matched_lessons`.',
  '  2. After editing: run `impact` and `verify --impacted` (use `loop` on repeated failures).',
  '  3. Before done: run `sip` / `review-packet` (or `@agent-docthin:repo-docs-reviewer` in Claude Code), then `gate --finalize` and `gate --verify-finalized`.',
  '- Upstream handoff mapping (for unpatched Paperthin skills): `ssotize` -> `repo_docs.py drift`, `dedash`/`dedot` -> inline editing, `paperthin:scopechk` -> local `scopechk`.',
  END_MARKER,
].join('\n');

const BLOCK_RE = new RegExp(
  `${START_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${END_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
  'm'
);

export function applyBlock(existingText, { uninstall = false } = {}) {
  const raw = existingText || '';
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const block = WORKFLOW_BLOCK.replace(/\n/g, eol);
  const match = BLOCK_RE.exec(raw);

  if (uninstall) {
    if (!match) return { text: raw, action: 'unchanged' };
    const before = raw.slice(0, match.index);
    const after = raw.slice(match.index + match[0].length);
    const afterClean = after.replace(/^\r?\n/, '');

    let next;
    if (before.length > 0 && afterClean.length > 0) {
      // Remove only the single blank-line separator adjacent to the removed block.
      next = /\r?\n$/.test(before) && /^\r?\n/.test(afterClean)
        ? before + afterClean.replace(/^\r?\n/, '')
        : before + afterClean;
    } else if (before.length > 0) {
      // Block was at the end: collapse only the one blank line added before it, preserving indentation/EOF.
      next = before.replace(/\r?\n(\r?\n)$/, '$1');
    } else if (afterClean.length > 0) {
      // Block was at the start: strip only the one blank line added after it.
      next = afterClean.replace(/^\r?\n/, '');
    } else {
      next = '';
    }
    return { text: next, action: 'removed' };
  }

  if (match) {
    const updated = raw.slice(0, match.index) + block + raw.slice(match.index + match[0].length);
    return {
      text: updated,
      action: updated === raw ? 'unchanged' : 'updated',
    };
  }

  if (raw.length === 0) {
    return { text: `${block}${eol}`, action: 'installed' };
  }

  const sep = /\r?\n\r?\n$/.test(raw) ? '' : /\r?\n$/.test(raw) ? eol : `${eol}${eol}`;
  return { text: `${raw}${sep}${block}${eol}`, action: 'installed' };
}

function parseArgs(argv) {
  const home = homedir();
  const opts = {
    target: 'claude',
    uninstall: false,
    dryRun: false,
    claudeFile: join(home, '.claude', 'CLAUDE.md'),
    codexFile: join(home, '.codex', 'AGENTS.md'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--target' && argv[i + 1]) {
      opts.target = argv[++i];
    } else if (arg === '--uninstall') {
      opts.uninstall = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--claude-file' && argv[i + 1]) {
      opts.claudeFile = resolve(argv[++i]);
    } else if (arg === '--codex-file' && argv[i + 1]) {
      opts.codexFile = resolve(argv[++i]);
    } else if (arg === '-h' || arg === '--help') {
      console.log(
        [
          'Usage: node scripts/install-global-instructions.mjs [options]',
          '',
          'Options:',
          '  --target <claude|codex|all>   Target file(s) to patch (default: claude)',
          '  --uninstall                   Remove the <!-- docthin:start --> block',
          '  --dry-run                     Preview changes without writing files',
          '  --claude-file <path>          Override ~/.claude/CLAUDE.md path',
          '  --codex-file <path>           Override ~/.codex/AGENTS.md path',
        ].join('\n')
      );
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  if (!['claude', 'codex', 'all'].includes(opts.target)) {
    console.error(`Invalid --target "${opts.target}". Expected claude, codex, or all.`);
    process.exit(2);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const files = [];
  if (opts.target === 'claude' || opts.target === 'all') files.push(opts.claudeFile);
  if (opts.target === 'codex' || opts.target === 'all') files.push(opts.codexFile);

  for (const filePath of files) {
    const exists = existsSync(filePath);
    const current = exists ? readFileSync(filePath, 'utf8') : '';
    const { text, action } = applyBlock(current, { uninstall: opts.uninstall });
    if (opts.dryRun) {
      console.log(`[dry-run] ${action}: ${filePath}`);
      continue;
    }
    if (action === 'unchanged') {
      console.log(`unchanged: ${filePath}`);
      continue;
    }
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, text, 'utf8');
    console.log(`${action}: ${filePath}`);
  }
}

if (process.argv[1] && realOrResolved(process.argv[1]) === realOrResolved(fileURLToPath(import.meta.url))) {
  main();
}
