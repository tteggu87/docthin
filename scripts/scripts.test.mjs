import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { applyBlock, END_MARKER, START_MARKER, WORKFLOW_BLOCK } from './install-global-instructions.mjs';

const SCRIPTS_DIR = resolve('scripts');

function runNode(scriptName, args = []) {
  return spawnSync(process.execPath, [join(SCRIPTS_DIR, scriptName), ...args], {
    encoding: 'utf8',
  });
}

describe('docthin maintenance & installer scripts', () => {
  it('install-global-instructions applyBlock handles install, idempotent re-run, update, and uninstall', () => {
    const first = applyBlock('');
    assert.equal(first.action, 'installed');
    assert.ok(first.text.includes(START_MARKER));
    assert.ok(first.text.includes(END_MARKER));

    const again = applyBlock(first.text);
    assert.equal(again.action, 'unchanged');
    assert.equal(again.text, first.text);

    const existing = `# My Global Rules\n\nKeep commits small.\n\n${START_MARKER}\nold content\n${END_MARKER}\n\n# Footer\n`;
    const updated = applyBlock(existing);
    assert.equal(updated.action, 'updated');
    assert.ok(updated.text.includes('# My Global Rules'));
    assert.ok(updated.text.includes(WORKFLOW_BLOCK));
    assert.ok(updated.text.includes('# Footer'));

    const removed = applyBlock(updated.text, { uninstall: true });
    assert.equal(removed.action, 'removed');
    assert.ok(!removed.text.includes(START_MARKER));
    assert.ok(removed.text.includes('# My Global Rules'));
    assert.ok(removed.text.includes('# Footer'));

    const noopRemove = applyBlock('# Plain file\n', { uninstall: true });
    assert.equal(noopRemove.action, 'unchanged');

    // Preserves leading indentation, multi-blank-line spacing, and CRLF line endings outside the block.
    const indentedCrlf = '    Keep this literal.\r\n\r\n\r\n# Keep Spacing\r\n';
    const instCrlf = applyBlock(indentedCrlf);
    assert.equal(instCrlf.action, 'installed');
    assert.ok(instCrlf.text.includes('\r\n'));
    assert.equal(applyBlock(instCrlf.text).action, 'unchanged');
    const uninstCrlf = applyBlock(instCrlf.text, { uninstall: true });
    assert.equal(uninstCrlf.action, 'removed');
    assert.equal(uninstCrlf.text, indentedCrlf);
  });

  it('install-global-instructions CLI patches and uninstalls both Claude and Codex files idempotently', () => {
    const dir = mkdtempSync(join(tmpdir(), 'docthin-install-test-'));
    const claudeFile = join(dir, '.claude', 'CLAUDE.md');
    const codexFile = join(dir, '.codex', 'AGENTS.md');
    try {
      mkdirSync(join(dir, '.claude'), { recursive: true });
      writeFileSync(claudeFile, '# Existing Claude Rules\n');

      const dry = runNode('install-global-instructions.mjs', [
        '--target',
        'all',
        '--claude-file',
        claudeFile,
        '--codex-file',
        codexFile,
        '--dry-run',
      ]);
      assert.equal(dry.status, 0, dry.stderr);
      assert.equal(existsSync(codexFile), false);

      const inst = runNode('install-global-instructions.mjs', [
        '--target',
        'all',
        '--claude-file',
        claudeFile,
        '--codex-file',
        codexFile,
      ]);
      assert.equal(inst.status, 0, inst.stderr);
      assert.ok(readFileSync(claudeFile, 'utf8').includes(START_MARKER));
      assert.ok(readFileSync(claudeFile, 'utf8').includes('# Existing Claude Rules'));
      assert.ok(readFileSync(codexFile, 'utf8').includes(START_MARKER));

      const uninst = runNode('install-global-instructions.mjs', [
        '--target',
        'all',
        '--claude-file',
        claudeFile,
        '--codex-file',
        codexFile,
        '--uninstall',
      ]);
      assert.equal(uninst.status, 0, uninst.stderr);
      assert.equal(readFileSync(claudeFile, 'utf8'), '# Existing Claude Rules\n');
      assert.equal(readFileSync(codexFile, 'utf8'), '');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('sync-paperthin protects patched skills and mirrors unpatched skills into flat skills/<name>/', () => {
    const dir = mkdtempSync(join(tmpdir(), 'docthin-sync-pt-'));
    const fakeUpstream = join(dir, 'paperthin');
    const targetRoot = join(dir, 'out-skills');
    try {
      mkdirSync(join(fakeUpstream, 'skills', 'depth', 'demock', 'agents'), { recursive: true });
      mkdirSync(join(fakeUpstream, 'skills', 'depth', 'demock', '__pycache__'), { recursive: true });
      writeFileSync(join(fakeUpstream, 'skills', 'depth', 'demock', 'SKILL.md'), '---\nname: demock\n---\n');
      writeFileSync(join(fakeUpstream, 'skills', 'depth', 'demock', 'agents', 'openai.yaml'), 'interface:\n');
      writeFileSync(join(fakeUpstream, 'skills', 'depth', 'demock', '__pycache__', 'junk.pyc'), 'x');

      // Refuses patched wrappers
      for (const patched of ['sip', 're0-loop', 'recap0', 'nba']) {
        const res = runNode('sync-paperthin.mjs', ['--source', fakeUpstream, '--skill', patched, '--target-root', targetRoot]);
        assert.equal(res.status, 2, `expected refusal for patched skill ${patched}`);
        assert.match(res.stderr, /Refusing to overwrite patched skill/);
      }

      // Syncs unpatched skill into flat target and excludes __pycache__
      const ok = runNode('sync-paperthin.mjs', ['--source', fakeUpstream, '--skill', 'demock', '--target-root', targetRoot]);
      assert.equal(ok.status, 0, ok.stderr);
      assert.equal(existsSync(join(targetRoot, 'demock', 'SKILL.md')), true);
      assert.equal(existsSync(join(targetRoot, 'demock', 'agents', 'openai.yaml')), true);
      assert.equal(existsSync(join(targetRoot, 'demock', '__pycache__')), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('sync-repo-docs mirrors runtime files, excludes evals/__pycache__, writes UPSTREAM.json, and detects drift', () => {
    const dir = mkdtempSync(join(tmpdir(), 'docthin-sync-rd-'));
    const fakeDoctology = join(dir, 'DocTology');
    const skillSrc = join(fakeDoctology, '.agents', 'skills', 'repo-docs-intelligence-bootstrap');
    const target = join(dir, 'out-skill');
    try {
      mkdirSync(join(skillSrc, 'scripts', '__pycache__'), { recursive: true });
      mkdirSync(join(skillSrc, 'evals'), { recursive: true });
      mkdirSync(join(skillSrc, 'references'), { recursive: true });
      writeFileSync(join(skillSrc, 'SKILL.md'), '---\nname: repo-docs-intelligence-bootstrap\n---\n');
      writeFileSync(join(skillSrc, 'scripts', 'repo_docs.py'), '#!/usr/bin/env python3\nprint("ok")\n');
      writeFileSync(join(skillSrc, 'scripts', '__pycache__', 'repo_docs.cpython-312.pyc'), 'pyc');
      writeFileSync(join(skillSrc, 'evals', 'evals.json'), '{}');
      writeFileSync(join(skillSrc, 'references', 'workflow-guide.md'), '# Guide\n');

      const syncRes = runNode('sync-repo-docs.mjs', [
        '--source',
        fakeDoctology,
        '--target',
        target,
        '--commit',
        '1111111',
        '--skill-commit',
        '2222222',
      ]);
      assert.equal(syncRes.status, 0, syncRes.stderr);
      assert.equal(existsSync(join(target, 'SKILL.md')), true);
      assert.equal(existsSync(join(target, 'scripts', 'repo_docs.py')), true);
      assert.equal(existsSync(join(target, 'references', 'workflow-guide.md')), true);
      assert.equal(existsSync(join(target, 'evals')), false);
      assert.equal(existsSync(join(target, 'scripts', '__pycache__')), false);

      const meta = JSON.parse(readFileSync(join(target, 'UPSTREAM.json'), 'utf8'));
      assert.equal(meta.commit, '1111111');
      assert.equal(meta.skill_commit, '2222222');
      assert.equal(meta.file_count, 3);
      assert.match(meta.tree_sha256, /^[a-f0-9]{64}$/);

      const checkOk = runNode('sync-repo-docs.mjs', ['--source', fakeDoctology, '--target', target, '--check']);
      assert.equal(checkOk.status, 0, checkOk.stderr);

      writeFileSync(join(target, 'references', 'workflow-guide.md'), '# Modified\n');
      const checkDrift = runNode('sync-repo-docs.mjs', ['--source', fakeDoctology, '--target', target, '--check']);
      assert.equal(checkDrift.status, 1);
      assert.match(checkDrift.stderr, /drift detected/);

      // Rejects mistyped explicit --source instead of silently falling back to autodiscovery.
      const badSource = runNode('sync-repo-docs.mjs', ['--source', join(dir, 'does-not-exist'), '--target', target]);
      assert.equal(badSource.status, 2);
      assert.match(badSource.stderr, /Invalid --source/);

      // Rejects overlapping source and target without deleting source files.
      for (const badTarget of [skillSrc, join(skillSrc, 'nested'), fakeDoctology]) {
        const overlap = runNode('sync-repo-docs.mjs', ['--source', fakeDoctology, '--target', badTarget]);
        assert.equal(overlap.status, 2, `expected overlap rejection for target ${badTarget}`);
        assert.match(overlap.stderr, /Refusing to sync overlapping/);
        assert.equal(existsSync(join(skillSrc, 'scripts', 'repo_docs.py')), true);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
