#!/usr/bin/env node
// Idempotent installer/uninstaller for docthin global workflow instructions (~/.claude/CLAUDE.md, ~/.codex/AGENTS.md).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  END_MARKER,
].join('\n');

const BLOCK_RE = new RegExp(
  `${START_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${END_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
  'm'
);

export function applyBlock(existingText, { uninstall = false } = {}) {
  const normalized = (existingText || '').replace(/\r\n/g, '\n');
  const hasBlock = BLOCK_RE.test(normalized);

  if (uninstall) {
    if (!hasBlock) return { text: normalized, action: 'unchanged' };
    const stripped = normalized
      .replace(BLOCK_RE, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { text: stripped ? `${stripped}\n` : '', action: 'removed' };
  }

  if (hasBlock) {
    const updated = normalized.replace(BLOCK_RE, WORKFLOW_BLOCK);
    return {
      text: updated.endsWith('\n') ? updated : `${updated}\n`,
      action: updated === normalized ? 'unchanged' : 'updated',
    };
  }

  const trimmed = normalized.trimEnd();
  const next = trimmed ? `${trimmed}\n\n${WORKFLOW_BLOCK}\n` : `${WORKFLOW_BLOCK}\n`;
  return { text: next, action: 'installed' };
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
