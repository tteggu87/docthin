import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const realpath = realpathSync.native || realpathSync;
const HOOKS_DIR = resolve('hooks');
const RUNNER = join(HOOKS_DIR, 'run.mjs');
const BUNDLED_CLI = realpath(resolve('skills', 'repo-docs-intelligence-bootstrap', 'scripts', 'repo_docs.py'));
const BUNDLED_BOOTSTRAP = realpath(resolve('skills', 'repo-docs-intelligence-bootstrap', 'scripts', 'bootstrap_repo_docs.py'));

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
  if (!Object.prototype.hasOwnProperty.call(env, 'CLAUDE_PLUGIN_ROOT')) {
    delete mergedEnv.CLAUDE_PLUGIN_ROOT;
  }
  return spawnSync(process.execPath, [RUNNER, join(HOOKS_DIR, scriptName)], {
    input: JSON.stringify(payload),
    cwd,
    env: mergedEnv,
    encoding: 'utf8',
    windowsHide: true,
  });
}

function resolvePython3() {
  const utf8Env = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
  const candidates =
    process.platform === 'win32'
      ? [
          ['py', ['-3']],
          ['python', []],
          ['python3', []],
        ]
      : [
          ['python3', []],
          ['python', []],
        ];
  for (const [cmd, prefixArgs] of candidates) {
    const probe = spawnSync(
      cmd,
      [...prefixArgs, '-S', '-c', 'import sys; sys.exit(0 if sys.version_info[0] >= 3 else 1)'],
      { encoding: 'utf8', windowsHide: true, env: utf8Env }
    );
    if (!probe.error && probe.status === 0) {
      return { cmd, prefixArgs, env: utf8Env };
    }
  }
  return null;
}

function runGit(cwd, args) {
  const res = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  assert.equal(res.error, undefined, `git failed to spawn: ${res.error}`);
  assert.equal(res.status, 0, `git ${args.join(' ')} failed (exit ${res.status}):\nstdout=${res.stdout}\nstderr=${res.stderr}`);
  return res;
}

function runBundledScript(py, scriptPath, cwd, args) {
  return spawnSync(py.cmd, [...py.prefixArgs, '-S', scriptPath, ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    env: py.env,
  });
}

function initBootstrappedGitRepo(py) {
  const repoDir = mkdtempSync(join(tmpdir(), 'docthin-e2e-'));
  try {
    runGit(repoDir, ['init']);
    runGit(repoDir, ['config', 'user.name', 'docthin-e2e']);
    runGit(repoDir, ['config', 'user.email', 'docthin-e2e@example.com']);
    runGit(repoDir, ['config', 'core.autocrlf', 'false']);
    runGit(repoDir, ['config', 'commit.gpgsign', 'false']);

    mkdirSync(join(repoDir, 'src'), { recursive: true });
    writeFileSync(join(repoDir, 'src', 'app.py'), 'def greet():\n    return "hello"\n', 'utf8');
    runGit(repoDir, ['add', '-A']);
    runGit(repoDir, ['commit', '-m', 'chore: initial baseline']);

    const boot = runBundledScript(py, BUNDLED_BOOTSTRAP, repoDir, [
      '--repo-root',
      repoDir,
      '--profile',
      'full',
      '--retrieval',
      'off',
      '--intelligence',
      'on',
    ]);
    assert.equal(boot.status, 0, `bootstrap_repo_docs.py failed:\nstdout=${boot.stdout}\nstderr=${boot.stderr}`);

    // Keep state/ untracked & gitignored so finalize receipts persist cleanly across commits.
    const gitignorePath = join(repoDir, '.gitignore');
    const existingIgnore = existsSync(gitignorePath) ? readFileSync(gitignorePath, 'utf8') : '';
    if (!existingIgnore.split(/\r?\n/).includes('state/')) {
      writeFileSync(gitignorePath, `${existingIgnore}${existingIgnore && !existingIgnore.endsWith('\n') ? '\n' : ''}state/\n`, 'utf8');
    }

    runGit(repoDir, ['add', '-A']);
    runGit(repoDir, ['commit', '-m', 'docs: bootstrap repo-docs baseline']);
    return repoDir;
  } catch (err) {
    rmSync(repoDir, { recursive: true, force: true });
    throw err;
  }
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
      assert.match(
        resFull.stdout,
        /Upstream handoff mapping \(for unpatched Paperthin skills\): `ssotize` -> `repo_docs\.py drift`, `dedash`\/`dedot` -> inline editing, `paperthin:scopechk` -> local `scopechk`\./
      );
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

  it('precommit_gate allows fast_path commits with a leftover finalize receipt, while still blocking full_gate and running/stuck loops', () => {
    const dir = makeTempRepo({ withRepoDocs: true, receipt: true });
    const dirRunning = makeTempRepo({
      withRepoDocs: true,
      receipt: true,
      loopState: { loop_state: 'running', goal: 'active loop' },
    });
    const dirStuck = makeTempRepo({
      withRepoDocs: true,
      receipt: true,
      loopState: { loop_state: 'stuck', goal: 'stuck loop' },
    });
    try {
      const cliFastWithStaleReceipt = makeMockCli(
        dir,
        [
          'if "impact" in sys.argv:',
          '    print(json.dumps({"data":{"recommended_gear":"fast_path"}})); sys.exit(0)',
          'print(json.dumps({"status":"stale_receipt"})); sys.exit(5)',
        ].join('\n'),
        'mock_fast_stale.py'
      );
      const fastAllowed = runHook(
        'precommit_gate.py',
        { cwd: dir, tool_name: 'Bash', tool_input: { command: 'git commit -m "fix: isolated tweak"' } },
        { cwd: dir, env: { REPO_DOCS_CLI: cliFastWithStaleReceipt } }
      );
      assert.equal(fastAllowed.status, 0, `expected fast_path pass despite leftover receipt, stderr=${fastAllowed.stderr}`);

      const cliFullStale = makeMockCli(
        dir,
        [
          'if "impact" in sys.argv:',
          '    print(json.dumps({"data":{"recommended_gear":"full_gate"}})); sys.exit(0)',
          'print(json.dumps({"status":"stale_receipt"})); sys.exit(5)',
        ].join('\n'),
        'mock_full_stale.py'
      );
      const fullBlocked = runHook(
        'precommit_gate.py',
        { cwd: dir, tool_name: 'Bash', tool_input: { command: 'git commit -m "feat: contract change"' } },
        { cwd: dir, env: { REPO_DOCS_CLI: cliFullStale } }
      );
      assert.equal(fullBlocked.status, 2);
      assert.match(fullBlocked.stderr, /stale_receipt/);

      for (const [loopDir, expectedState] of [
        [dirRunning, 'running'],
        [dirStuck, 'stuck'],
      ]) {
        const loopBlocked = runHook(
          'precommit_gate.py',
          { cwd: loopDir, tool_name: 'Bash', tool_input: { command: 'git commit -m "fix: tiny edit"' } },
          { cwd: loopDir, env: { REPO_DOCS_CLI: cliFastWithStaleReceipt } }
        );
        assert.equal(loopBlocked.status, 2, `expected block when loop is ${expectedState}`);
        assert.match(loopBlocked.stderr, new RegExp(expectedState));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(dirRunning, { recursive: true, force: true });
      rmSync(dirStuck, { recursive: true, force: true });
    }
  });

  it('session_orient prints receipt metadata safely and falls back on malformed or non-dict receipt JSON', () => {
    const dirMeta = makeTempRepo({ withRepoDocs: true, receipt: true });
    const dirMalformed = makeTempRepo({ withRepoDocs: true, receipt: true });
    const dirNonDict = makeTempRepo({ withRepoDocs: true, receipt: true });
    const claudeMdMissing = join(dirMeta, 'missing-CLAUDE.md');
    try {
      writeFileSync(
        join(dirMeta, 'state', 'repo_docs_finalize.json'),
        JSON.stringify({
          version: 1,
          status: 'passed',
          finalized_at: '2026-12-30T10:00:00+00:00',
          changed_files: ['docs/CURRENT_STATE.md', 'src/app.py'],
        })
      );
      writeFileSync(join(dirMalformed, 'state', 'repo_docs_finalize.json'), '{not-valid-json');
      writeFileSync(join(dirNonDict, 'state', 'repo_docs_finalize.json'), '["not", "a", "dict"]');

      const resMeta = runHook(
        'session_orient.py',
        { cwd: dirMeta },
        { cwd: dirMeta, env: { DOCTHIN_CLAUDE_MD: claudeMdMissing } }
      );
      assert.equal(resMeta.status, 0, resMeta.stderr);
      assert.match(
        resMeta.stdout,
        /state\/repo_docs_finalize\.json \(finalized_at=2026-12-30T10:00:00\+00:00, files=2; verify with `repo_docs\.py gate --verify-finalized` before Full-path commits\)\./
      );

      for (const badDir of [dirMalformed, dirNonDict]) {
        const resFallback = runHook(
          'session_orient.py',
          { cwd: badDir },
          { cwd: badDir, env: { DOCTHIN_CLAUDE_MD: claudeMdMissing } }
        );
        assert.equal(resFallback.status, 0, resFallback.stderr);
        assert.match(
          resFallback.stdout,
          /state\/repo_docs_finalize\.json \(verify with `repo_docs\.py gate --verify-finalized` before Full-path commits\)\./
        );
      }
    } finally {
      rmSync(dirMeta, { recursive: true, force: true });
      rmSync(dirMalformed, { recursive: true, force: true });
      rmSync(dirNonDict, { recursive: true, force: true });
    }
  });
});

describe('docthin real-CLI E2E hook integration', () => {
  it('precommit_gate works end-to-end with real bundled repo_docs.py across fast_path, full_gate finalize, and post-commit leftover receipt', () => {
    const py = resolvePython3();
    assert.ok(py, 'expected a working Python 3 runtime for real-CLI E2E tests');
    const repoDir = initBootstrappedGitRepo(py);
    try {
      // Case A: single isolated non-entrypoint source edit -> fast_path -> allowed (exit 0)
      writeFileSync(join(repoDir, 'src', 'helper.py'), 'def add(a, b):\n    return a + b\n', 'utf8');
      const caseA = runHook(
        'precommit_gate.py',
        { cwd: repoDir, tool_name: 'Bash', tool_input: { command: 'git commit -m "feat: add helper"' } },
        { cwd: repoDir }
      );
      assert.equal(caseA.status, 0, `Case A expected fast_path pass, stderr=${caseA.stderr}`);

      // Commit Case A so Case B starts from a clean working tree
      runGit(repoDir, ['add', '-A']);
      runGit(repoDir, ['commit', '-m', 'feat: add helper']);

      // Case B: edit canonical surface (docs/CURRENT_STATE.md) -> full_gate -> blocked (exit 2)
      const currentStatePath = join(repoDir, 'docs', 'CURRENT_STATE.md');
      const currentState = readFileSync(currentStatePath, 'utf8');
      const finalizedCurrentState = `${currentState}\n- E2E smoke update: verified hook integration.\n`;
      writeFileSync(currentStatePath, finalizedCurrentState, 'utf8');
      const caseBBlocked = runHook(
        'precommit_gate.py',
        { cwd: repoDir, tool_name: 'Bash', tool_input: { command: 'git commit -m "docs: update current state"' } },
        { cwd: repoDir }
      );
      assert.equal(caseBBlocked.status, 2, `Case B expected full_gate block, stdout=${caseBBlocked.stdout}, stderr=${caseBBlocked.stderr}`);
      assert.match(caseBBlocked.stderr, /Full-path repo-docs change requires a fresh finalize receipt/);

      // Update wiki/_meta/log.md and docs/IMPACT_SUMMARY.md, then run real `repo_docs.py gate --finalize`
      const wikiLogPath = join(repoDir, 'wiki', '_meta', 'log.md');
      const wikiLog = readFileSync(wikiLogPath, 'utf8');
      writeFileSync(
        wikiLogPath,
        `${wikiLog}\n## [2026-12-30] update | E2E smoke test\n\n- Updated \`docs/CURRENT_STATE.md\` during real-CLI E2E hook verification.\n`,
        'utf8'
      );

      const impactPath = join(repoDir, 'docs', 'IMPACT_SUMMARY.md');
      writeFileSync(
        impactPath,
        [
          '---',
          'status: Active',
          'source_of_truth: No',
          'last_updated: 2026-12-30',
          'superseded_by: N/A',
          '---',
          '',
          '# Impact Summary',
          '',
          '## Changed',
          '',
          '- `docs/CURRENT_STATE.md`: recorded E2E smoke update.',
          '- `docs/IMPACT_SUMMARY.md`: recorded full-path impact summary for finalization.',
          '- `wiki/_meta/log.md`: appended E2E verification log entry.',
          '',
          '## Checked Not Changed',
          '',
          '- `src/app.py` and `src/helper.py`: inspected and left unchanged for this docs-only update.',
          '',
          '## Remaining Legacy',
          '',
          '- None.',
          '',
          '## Remaining Drift',
          '',
          '- None.',
          '',
          '## New Terms Or Contracts',
          '',
          '- None.',
          '',
          '## Validator Summary',
          '',
          '- Command: `repo_docs.py gate --finalize`; expected exit 0 with receipt at `state/repo_docs_finalize.json`.',
          '',
        ].join('\n'),
        'utf8'
      );
      const finalizeRes = runBundledScript(py, BUNDLED_CLI, repoDir, [
        '--repo-root',
        repoDir,
        '--compact',
        'gate',
        '--finalize',
      ]);
      assert.equal(
        finalizeRes.status,
        0,
        `real repo_docs.py gate --finalize failed (exit ${finalizeRes.status}):\nstdout=${finalizeRes.stdout}\nstderr=${finalizeRes.stderr}`
      );
      const receiptPath = join(repoDir, 'state', 'repo_docs_finalize.json');
      assert.equal(existsSync(receiptPath), true, 'expected state/repo_docs_finalize.json to be created');

      // Verify session_orient surfaces real receipt metadata (finalized_at + files=3)
      const orientWithReceipt = runHook(
        'session_orient.py',
        { cwd: repoDir },
        { cwd: repoDir, env: { DOCTHIN_CLAUDE_MD: join(repoDir, 'missing-CLAUDE.md') } }
      );
      assert.equal(orientWithReceipt.status, 0, orientWithReceipt.stderr);
      assert.match(orientWithReceipt.stdout, /state\/repo_docs_finalize\.json \(finalized_at=[^,]+, files=3;/);

      const caseBAllowed = runHook(
        'precommit_gate.py',
        { cwd: repoDir, tool_name: 'Bash', tool_input: { command: 'git commit -m "docs: update current state"' } },
        { cwd: repoDir }
      );
      assert.equal(caseBAllowed.status, 0, `Case B expected pass after finalize, stderr=${caseBAllowed.stderr}`);

      // Mutate an already-finalized canonical file -> real exit 5 (stale_receipt) and precommit_gate blocks (exit 2).
      writeFileSync(currentStatePath, `${finalizedCurrentState}- Unfinalized follow-up edit.\n`, 'utf8');
      const staleReceiptCheck = runBundledScript(py, BUNDLED_CLI, repoDir, [
        '--repo-root',
        repoDir,
        '--compact',
        'gate',
        '--verify-finalized',
      ]);
      assert.equal(
        staleReceiptCheck.status,
        5,
        `expected stale receipt verification to exit 5 (stale_receipt), got exit=${staleReceiptCheck.status}, stdout=${staleReceiptCheck.stdout}, stderr=${staleReceiptCheck.stderr}`
      );
      assert.equal(JSON.parse(staleReceiptCheck.stdout).status, 'stale_receipt');
      const caseBStaleBlocked = runHook(
        'precommit_gate.py',
        { cwd: repoDir, tool_name: 'Bash', tool_input: { command: 'git commit -m "docs: unfinalized edit"' } },
        { cwd: repoDir }
      );
      assert.equal(caseBStaleBlocked.status, 2, `Case B expected block on stale full_gate receipt, stderr=${caseBStaleBlocked.stderr}`);
      assert.match(caseBStaleBlocked.stderr, /stale_receipt/);
      writeFileSync(currentStatePath, finalizedCurrentState, 'utf8');

      // Case C: commit Full-path changes (leaving state/repo_docs_finalize.json on disk), then make a fast_path edit -> allowed (exit 0)
      runGit(repoDir, ['add', '-A']);
      runGit(repoDir, ['commit', '-m', 'docs: update current state']);
      assert.equal(existsSync(receiptPath), true, 'expected leftover receipt on disk after commit');

      writeFileSync(join(repoDir, 'src', 'helper.py'), 'def add(a, b):\n    return a + b + 0\n', 'utf8');
      const staleCheck = runBundledScript(py, BUNDLED_CLI, repoDir, [
        '--repo-root',
        repoDir,
        '--compact',
        'gate',
        '--verify-finalized',
      ]);
      // On a fast_path-only edit with no canonical doc update, validator blockers fire before fingerprint verification -> exit 4 (gate_blocked).
      assert.equal(
        staleCheck.status,
        4,
        `expected leftover receipt verification on fast_path edit to exit 4 (gate_blocked), got exit=${staleCheck.status}, stdout=${staleCheck.stdout}, stderr=${staleCheck.stderr}`
      );
      const stalePayload = JSON.parse(staleCheck.stdout);
      assert.equal(stalePayload.status, 'gate_blocked');
      const blockerCodes = (stalePayload.data?.blockers || []).map((b) => b.code);
      assert.ok(blockerCodes.includes('finalize.drift.docs_sync_missing'), `missing docs_sync_missing blocker: ${blockerCodes}`);
      assert.ok(
        blockerCodes.includes('finalize.impact_summary_changed_files_missing'),
        `missing impact_summary_changed_files_missing blocker: ${blockerCodes}`
      );

      const caseC = runHook(
        'precommit_gate.py',
        { cwd: repoDir, tool_name: 'Bash', tool_input: { command: 'git commit -m "fix: tweak helper"' } },
        { cwd: repoDir }
      );
      assert.equal(caseC.status, 0, `Case C expected fast_path pass despite leftover receipt, stderr=${caseC.stderr}`);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it('stop_loop_gate and precommit_gate work end-to-end with real harness.yaml and repo_docs.py loop start/step', () => {
    const py = resolvePython3();
    assert.ok(py, 'expected a working Python 3 runtime for real-CLI E2E tests');
    const repoDir = initBootstrappedGitRepo(py);
    try {
      const policiesDir = join(repoDir, 'intelligence', 'policies');
      mkdirSync(policiesDir, { recursive: true });
      const harnessPath = join(policiesDir, 'harness.yaml');
      const checkScriptPath = join(repoDir, 'src', 'e2e_check.py');
      const writeCheckExit = (exitCode) => {
        writeFileSync(checkScriptPath, `import sys\nsys.exit(${exitCode})\n`, 'utf8');
      };

      writeFileSync(
        harnessPath,
        [
          'metadata:',
          '  status: Active',
          '  purpose: Deterministic E2E hook verification checks.',
          '',
          'fast_checks:',
          '  - name: e2e deterministic check',
          '    cmd: "{python} src/e2e_check.py"',
          '    timeout_seconds: 30',
          '    required: true',
          '',
        ].join('\n'),
        'utf8'
      );

      writeCheckExit(1);

      const startRes = runBundledScript(py, BUNDLED_CLI, repoDir, [
        '--repo-root',
        repoDir,
        '--compact',
        'loop',
        'start',
        '--goal',
        'e2e hook check',
        '--max-rounds',
        '2',
      ]);
      assert.equal(
        startRes.status,
        0,
        `real repo_docs.py loop start failed (exit ${startRes.status}):\nstdout=${startRes.stdout}\nstderr=${startRes.stderr}`
      );

      // While loop is running, precommit_gate must block commits (exit 2).
      const blockedCommit = runHook(
        'precommit_gate.py',
        { cwd: repoDir, tool_name: 'Bash', tool_input: { command: 'git commit -m "feat: mid-loop"' } },
        { cwd: repoDir }
      );
      assert.equal(blockedCommit.status, 2, `expected precommit block while loop running, stderr=${blockedCommit.stderr}`);
      assert.match(blockedCommit.stderr, /running/);

      // While harness check fails, stop_loop_gate must emit decision: "block" with a retry reason.
      const stopBlocked = runHook('stop_loop_gate.py', { cwd: repoDir }, { cwd: repoDir });
      assert.equal(stopBlocked.status, 0, `expected stop_loop_gate exit 0, stderr=${stopBlocked.stderr}`);
      const outBlocked = JSON.parse(stopBlocked.stdout);
      assert.equal(outBlocked.decision, 'block', `expected decision=block, got: ${stopBlocked.stdout}`);
      assert.ok(typeof outBlocked.reason === 'string' && outBlocked.reason.trim().length > 0);

      // Fix the harness check to exit 0, then stop_loop_gate must report ready_to_finalize.
      writeCheckExit(0);
      const stopReady = runHook('stop_loop_gate.py', { cwd: repoDir }, { cwd: repoDir });
      assert.equal(stopReady.status, 0, `expected stop_loop_gate exit 0 on pass, stderr=${stopReady.stderr}`);
      const outReady = JSON.parse(stopReady.stdout);
      assert.equal(outReady.decision, undefined, `expected no block decision on pass, got: ${stopReady.stdout}`);
      assert.match(outReady.systemMessage, /ready_to_finalize/);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });
});
