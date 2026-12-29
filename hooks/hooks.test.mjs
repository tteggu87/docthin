import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const HOOKS_DIR = resolve('hooks');
const RUNNER = join(HOOKS_DIR, 'run.mjs');

function makeTempRepo({ withRepoDocs = true, withMarker = true, loopState = null, receipt = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'docthin-hook-test-'));
  if (withRepoDocs) {
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n');
    mkdirSync(join(dir, 'docs'), { recursive: true });
    if (withMarker) {
      writeFileSync(join(dir, 'docs', 'CURRENT_STATE.md'), '# Current State\n');
    }
  }
  if (loopState || receipt) {
    mkdirSync(join(dir, 'state'), { recursive: true });
  }
  if (loopState) {
    writeFileSync(join(dir, 'state', 'repo_docs_loop.json'), JSON.stringify(loopState));
  }
  if (receipt) {
    writeFileSync(join(dir, 'state', 'repo_docs_finalize.json'), JSON.stringify({ ok: true }));
  }
  return dir;
}

function makeMockCli(dir, scriptBody, filename = 'mock_repo_docs.py') {
  const cli = join(dir, filename);
  writeFileSync(cli, `#!/usr/bin/env python3\nimport json, sys\n${scriptBody}\n`);
  chmodSync(cli, 0o755);
  return cli;
}

function runHook(scriptName, payload, { cwd, env = {} }) {
  return spawnSync(process.execPath, [RUNNER, join(HOOKS_DIR, scriptName)], {
    input: JSON.stringify(payload),
    cwd,
    env: { ...process.env, CLAUDE_PROJECT_DIR: cwd, ...env },
    encoding: 'utf8',
  });
}

describe('docthin Claude Code hooks', () => {
  it('all hooks exit 0 silently in non-Repo-Docs directories', () => {
    const dir = makeTempRepo({ withRepoDocs: false });
    try {
      for (const [script, payload] of [
        ['stop_loop_gate.py', { cwd: dir }],
        ['precommit_gate.py', { cwd: dir, tool_name: 'Bash', tool_input: { command: 'git commit -m "feat: x"' } }],
        ['compact_reorient.py', { cwd: dir }],
      ]) {
        const res = runHook(script, payload, { cwd: dir });
        assert.equal(res.status, 0, `${script} failed: ${res.stderr}`);
        assert.equal(res.stdout.trim(), '');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('all hooks exit 0 silently in generic repos with AGENTS.md + docs/ but no repo-docs markers', () => {
    const dir = makeTempRepo({ withRepoDocs: true, withMarker: false });
    try {
      const cliFail = makeMockCli(dir, 'print(json.dumps({"status":"should_not_run"})); sys.exit(5)');
      for (const [script, payload] of [
        ['stop_loop_gate.py', { cwd: dir }],
        ['precommit_gate.py', { cwd: dir, tool_name: 'Bash', tool_input: { command: 'git commit -m "feat: x"' } }],
        ['compact_reorient.py', { cwd: dir }],
      ]) {
        const res = runHook(script, payload, { cwd: dir, env: { REPO_DOCS_CLI: cliFail } });
        assert.equal(res.status, 0, `${script} failed: ${res.stderr}`);
        assert.equal(res.stdout.trim(), '');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stop_loop_gate exits 0 silently when no active loop session exists', () => {
    const dir = makeTempRepo({ withRepoDocs: true });
    try {
      const res = runHook('stop_loop_gate.py', { cwd: dir }, { cwd: dir });
      assert.equal(res.status, 0);
      assert.equal(res.stdout.trim(), '');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stop_loop_gate blocks with retry reason on gate_blocked (4) and yields on stuck_loop (6)', () => {
    const dir = makeTempRepo({
      withRepoDocs: true,
      loopState: { loop_state: 'running', goal: 'verify api' },
    });
    try {
      const cliBlocked = makeMockCli(
        dir,
        'print(json.dumps({"data":{"continuation":{"content":"Fix failing test_api"}}})); sys.exit(4)'
      );
      const res4 = runHook('stop_loop_gate.py', { cwd: dir }, { cwd: dir, env: { REPO_DOCS_CLI: cliBlocked } });
      assert.equal(res4.status, 0);
      const out4 = JSON.parse(res4.stdout);
      assert.equal(out4.decision, 'block');
      assert.match(out4.reason, /Fix failing test_api/);

      const cliStuck = makeMockCli(
        dir,
        'print(json.dumps({"data":{"loop_state":"stuck"}})); sys.exit(6)'
      );
      const res6 = runHook('stop_loop_gate.py', { cwd: dir }, { cwd: dir, env: { REPO_DOCS_CLI: cliStuck } });
      assert.equal(res6.status, 0);
      const out6 = JSON.parse(res6.stdout);
      assert.equal(out6.decision, undefined);
      assert.match(out6.systemMessage, /stuck_loop/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stop_loop_gate yields instead of looping infinitely when stop_hook_active hits max_rounds or stalls', () => {
    const dirMax = makeTempRepo({
      withRepoDocs: true,
      loopState: { loop_state: 'running', goal: 'verify api', rounds_used: 3, max_rounds: 3 },
    });
    const dirStall = makeTempRepo({
      withRepoDocs: true,
      loopState: { loop_state: 'running', goal: 'verify api', rounds_used: 1, max_rounds: 3 },
    });
    try {
      const cliBlocked = makeMockCli(
        dirMax,
        'print(json.dumps({"data":{"continuation":{"content":"Still broken"}}})); sys.exit(4)'
      );
      const resMax = runHook(
        'stop_loop_gate.py',
        { cwd: dirMax, stop_hook_active: true },
        { cwd: dirMax, env: { REPO_DOCS_CLI: cliBlocked } }
      );
      assert.equal(resMax.status, 0);
      const outMax = JSON.parse(resMax.stdout);
      assert.equal(outMax.decision, undefined);
      assert.match(outMax.systemMessage, /max_rounds/);

      const cliNoAdvance = makeMockCli(
        dirStall,
        'print(json.dumps({"data":{"continuation":{"content":"Still broken"}}})); sys.exit(4)'
      );
      const resStall = runHook(
        'stop_loop_gate.py',
        { cwd: dirStall, stop_hook_active: true },
        { cwd: dirStall, env: { REPO_DOCS_CLI: cliNoAdvance } }
      );
      assert.equal(resStall.status, 0);
      const outStall = JSON.parse(resStall.stdout);
      assert.equal(outStall.decision, undefined);
      assert.match(outStall.systemMessage, /without advancing rounds_used/);
    } finally {
      rmSync(dirMax, { recursive: true, force: true });
      rmSync(dirStall, { recursive: true, force: true });
    }
  });

  it('precommit_gate allows non-commits, wip commits (inline & heredoc), [skip-gate], and fast_path changes', () => {
    const dir = makeTempRepo({ withRepoDocs: true });
    try {
      const cliFast = makeMockCli(
        dir,
        'print(json.dumps({"data":{"recommended_gear":"fast_path"}})); sys.exit(0)',
        'mock_repo_docs_fast.py'
      );
      const cliFullFail = makeMockCli(
        dir,
        [
          'if "impact" in sys.argv:',
          '    print(json.dumps({"data":{"recommended_gear":"full_gate"}})); sys.exit(0)',
          'print(json.dumps({"status":"stale_receipt"})); sys.exit(5)',
        ].join('\n'),
        'mock_repo_docs_full.py'
      );
      for (const command of [
        'git status',
        'git commit -m "wip: checkpoint"',
        'git commit -m "$(cat <<\'EOF\'\nwip: checkpoint via heredoc\n\nCo-Authored-By: Claude\nEOF\n)"',
        'git commit -m "feat: partial [skip-gate]"',
      ]) {
        const res = runHook(
          'precommit_gate.py',
          { cwd: dir, tool_name: 'Bash', tool_input: { command } },
          { cwd: dir, env: { REPO_DOCS_CLI: cliFullFail } }
        );
        assert.equal(res.status, 0, `expected 0 for: ${command}, stderr=${res.stderr}`);
      }

      const fastRes = runHook(
        'precommit_gate.py',
        { cwd: dir, tool_name: 'Bash', tool_input: { command: 'git commit -m "fix: typo"' } },
        { cwd: dir, env: { REPO_DOCS_CLI: cliFast } }
      );
      assert.equal(fastRes.status, 0, `expected fast_path pass, stderr=${fastRes.stderr}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('precommit_gate blocks full_gate commit (including quoted -C paths) without fresh receipt and allows when verified', () => {
    const dir = makeTempRepo({ withRepoDocs: true });
    try {
      const cliStale = makeMockCli(
        dir,
        [
          'if "impact" in sys.argv:',
          '    print(json.dumps({"data":{"recommended_gear":"full_gate"}})); sys.exit(0)',
          'print(json.dumps({"status":"stale_receipt"})); sys.exit(5)',
        ].join('\n')
      );
      for (const command of [
        'git commit -m "feat: refactor core"',
        'git -C "/tmp/my repo path" commit -m "feat: refactor core"',
      ]) {
        const blocked = runHook(
          'precommit_gate.py',
          { cwd: dir, tool_name: 'Bash', tool_input: { command } },
          { cwd: dir, env: { REPO_DOCS_CLI: cliStale } }
        );
        assert.equal(blocked.status, 2, `expected block for: ${command}`);
        assert.match(blocked.stderr, /stale_receipt/);
      }

      const cliFresh = makeMockCli(
        dir,
        [
          'if "impact" in sys.argv:',
          '    print(json.dumps({"data":{"recommended_gear":"full_gate"}})); sys.exit(0)',
          'print(json.dumps({"status":"ok"})); sys.exit(0)',
        ].join('\n')
      );
      const allowed = runHook(
        'precommit_gate.py',
        { cwd: dir, tool_name: 'Bash', tool_input: { command: 'git commit -m "feat: refactor core"' } },
        { cwd: dir, env: { REPO_DOCS_CLI: cliFresh } }
      );
      assert.equal(allowed.status, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('precommit_gate blocks commit while loop session is running', () => {
    const dir = makeTempRepo({
      withRepoDocs: true,
      loopState: { loop_state: 'running', goal: 'finish migration' },
    });
    try {
      const cli = makeMockCli(dir, 'sys.exit(0)');
      const res = runHook(
        'precommit_gate.py',
        { cwd: dir, tool_name: 'Bash', tool_input: { command: 'git commit -m "feat: mid-loop"' } },
        { cwd: dir, env: { REPO_DOCS_CLI: cli } }
      );
      assert.equal(res.status, 2);
      assert.match(res.stderr, /running/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('compact_reorient emits concise state summary for active Repo Docs projects', () => {
    const dir = makeTempRepo({
      withRepoDocs: true,
      loopState: { loop_state: 'running', goal: 'stabilize cli', rounds_used: 1, max_rounds: 3 },
      receipt: true,
    });
    try {
      const res = runHook('compact_reorient.py', { cwd: dir }, { cwd: dir });
      assert.equal(res.status, 0);
      assert.match(res.stdout, /AGENTS\.md/);
      assert.match(res.stdout, /CURRENT_STATE\.md/);
      assert.match(res.stdout, /stabilize cli/);
      assert.match(res.stdout, /repo_docs_finalize\.json/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
