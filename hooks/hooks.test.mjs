import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const realpath = realpathSync.native || realpathSync;
const HOOKS_DIR = resolve('hooks');
const RUNNER = join(HOOKS_DIR, 'run.mjs');
const BUNDLED_CLI = realpath(resolve('skills', 'repo-docs-intelligence-bootstrap', 'scripts', 'repo_docs.py'));

function makeTempRepo({
  withRepoDocs = true,
  withMarker = true,
  withHarnessOnly = false,
  withLocalCli = false,
  loopState = null,
  receipt = false,
  prefix = 'docthin-hook-test-',
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  if (withRepoDocs) {
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n');
    mkdirSync(join(dir, 'docs'), { recursive: true });
    if (withHarnessOnly) {
      mkdirSync(join(dir, 'intelligence', 'policies'), { recursive: true });
      writeFileSync(join(dir, 'intelligence', 'policies', 'harness.yaml'), 'version: 1\n');
    } else if (withMarker) {
      writeFileSync(join(dir, 'docs', 'CURRENT_STATE.md'), '# Current State\n');
    }
  }
  if (withLocalCli) {
    const localCliDir = join(dir, '.agents', 'skills', 'repo-docs-intelligence-bootstrap', 'scripts');
    mkdirSync(localCliDir, { recursive: true });
    writeFileSync(join(localCliDir, 'repo_docs.py'), '#!/usr/bin/env python3\n');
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
  const mergedEnv = { ...process.env, CLAUDE_PROJECT_DIR: cwd, ...env };
  if (!Object.prototype.hasOwnProperty.call(env, 'REPO_DOCS_CLI')) {
    delete mergedEnv.REPO_DOCS_CLI;
  }
  return spawnSync(process.execPath, [RUNNER, join(HOOKS_DIR, scriptName)], {
    input: JSON.stringify(payload),
    cwd,
    env: mergedEnv,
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
        ['session_orient.py', { cwd: dir }],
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
        ['session_orient.py', { cwd: dir }],
      ]) {
        const res = runHook(script, payload, { cwd: dir, env: { REPO_DOCS_CLI: cliFail } });
        assert.equal(res.status, 0, `${script} failed: ${res.stderr}`);
        assert.equal(res.stdout.trim(), '');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('hooks/run.mjs fails open silently when no Python 3 runtime is available', () => {
    const dir = makeTempRepo({ withRepoDocs: true });
    try {
      for (const env of [
        { PATH: '', DOCTHIN_PYTHON: '', CLAUDE_PROJECT_DIR: dir },
        { PATH: '', DOCTHIN_PYTHON: '__docthin_missing_python3__', CLAUDE_PROJECT_DIR: dir },
      ]) {
        const res = spawnSync(process.execPath, [RUNNER, join(HOOKS_DIR, 'session_orient.py')], {
          input: JSON.stringify({ cwd: dir }),
          cwd: dir,
          env,
          encoding: 'utf8',
        });
        assert.equal(res.status, 0);
        assert.equal(res.stdout.trim(), '');
        assert.equal(res.stderr.trim(), '');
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
        'print(json.dumps({"data":{"continuation":{"content":"Fix failing test_api"}}})); sys.exit(4)',
        'mock_blocked.py'
      );
      const res4 = runHook('stop_loop_gate.py', { cwd: dir }, { cwd: dir, env: { REPO_DOCS_CLI: cliBlocked } });
      assert.equal(res4.status, 0);
      const out4 = JSON.parse(res4.stdout);
      assert.equal(out4.decision, 'block');
      assert.match(out4.reason, /Fix failing test_api/);

      const cliStuck = makeMockCli(
        dir,
        'print(json.dumps({"data":{"loop_state":"stuck"}})); sys.exit(6)',
        'mock_stuck.py'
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

  it('stop_loop_gate yields when stop_hook_active hits max_rounds (rounds_used or round) or stalls, while allowing a passing final round', () => {
    const dirMax = makeTempRepo({
      withRepoDocs: true,
      loopState: { loop_state: 'running', goal: 'verify api', rounds_used: 3, max_rounds: 3 },
    });
    const dirRoundKey = makeTempRepo({
      withRepoDocs: true,
      loopState: { loop_state: 'running', goal: 'verify api', round: 3, max_rounds: 3 },
    });
    const dirStall = makeTempRepo({
      withRepoDocs: true,
      loopState: { loop_state: 'running', goal: 'verify api', rounds_used: 1, max_rounds: 3 },
    });
    try {
      const cliPass = makeMockCli(
        dirMax,
        'print(json.dumps({"data":{"loop_state":"ready_to_finalize"}})); sys.exit(0)',
        'mock_pass.py'
      );
      const resPass = runHook(
        'stop_loop_gate.py',
        { cwd: dirMax, stop_hook_active: true },
        { cwd: dirMax, env: { REPO_DOCS_CLI: cliPass } }
      );
      assert.equal(resPass.status, 0);
      const outPass = JSON.parse(resPass.stdout);
      assert.equal(outPass.decision, undefined);
      assert.match(outPass.systemMessage, /ready_to_finalize/);

      const cliBlocked = makeMockCli(
        dirMax,
        'print(json.dumps({"data":{"continuation":{"content":"Still broken"}}})); sys.exit(4)',
        'mock_blocked.py'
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

      const resRoundKey = runHook(
        'stop_loop_gate.py',
        { cwd: dirRoundKey, stop_hook_active: true },
        { cwd: dirRoundKey, env: { REPO_DOCS_CLI: cliBlocked } }
      );
      assert.equal(resRoundKey.status, 0);
      const outRoundKey = JSON.parse(resRoundKey.stdout);
      assert.equal(outRoundKey.decision, undefined);
      assert.match(outRoundKey.systemMessage, /max_rounds/);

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
      assert.match(outStall.systemMessage, /without advancing round count/);
    } finally {
      rmSync(dirMax, { recursive: true, force: true });
      rmSync(dirRoundKey, { recursive: true, force: true });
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
        'echo "git commit -m fake"',
        'git commit --dry-run -m "feat: dry run"',
        'git commit -m "wip: checkpoint"',
        'git commit -am "wip: combined short flag"',
        'git commit -sam "wip: signed combined flag"',
        'git commit -am"wip: attached message"',
        'git commit -am "$(cat <<\'EOF\'\nwip: combined heredoc\nEOF\n)"',
        'git commit -m "$(cat <<\'EOF\'\nwip: checkpoint (1) with parens\n\n1) item one\nCo-Authored-By: Claude\nEOF\n)"',
        'git commit -m "feat: partial [skip-gate]"',
        'git commit -am "feat: combined [skip-gate]"',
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

  it('precommit_gate blocks multiline, global-flag, and cross-command bypass attempts', () => {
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
        'npm test\ngit commit -m "feat: after newline"',
        'git --no-optional-locks commit -m "feat: global flag"',
        '"C:\\Program Files\\Git\\cmd\\git.exe" commit -m "feat: windows git exe"',
        'git commit --amend -m "feat: amend real change"',
        'git commit -Fmwip.txt',
        'git commit -m "docs: mention --help flag in commit message"',
        'echo "[skip-gate]" && git commit -m "feat: real change"',
        'cat <<EOF > note.txt\nwip: todo\nEOF\ngit commit -m "feat: real change"',
      ]) {
        const blocked = runHook(
          'precommit_gate.py',
          { cwd: dir, tool_name: 'Bash', tool_input: { command } },
          { cwd: dir, env: { REPO_DOCS_CLI: cliStale } }
        );
        assert.equal(blocked.status, 2, `expected block for: ${command}`);
        assert.match(blocked.stderr, /stale_receipt/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('precommit_gate resolves git -C target directories (including subdirs inside a git repo) instead of blindly using cwd', () => {
    const repoDocsDir = makeTempRepo({ withRepoDocs: true, prefix: 'docthin repo docs ' });
    const plainDir = makeTempRepo({ withRepoDocs: false, prefix: 'docthin plain repo ' });
    mkdirSync(join(repoDocsDir, '.git'), { recursive: true });
    const subDir = join(repoDocsDir, 'src', 'nested');
    mkdirSync(subDir, { recursive: true });
    mkdirSync(join(plainDir, '.git'), { recursive: true });
    try {
      const cliStale = makeMockCli(
        repoDocsDir,
        [
          'if "impact" in sys.argv:',
          '    print(json.dumps({"data":{"recommended_gear":"full_gate"}})); sys.exit(0)',
          'print(json.dumps({"status":"stale_receipt"})); sys.exit(5)',
        ].join('\n')
      );

      // From a repo-docs cwd, committing into a non-repo-docs -C target must NOT be blocked.
      const allowOther = runHook(
        'precommit_gate.py',
        {
          cwd: repoDocsDir,
          tool_name: 'Bash',
          tool_input: { command: `git -C "${plainDir}" commit -m "feat: unrelated repo"` },
        },
        { cwd: repoDocsDir, env: { REPO_DOCS_CLI: cliStale } }
      );
      assert.equal(allowOther.status, 0, `expected allow for plain -C target, stderr=${allowOther.stderr}`);

      // From a non-repo-docs cwd, committing into a repo-docs -C target MUST be blocked.
      const blockRepoDocs = runHook(
        'precommit_gate.py',
        {
          cwd: plainDir,
          tool_name: 'Bash',
          tool_input: { command: `git -C "${repoDocsDir}" commit -m "feat: target repo-docs"` },
        },
        { cwd: plainDir, env: { REPO_DOCS_CLI: cliStale } }
      );
      assert.equal(blockRepoDocs.status, 2, 'expected block for repo-docs -C target');
      assert.match(blockRepoDocs.stderr, /stale_receipt/);

      // Committing via `git -C src commit`, `cd <target> && git commit`, or nested subdir cwd MUST resolve accurately.
      for (const [cwd, command] of [
        [repoDocsDir, 'git -C src commit -m "feat: subdir -C"'],
        [subDir, 'git commit -m "feat: nested cwd"'],
        [plainDir, `cd "${repoDocsDir}" && git commit -m "feat: cd into repo-docs"`],
        [plainDir, `cd "${repoDocsDir}" && git -C src commit -m "feat: cd plus -C"`],
      ]) {
        const blockSubdir = runHook(
          'precommit_gate.py',
          { cwd, tool_name: 'Bash', tool_input: { command } },
          { cwd, env: { REPO_DOCS_CLI: cliStale } }
        );
        assert.equal(blockSubdir.status, 2, `expected block for subdir/cd case (${command})`);
        assert.match(blockSubdir.stderr, /stale_receipt/);
      }

      // From a repo-docs cwd, `cd <plainDir> && git commit` MUST NOT be blocked.
      const allowCdOther = runHook(
        'precommit_gate.py',
        {
          cwd: repoDocsDir,
          tool_name: 'Bash',
          tool_input: { command: `cd "${plainDir}" && git commit -m "feat: cd into plain repo"` },
        },
        { cwd: repoDocsDir, env: { REPO_DOCS_CLI: cliStale } }
      );
      assert.equal(allowCdOther.status, 0, `expected allow for cd into plain repo, stderr=${allowCdOther.stderr}`);
    } finally {
      rmSync(repoDocsDir, { recursive: true, force: true });
      rmSync(plainDir, { recursive: true, force: true });
    }
  });

  it('precommit_gate blocks full_gate commit without fresh receipt and allows when verified', () => {
    const dir = makeTempRepo({ withRepoDocs: true });
    try {
      const cliStale = makeMockCli(
        dir,
        [
          'if "impact" in sys.argv:',
          '    print(json.dumps({"data":{"recommended_gear":"full_gate"}})); sys.exit(0)',
          'print(json.dumps({"status":"stale_receipt"})); sys.exit(5)',
        ].join('\n'),
        'mock_stale.py'
      );
      const blocked = runHook(
        'precommit_gate.py',
        { cwd: dir, tool_name: 'Bash', tool_input: { command: 'git commit -m "feat: refactor core"' } },
        { cwd: dir, env: { REPO_DOCS_CLI: cliStale } }
      );
      assert.equal(blocked.status, 2);
      assert.match(blocked.stderr, /stale_receipt/);

      const cliFresh = makeMockCli(
        dir,
        [
          'if "impact" in sys.argv:',
          '    print(json.dumps({"data":{"recommended_gear":"full_gate"}})); sys.exit(0)',
          'print(json.dumps({"status":"ok"})); sys.exit(0)',
        ].join('\n'),
        'mock_fresh.py'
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

  it('session_orient injects workflow rules, bundled CLI path, and state, while deduplicating against CLAUDE.md marker', () => {
    const dirFull = makeTempRepo({
      withRepoDocs: true,
      loopState: { loop_state: 'running', goal: 'stabilize cli', rounds_used: 1, max_rounds: 3 },
      receipt: true,
    });
    const dirHarnessOnly = makeTempRepo({
      withRepoDocs: true,
      withHarnessOnly: true,
    });
    const dirLocalCli = makeTempRepo({
      withRepoDocs: true,
      withLocalCli: true,
    });
    const claudeMdMissing = join(dirFull, 'missing-CLAUDE.md');
    const claudeMdPresent = join(dirFull, 'installed-CLAUDE.md');
    writeFileSync(claudeMdPresent, '<!-- docthin:start -->\n## Repo Docs Workflow\n<!-- docthin:end -->\n');

    try {
      // Without global CLAUDE.md marker: injects workflow + bundled CLI + state
      const resFull = runHook(
        'session_orient.py',
        { cwd: dirFull },
        { cwd: dirFull, env: { DOCTHIN_CLAUDE_MD: claudeMdMissing } }
      );
      assert.equal(resFull.status, 0);
      assert.match(resFull.stdout, /\[docthin \/ repo-docs\] Workflow:/);
      assert.match(resFull.stdout, /AGENTS\.md/);
      assert.match(resFull.stdout, /CURRENT_STATE\.md/);
      assert.ok(resFull.stdout.includes(BUNDLED_CLI), `expected bundled CLI path in stdout: ${resFull.stdout}`);
      assert.match(resFull.stdout, /stabilize cli/);
      assert.match(resFull.stdout, /repo_docs_finalize\.json/);

      // With global CLAUDE.md marker: omits workflow block to avoid duplication, keeps live state
      const resDedup = runHook(
        'session_orient.py',
        { cwd: dirFull },
        { cwd: dirFull, env: { DOCTHIN_CLAUDE_MD: claudeMdPresent } }
      );
      assert.equal(resDedup.status, 0);
      assert.doesNotMatch(resDedup.stdout, /\[docthin \/ repo-docs\] Workflow:/);
      assert.match(resDedup.stdout, /AGENTS\.md/);
      assert.match(resDedup.stdout, /stabilize cli/);

      // Without CURRENT_STATE.md (harness.yaml marker only): omits CURRENT_STATE.md mention
      const resHarness = runHook(
        'session_orient.py',
        { cwd: dirHarnessOnly },
        { cwd: dirHarnessOnly, env: { DOCTHIN_CLAUDE_MD: claudeMdMissing } }
      );
      assert.equal(resHarness.status, 0);
      assert.match(resHarness.stdout, /AGENTS\.md/);
      assert.doesNotMatch(resHarness.stdout, /CURRENT_STATE\.md/);

      // With repo-local .agents/skills/.../repo_docs.py: prefers repo-local over plugin-bundled CLI
      const resLocal = runHook(
        'session_orient.py',
        { cwd: dirLocalCli },
        { cwd: dirLocalCli, env: { DOCTHIN_CLAUDE_MD: claudeMdPresent } }
      );
      assert.equal(resLocal.status, 0);
      const expectedLocal = realpath(join(dirLocalCli, '.agents', 'skills', 'repo-docs-intelligence-bootstrap', 'scripts', 'repo_docs.py'));
      assert.ok(
        resLocal.stdout.includes(expectedLocal),
        `expected repo-local CLI path (${expectedLocal}) over bundled CLI: ${resLocal.stdout}`
      );
      assert.ok(!resLocal.stdout.includes(BUNDLED_CLI), 'should not fall back to bundled CLI when repo-local exists');
    } finally {
      rmSync(dirFull, { recursive: true, force: true });
      rmSync(dirHarnessOnly, { recursive: true, force: true });
      rmSync(dirLocalCli, { recursive: true, force: true });
    }
  });

  it('hooks/run.mjs enforces UTF-8 pipes for non-ASCII output and session_orient reflects DOCTHIN_PYTHON_CMD', () => {
    const dir = makeTempRepo({
      withRepoDocs: true,
      prefix: 'docthin-한글-',
      loopState: { loop_state: 'running', goal: '한글 루프 검증', rounds_used: 1, max_rounds: 3 },
    });
    const claudeMdMissing = join(dir, 'missing-CLAUDE.md');
    try {
      const resUtf8 = runHook(
        'session_orient.py',
        { cwd: dir },
        { cwd: dir, env: { PYTHONIOENCODING: 'cp1252', DOCTHIN_CLAUDE_MD: claudeMdMissing } }
      );
      assert.equal(resUtf8.status, 0, `expected UTF-8 pass under cp1252 parent env, stderr=${resUtf8.stderr}`);
      assert.match(resUtf8.stdout, /한글 루프 검증/);

      const pyCandidates =
        process.platform === 'win32'
          ? [
              ['py', ['-3', '-S', join(HOOKS_DIR, 'session_orient.py')]],
              ['python', ['-S', join(HOOKS_DIR, 'session_orient.py')]],
              ['python3', ['-S', join(HOOKS_DIR, 'session_orient.py')]],
            ]
          : [
              ['python3', ['-S', join(HOOKS_DIR, 'session_orient.py')]],
              ['python', ['-S', join(HOOKS_DIR, 'session_orient.py')]],
            ];
      let pyDirect = null;
      for (const [cmd, args] of pyCandidates) {
        const res = spawnSync(cmd, args, {
          input: JSON.stringify({ cwd: dir }),
          cwd: dir,
          env: {
            ...process.env,
            PYTHONUTF8: '1',
            PYTHONIOENCODING: 'utf-8',
            DOCTHIN_PYTHON_CMD: 'py -3',
            DOCTHIN_CLAUDE_MD: claudeMdMissing,
          },
          encoding: 'utf8',
          windowsHide: true,
        });
        if (!res.error && res.status === 0) {
          pyDirect = res;
          break;
        }
      }
      assert.ok(pyDirect, 'expected a working Python 3 runtime');
      assert.equal(pyDirect.status, 0, pyDirect.stderr);
      assert.match(pyDirect.stdout, /\[docthin \/ repo-docs\] CLI: py -3 -S "/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('hooks resolve nested monorepo repo-docs projects and session_orient emits --repo-root project_dir from subdirs', () => {
    const monoRoot = mkdtempSync(join(tmpdir(), 'docthin-mono-'));
    const appRoot = join(monoRoot, 'packages', 'app');
    const appSrc = join(appRoot, 'src');
    const otherPkg = join(monoRoot, 'packages', 'other');
    const claudeMdMissing = join(monoRoot, 'missing-CLAUDE.md');
    try {
      mkdirSync(join(monoRoot, '.git'), { recursive: true });
      mkdirSync(join(appRoot, 'docs'), { recursive: true });
      mkdirSync(appSrc, { recursive: true });
      mkdirSync(otherPkg, { recursive: true });
      writeFileSync(join(appRoot, 'AGENTS.md'), '# App Agents\n');
      writeFileSync(join(appRoot, 'docs', 'CURRENT_STATE.md'), '# App State\n');

      const realAppRoot = realpath(appRoot);

      // session_orient at appRoot prints `--repo-root .`
      const atRoot = runHook(
        'session_orient.py',
        { cwd: appRoot },
        { cwd: appRoot, env: { DOCTHIN_CLAUDE_MD: claudeMdMissing } }
      );
      assert.equal(atRoot.status, 0, atRoot.stderr);
      assert.match(atRoot.stdout, /--repo-root \. <command>/);

      // session_orient from packages/app/src resolves to packages/app and prints `--repo-root "<appRoot>"`
      const inSubdir = runHook(
        'session_orient.py',
        { cwd: appSrc },
        { cwd: appSrc, env: { DOCTHIN_CLAUDE_MD: claudeMdMissing } }
      );
      assert.equal(inSubdir.status, 0, inSubdir.stderr);
      assert.ok(
        inSubdir.stdout.includes(`--repo-root "${realAppRoot}" <command>`),
        `expected resolved project_dir in CLI command: ${inSubdir.stdout}`
      );

      // session_orient in unmanaged sibling packages/other exits 0 silently
      const inOther = runHook(
        'session_orient.py',
        { cwd: otherPkg },
        { cwd: otherPkg, env: { DOCTHIN_CLAUDE_MD: claudeMdMissing } }
      );
      assert.equal(inOther.status, 0, inOther.stderr);
      assert.equal(inOther.stdout.trim(), '');

      // precommit_gate blocks git -C packages/app and packages/app/src commits, while allowing packages/other
      const cliStale = makeMockCli(
        monoRoot,
        [
          'if "impact" in sys.argv:',
          '    print(json.dumps({"data":{"recommended_gear":"full_gate"}})); sys.exit(0)',
          'print(json.dumps({"status":"stale_receipt"})); sys.exit(5)',
        ].join('\n')
      );
      for (const command of [
        'git -C packages/app commit -m "feat: app"',
        'git -C packages/app/src commit -m "feat: app subdir"',
        'cd packages/app && git commit -m "feat: cd app"',
        'cd packages/app && git -C src commit -m "feat: cd app + -C"',
      ]) {
        const blocked = runHook(
          'precommit_gate.py',
          { cwd: monoRoot, tool_name: 'Bash', tool_input: { command } },
          { cwd: monoRoot, env: { REPO_DOCS_CLI: cliStale } }
        );
        assert.equal(blocked.status, 2, `expected block for monorepo app commit: ${command}`);
        assert.match(blocked.stderr, /stale_receipt/);
      }

      for (const command of [
        'git -C packages/other commit -m "feat: other"',
        'cd packages/other && git commit -m "feat: cd other"',
      ]) {
        const allowOther = runHook(
          'precommit_gate.py',
          { cwd: monoRoot, tool_name: 'Bash', tool_input: { command } },
          { cwd: monoRoot, env: { REPO_DOCS_CLI: cliStale } }
        );
        assert.equal(allowOther.status, 0, `expected allow for unmanaged sibling package (${command}), stderr=${allowOther.stderr}`);
      }
    } finally {
      rmSync(monoRoot, { recursive: true, force: true });
    }
  });
});
