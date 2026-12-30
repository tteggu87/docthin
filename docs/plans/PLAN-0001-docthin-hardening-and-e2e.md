---
title: docthin Hook Hardening, Real-CLI E2E Verification, and Handoff Alignment
type: implementation-plan
plan_id: PLAN-0001
status: completed
last_updated: 2026-12-30
decision_refs: []
evidence_refs: []
---

# PLAN-0001: docthin Hook Hardening, Real-CLI E2E Verification, and Handoff Alignment

## Outcome

Close the four operational gaps identified during the full repository audit of `docthin` while preserving all invariants in [AGENTS.md](../../AGENTS.md):

1. `fast_path` git commits are never falsely blocked by a leftover `state/repo_docs_finalize.json` receipt from an earlier committed Full-path session.
2. Bundled `repo_docs.py` contract compatibility (JSON envelope schema, `recommended_gear`, `loop step` exit codes `0`/`4`/`6`, and `gate --finalize` / `--verify-finalized`) is continuously verified against the real bundled CLI in `npm test`, not only mocked stubs.
3. Cross-repository sessions using `docthin` receive an explicit one-line mapping for residual upstream handoff mentions (`ssotize`, `dedash`, `dedot`, `paperthin:scopechk`) without hand-patching the 16 upstream Paperthin skills.
4. Minor documentation wording drift in [README.en.md](../../README.en.md) is aligned with actual plugin contents, and the final diff passes independent review (`codex_debate`) plus `npm run check && npm test` on both POSIX and Windows CI assumptions.

> Note: This plan coordinates work; it is not proof of implementation and does not replace an ADR.

## Scope

- [hooks/precommit_gate.py](../../hooks/precommit_gate.py): Fix `fast_path` leftover-receipt false block in `_check_project_commit_gate()`.
- [hooks/session_orient.py](../../hooks/session_orient.py):
  - Make `state/repo_docs_finalize.json` status reporting context-aware (show `finalized_at` / changed file count and clarify Full-path scope).
  - Add one-line upstream handoff mapping (`ssotize` -> `repo_docs.py drift`, `dedash`/`dedot` -> inline editing, `paperthin:scopechk` -> local `scopechk`) to `WORKFLOW_LINES`.
- [scripts/install-global-instructions.mjs](../../scripts/install-global-instructions.mjs): Keep `WORKFLOW_BLOCK` synchronized with `hooks/session_orient.py` (including the one-line upstream handoff mapping).
- [hooks/hooks.test.mjs](../../hooks/hooks.test.mjs):
  - Add regression tests for `fast_path` commits with stale leftover `state/repo_docs_finalize.json` and for updated `session_orient.py` receipt/mapping output.
  - Add a real-CLI E2E test suite bootstrapping a temporary Git repo with [bootstrap_repo_docs.py](../../skills/repo-docs-intelligence-bootstrap/scripts/bootstrap_repo_docs.py) and invoking hooks against the real bundled [repo_docs.py](../../skills/repo-docs-intelligence-bootstrap/scripts/repo_docs.py).
- [scripts/scripts.test.mjs](../../scripts/scripts.test.mjs): Update/add assertions for synchronized `WORKFLOW_BLOCK` content if needed.
- [README.en.md](../../README.en.md) and [README.md](../../README.md): Clarify `agents/openai.yaml` applies to the 20 Paperthin-derived skills (excluding the bundled `repo-docs-intelligence-bootstrap` skill) and update the documented bundled test count (`103` -> final passing count) in both files.
- Plan closeout: Update this plan (`status: completed`, remove `## Current Next Action`) and [docs/plans/README.md](./README.md) after verification passes.

## Non-Goals

- Do **not** hand-edit any file inside [skills/repo-docs-intelligence-bootstrap/](../../skills/repo-docs-intelligence-bootstrap/) (SSOT is `tteggu87/DocTology`, enforced by `UPSTREAM.json` `tree_sha256` check in [scripts/check.mjs](../../scripts/check.mjs)).
- Do **not** hand-patch the 16 unpatched upstream Paperthin skills (`debloat`, `demock`, `re0-style`, `factchk`, etc.) per [AGENTS.md](../../AGENTS.md) Rule 2.
- Do **not** bootstrap full `repo-docs` markers (`docs/CURRENT_STATE.md`, `intelligence/policies/harness.yaml`, `docs/repo-map/`) inside `docthin` itself unless explicitly requested, so `docthin` stays lightweight and zero-noise.
- Do **not** introduce third-party npm or Python runtime dependencies (keep Node.js 20+ and Python 3 stdlib only).

## Stages

### Stage 1: Fix `precommit_gate.py` Leftover Receipt Bug & Refine `session_orient.py` Receipt Output

- **Owner:** Implementing agent
- **Target files:**
  - [hooks/precommit_gate.py](../../hooks/precommit_gate.py) (lines 375-428)
  - [hooks/session_orient.py](../../hooks/session_orient.py) (lines 59-64)
  - [hooks/hooks.test.mjs](../../hooks/hooks.test.mjs)
- **Implementation details:**
  1. In `hooks/precommit_gate.py:_check_project_commit_gate()`:
     - Keep the active loop guard (`loop_state in ("running", "stuck")`) unchanged — commits during an active or stuck loop must still be blocked unless `wip:` / `[skip-gate]`.
     - After running `repo_docs.py impact`, change lines 406-409 from:
       ```python
       receipt_exists = (project_dir / "state" / "repo_docs_finalize.json").is_file()
       if not gear.startswith("full") and not receipt_exists:
           return 0
       ```
       to:
       ```python
       if not gear.startswith("full"):
           return 0
       ```
       This aligns behavior with the file docstring ("enforces fresh finalize receipt on Full-path git commits"), [README.md](../../README.md), and the `repo-docs` Fast-path contract ("Skip scaffolding and receipts"). Note that removing `and not receipt_exists` introduces zero Full-path regression: if a Full-path change was finalized and later edited before committing, the uncommitted Full-path files remain in the working tree so `impact` still returns `full_gate` and `gate --verify-finalized` is still enforced.
  2. In `hooks/session_orient.py:main()`:
     - Read `state/repo_docs_finalize.json` via `_locate.read_json_file(receipt_path)`.
     - If valid JSON dict, include concise metadata (`finalized_at` and `len(changed_files)` when present) and phrase the guidance conditionally for Full-path commits (e.g., `Finalize receipt present at state/repo_docs_finalize.json (finalized_at=..., files=N; verify with \`repo_docs.py gate --verify-finalized\` before Full-path commits)`).
     - If the file exists but is unreadable/non-dict JSON, fall back gracefully to the existing generic notice (fail-open, never crash).
  3. In `hooks/hooks.test.mjs`:
     - Add a regression test confirming `precommit_gate.py` returns `0` for a `fast_path` commit even when `state/repo_docs_finalize.json` exists on disk and `gate --verify-finalized` would return `stale_receipt (5)`.
     - Confirm `precommit_gate.py` still returns `2` when `recommended_gear` is `full_gate` with a stale receipt, and still returns `2` when `loop_state` is `running` or `stuck` even on a `fast_path` change.
     - Add assertions covering `session_orient.py` with both metadata-rich and malformed `repo_docs_finalize.json`.
- **Acceptance condition:** New regression tests fail before the edit (or clearly assert the previously broken case) and pass after; `npm run check && npm test` exits 0.
- **Stop / rollback condition:** If any existing test in `hooks/hooks.test.mjs` assumed `fast_path` + `receipt_exists` should block, inspect that test intent before changing it; do not silently weaken unrelated assertions.

### Stage 2: Add Real Bundled `repo_docs.py` E2E Smoke Tests

- **Owner:** Implementing agent
- **Target files:**
  - [hooks/hooks.test.mjs](../../hooks/hooks.test.mjs)
- **Implementation details:**
  1. Reuse `BUNDLED_CLI` (`skills/repo-docs-intelligence-bootstrap/scripts/repo_docs.py`) and resolve `BUNDLED_BOOTSTRAP` (`skills/repo-docs-intelligence-bootstrap/scripts/bootstrap_repo_docs.py`).
  2. Create a helper to initialize a disposable temporary Git repo (`git init`, local `user.name` / `user.email`, `core.autocrlf false`, initial baseline commit) and run `bootstrap_repo_docs.py --repo-root <dir> --profile full --retrieval off --intelligence on` via the discovered Python 3 runtime (or skip cleanly only if `git` is unavailable, though `git` is standard in dev/CI). Commit the bootstrapped baseline so working tree starts clean.
  3. Verify **real** hook-to-CLI integration (without `REPO_DOCS_CLI` mock overrides, using `hooks/run.mjs` end-to-end):
     - **Case A (Fast path):** Add/edit a single isolated non-entrypoint source file (e.g., `src/helper.py`) -> run `precommit_gate.py` -> assert exit `0`.
     - **Case B (Full gate blocked -> finalized -> allowed):** Edit a canonical surface (e.g., `docs/CURRENT_STATE.md`) -> run `precommit_gate.py` -> assert exit `2` (blocked because receipt is missing). Then update `docs/IMPACT_SUMMARY.md` with the changed paths, run real `repo_docs.py gate --finalize` (verify exit `0` and `state/repo_docs_finalize.json` written) -> run `precommit_gate.py` -> assert exit `0`.
     - **Case C (Post-commit leftover receipt on Fast path):** Run `git add` + `git commit` for the finalized Full-path change (leaving `state/repo_docs_finalize.json` on disk in gitignored/untracked `state/`). Make a new single-file `fast_path` edit -> run `precommit_gate.py` -> assert exit `0` (end-to-end proof of Stage 1 against real `repo_docs.py`).
     - **Case D (`stop_loop_gate.py` with real `repo_docs.py loop`):**
       - Configure a minimal `intelligence/policies/harness.yaml` fast/full check (e.g., a tiny Python one-liner using `{python} -c "import sys; sys.exit(1)"` to force a deterministic blocker, then flip to `sys.exit(0)`).
       - Run real `repo_docs.py loop start --goal "e2e hook check" --max-rounds 2`.
       - Invoke `precommit_gate.py` -> assert exit `2` (blocked while `running`).
       - Invoke `stop_loop_gate.py` while check fails -> assert exit `0` with stdout JSON `{"decision": "block", "reason": ...}` (confirms real exit code `4` + `continuation.content` contract).
       - Fix the harness check to pass -> invoke `stop_loop_gate.py` -> assert exit `0` with stdout JSON `systemMessage` containing `ready_to_finalize` (confirms real exit code `0` + `data.loop_state` contract).
  4. Always clean up temp directories in `finally` blocks, avoid hardcoded `/tmp` assumptions, and keep Windows compatibility in mind (`windowsHide: true`, LF/CRLF safe paths, no POSIX-only shell commands inside harness `cmd`).
- **Acceptance condition:** All real-CLI E2E tests pass reliably in under 10 seconds total, with zero mock CLI overrides, and pass under Windows-compatible commands.
- **Stop / rollback condition:** If real `bootstrap_repo_docs.py` or `gate --finalize` requires extra minimal fields in `docs/IMPACT_SUMMARY.md` or `wiki/_meta/log.md` to clear validator errors, inspect the exact validator output from `repo_docs.py gate --finalize` and populate those fixture fields cleanly (never edit bundled `repo-docs` scripts to make the test pass).

### Stage 3: Synchronize Upstream Handoff Mapping & Fix Minor Documentation Drift

- **Owner:** Implementing agent
- **Target files:**
  - [hooks/session_orient.py](../../hooks/session_orient.py)
  - [scripts/install-global-instructions.mjs](../../scripts/install-global-instructions.mjs)
  - [hooks/hooks.test.mjs](../../hooks/hooks.test.mjs)
  - [scripts/scripts.test.mjs](../../scripts/scripts.test.mjs)
  - [README.en.md](../../README.en.md) (check [README.md](../../README.md) for parity)
- **Implementation details:**
  1. Append one concise mapping line to both `WORKFLOW_LINES` in `hooks/session_orient.py` and `WORKFLOW_BLOCK` in `scripts/install-global-instructions.mjs`:
     - `- Upstream handoff mapping (for unpatched Paperthin skills): \`ssotize\` -> \`repo_docs.py drift\`, \`dedash\`/\`dedot\` -> inline editing, \`paperthin:scopechk\` -> local \`scopechk\`.`
  2. Check `hooks/hooks.test.mjs` and `scripts/scripts.test.mjs` to ensure the new line is asserted and `applyBlock` install/update/uninstall idempotency tests remain green.
  3. Update [README.en.md](../../README.en.md) line 87 so it accurately notes `agents/openai.yaml` is synced for the 20 Paperthin-derived skills (while `repo-docs-intelligence-bootstrap` uses `SKILL.md`), and update the documented bundled test counts in [README.md](../../README.md) (line 200) and [README.en.md](../../README.en.md) (line 118) to match the final `npm test` count. Double-check both READMEs to ensure `precommit_gate.py` and `session_orient.py` descriptions stay aligned.
- **Acceptance condition:** `hooks/session_orient.py` and `scripts/install-global-instructions.mjs` emit consistent workflow guidance; `README.en.md` and `README.md` accurately describe `agents/openai.yaml` coverage; `npm run check && npm test` passes.

### Stage 4: Independent Codex Cross-Review, Final Verification & Plan Closeout

- **Owner:** Implementing agent (+ read-only `codex_debate` reviewer)
- **Target files:** Full diff across `hooks/`, `scripts/`, `README*.md`, `docs/plans/`
- **Implementation details:**
  1. Run `codex_debate` (read-only, `include_git_diff: true`) over `hooks/precommit_gate.py`, `hooks/session_orient.py`, `hooks/stop_loop_gate.py`, `hooks/run.mjs`, `hooks/_locate.py`, `hooks/hooks.test.mjs`, `scripts/install-global-instructions.mjs`, and `scripts/check.mjs` to audit:
     - Windows vs macOS/Linux path/shell/CRLF edge cases
     - Fail-open safety and loop termination guarantees
     - Real-CLI E2E test determinism and cleanup
  2. Address any valid findings from Codex review and re-run verification.
  3. Run final checks:
     - `npm run check`
     - `npm test`
     - `git status` and `git diff --stat` (confirm zero unintended modifications inside `skills/repo-docs-intelligence-bootstrap/` or the 16 unpatched Paperthin skills).
  4. Close out this plan:
     - Update frontmatter in [PLAN-0001-docthin-hardening-and-e2e.md](./PLAN-0001-docthin-hardening-and-e2e.md) to `status: completed` and refresh `last_updated`.
     - Remove or relabel `## Current Next Action` (per `repo-docs` plan lifecycle rule: completed plans must not carry an active next action).
     - Record exact verification commands, test counts, and results under `## Verification`.
     - Move the link in [docs/plans/README.md](./README.md) from `## Active Plans` to `## Completed Or Superseded Plans`.

## Verification

Completed checks (2026-12-30):

- [x] `npm run check` exited `0` (`docthin check ok: 21 skills, manifests synced, DAG acyclic.`, `UPSTREAM.json` `tree_sha256` intact).
- [x] `npm test` exited `0` (`107` tests, `3` suites, `107` passed, `0` failed, ~8.15s — all 103 existing tests + 2 Stage 1 regression tests + 2 Stage 2 real-CLI E2E tests covering Cases A–D + Stage 3 mapping assertions).
- [x] Independent diff review completed (`codex_debate` is disabled on this workspace's allowlist, so a full manual diff review was executed across `hooks/`, `scripts/`, and `README*.md`: verified Windows `cmd.exe` `{python}` quoting in bundled `repo_docs.py`, added `try/catch` temp-dir cleanup in `initBootstrappedGitRepo`, verified `session_orient.py` metadata output against a real `gate --finalize` receipt, and asserted non-zero `gate --verify-finalized` status before Case C `fast_path` pass).
- [x] `git status` confirms zero edits to `skills/repo-docs-intelligence-bootstrap/` or the 16 unpatched Paperthin skills.
