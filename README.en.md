<p align="center">
  <img src="assets/banner.webp" alt="docthin — All-in-One DocTology repo-docs + Slim Paperthin Skills" width="100%" />
</p>

<p align="center">
  <strong>An all-in-one 21-skill plugin bundle combining <a href="https://github.com/tteggu87/DocTology">DocTology</a>'s <code>repo-docs-intelligence-bootstrap</code> with 20 curated <a href="https://github.com/LilMGenius/paperthin">LilMGenius/paperthin</a> skills in a flat <code>skills/&lt;name&gt;/</code> layout, complete with local hooks and automatic session orientation</strong>
</p>

<p align="center">
  <a href="README.md">한국어</a> ·
  <a href="#why-docthin">Why docthin</a> ·
  <a href="#workflow-architecture">Architecture</a> ·
  <a href="#included-skills-21">21 Skills</a> ·
  <a href="#changes-vs-upstream-paperthin">Changes</a> ·
  <a href="#install--usage">Install &amp; Usage</a> ·
  <a href="#syncing-upstream">Sync Upstream</a>
</p>

<p align="center">
  <a href="https://github.com/tteggu87/docthin/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/tteggu87/docthin/ci.yml?style=flat-square&label=CI" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/Skills-21%20(1%20%2B%2020)-14B8A6?style=flat-square" alt="21 Skills (1 repo-docs + 20 paperthin)" />
  <img src="https://img.shields.io/badge/Bundled-DocTology%20repo--docs-4F46E5?style=flat-square" alt="Bundled DocTology repo-docs" />
  <img src="https://img.shields.io/badge/Upstream-paperthin%20(MIT)-111827?style=flat-square" alt="Upstream paperthin" />
  <img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 20+" />
  <img src="https://img.shields.io/badge/License-MIT-6366F1?style=flat-square" alt="MIT License" />
</p>

---

**docthin** is an all-in-one, zero-overlap plugin bundle that packages [DocTology](https://github.com/tteggu87/DocTology)'s `repo-docs-intelligence-bootstrap` (runtime + `repo_docs.py` CLI) alongside 20 curated skills from [LilMGenius/paperthin](https://github.com/LilMGenius/paperthin) (instead of 45), all flattened under `skills/<name>/`.

Because `repo-docs-intelligence-bootstrap` owns deterministic doc sync, quality gates, and durable memory (`harness.yaml`, `lessons.yaml`, `docs/evidence/`, `wiki/`), `docthin` drops 25 overlapping ledger and release skills while keeping paperthin's strongest thinking, review, cleanup, and real-surface iteration skills — patched so `sip`, `re0-loop`, `recap0`, and `nba` plug directly into `repo_docs.py`.

---

## Why docthin

| Friction with full 45-skill paperthin + separate repo-docs | How `docthin` solves it (21-skill all-in-one bundle) |
| --- | --- |
| Installing `DocTology` skills and `docthin` plugin separately risks path/version drift | Bundles `repo-docs-intelligence-bootstrap` (50 runtime files, including `repo_docs.py`) directly inside the plugin |
| `.re0/` ledgers (`re0-memo`, `re0-plan`) duplicate `repo-docs` memory | Drops 25 overlapping ledger, SSOT, and self-release skills |
| `sip` calls `ssotize` instead of `repo-docs` drift checks | Patches `sip` to use `repo_docs.py review-packet`, `impact`, `drift`, and `demock` |
| `re0-loop` couples to `.re0/iteration/` and 4k-word `re0-work` | Layers real-surface Drive, `/hate`, and keep/iterate/restart over `repo_docs.py loop` |
| `recap0` and `nba` expect `re0-memo` / `re0-work` notes | Patches `recap0` and `nba` to read `docs/CURRENT_STATE.md`, `docs/evidence/`, `lessons.yaml`, `wiki/_meta/log.md`, and `state/repo_docs_loop.json` |
| Repeating `~/.claude/CLAUDE.md` workflow setup on every workstation | `SessionStart` hook (`hooks/session_orient.py`) auto-injects rules in `repo-docs` repos, with optional `npm run install:claude-md` (auto-deduplicated) |

---

## Workflow architecture

```mermaid
flowchart LR
  A["01 Pre-Work Gates<br/>readback · scopechk<br/>factchk · elon"] --> B["02 Design Thinking<br/>macrothink · crossthink<br/>multithink · whychk"]
  B --> C["03 Build + Tactical Loop<br/>repo-docs-intelligence-bootstrap<br/>repo_docs.py orient / impact / loop"]
  C --> D["04 Post-Change Review<br/>sip (review-packet · drift · demock)<br/>debloat · re0-style · re0"]
  D --> E["05 Strategic Loop &amp; Recap<br/>re0-loop (real-surface Drive · /hate)<br/>recap0 · nba · gate --finalize"]
  E -. "keep / iterate / restart" .-> C
```

---

## Included skills (21)

All 21 skills use the standard flat `skills/<skill-name>/SKILL.md` layout compatible with Claude Code, Cursor, Codex, and `skills.sh`.

| Group | Skills | Notes |
| --- | --- | --- |
| **Core memory & gates (1)** | `repo-docs-intelligence-bootstrap` *(bundled)* | DocTology bootstrap, templates, and stdlib `repo_docs.py` CLI (`orient`, `impact`, `verify`, `loop`, `review-packet`, `drift`, `gate --finalize`) |
| **Pre-work gates (4)** | `readback`, `scopechk`, `factchk`, `elon` | Lock intent, placement scope fit, external truth, and necessity before writing code |
| **Design thinking (4)** | `macrothink` *(user)*, `crossthink`, `multithink` *(user)*, `whychk` *(user)* | Break tunnel vision (`macrothink`), borrow cross-domain mechanisms (`crossthink`), adjudicate collected reads by evidence (`multithink`), stress-test choices (`whychk`) |
| **Post-change review (8)** | `sip` *(patched)*, `shower`, `mandela`, `demock`, `debloat`, `re0-style`, `re0`, `detool` | Independent cold read, truth/eval audit, anti-mock scan, slop cutting, repo-style alignment, doc cleanup |
| **Strategic loop (4)** | `re0-loop` *(patched)*, `recap0` *(patched)*, `hate` *(user)*, `nba` *(patched)* | Real-surface Drive laps over `repo-docs loop`, live-state recaps, adversarial plan attack, single next best action |

---

## Changes vs upstream paperthin

1. **`skills/sip/SKILL.md`**: Feeds `repo_docs.py review-packet` into `shower` (and supports delegating full-gate audits to `@agent-docthin:repo-docs-reviewer` in Claude Code), replaces `ssotize` with read-only `repo_docs.py impact` + `drift`, and runs `demock` on code/fallback/config changes.
2. **`skills/re0-loop/SKILL.md`**: Replaces `re0-memo` / `.re0/iteration/` with `repo-docs` memory surfaces (`harness.yaml`, `lessons.yaml`, `docs/evidence/`, `wiki/analyses/`, `wiki/_meta/log.md`) and delegates tactical checks to `repo_docs.py loop start|step --verify-impacted`.
3. **`skills/recap0/SKILL.md`**: Replaces `re0-memo` references with `docs/evidence/`, `intelligence/policies/lessons.yaml`, and `wiki/_meta/log.md`.
4. **`skills/nba/SKILL.md`**: Replaces `re0-memo` / `re0-work` references with `repo-docs` live state (`docs/CURRENT_STATE.md`, `state/repo_docs_loop.json`, `intelligence/policies/lessons.yaml`, `docs/evidence/`, `wiki/_meta/log.md`) and aligns cycle phases with `re0-loop`.

---

## Install & usage

Clone the repository and load it directly as a plugin (`.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, and Codex `agents/openai.yaml` for the 20 Paperthin-derived skills are all synced; the bundled `repo-docs-intelligence-bootstrap` skill uses `SKILL.md`):

```bash
git clone https://github.com/tteggu87/docthin.git
cd docthin
npm run check
npm test
claude --plugin-dir .
```

> **Migration tip**: If you previously installed `repo-docs-intelligence-bootstrap` globally under `~/.claude/skills/`, remove that legacy copy so the skill is not listed twice alongside the `docthin` plugin.

### Optional global workflow instructions (`~/.claude/CLAUDE.md` & `~/.codex/AGENTS.md`)
In Claude Code, `hooks/session_orient.py` automatically injects the workflow rules whenever you open a `repo-docs` repository. If you also want persistent user-level instructions (e.g., for Codex or sessions without the plugin), use the idempotent marker installer (`<!-- docthin:start --> ... <!-- docthin:end -->`). When the marker is present in `~/.claude/CLAUDE.md`, `session_orient.py` automatically skips duplicating the workflow block.

```bash
npm run install:claude-md                                             # install/update ~/.claude/CLAUDE.md
npm run install:global                                                # install/update ~/.claude/CLAUDE.md + ~/.codex/AGENTS.md
node scripts/install-global-instructions.mjs --target all --uninstall # cleanly remove the marker block
```

### Claude Code Plugin Hooks & Reviewer Subagent
Loading `docthin` as a Claude Code plugin automatically registers zero-noise local hooks (strictly gated on `repo-docs` markers such as `docs/CURRENT_STATE.md` or `intelligence/policies/harness.yaml`, invoked cross-platform via `hooks/run.mjs`, fail-open if Python 3 is unavailable) and a read-only reviewer subagent.

CLI resolution order (`hooks/_locate.py`): `REPO_DOCS_CLI` env → repo-local `.agents/skills/repo-docs-intelligence-bootstrap/scripts/repo_docs.py` → **plugin-bundled `${CLAUDE_PLUGIN_ROOT}/skills/repo-docs-intelligence-bootstrap/scripts/repo_docs.py`** → user-global (`~/.claude`, `~/.codex`).

- **`hooks/session_orient.py` (`SessionStart`, `timeout: 15s`)**: On startup, resume, clear, or compact in `repo-docs` repos, injects workflow rules plus the upstream Paperthin handoff mapping (omitted if `~/.claude/CLAUDE.md` already has `<!-- docthin:start -->`), resolved `repo_docs.py` CLI path, and active loop / finalize receipt metadata.
- **`hooks/stop_loop_gate.py` (`Stop`, `timeout: 130s`)**: Runs `repo_docs.py loop step --verify-impacted` only when `state/repo_docs_loop.json` is `running` (blocks with `retry_context` on exit `4`, yields for human `steer` on `stuck_loop` exit `6` or when `stop_hook_active` hits `max_rounds` / stalls while still blocked).
- **`hooks/precommit_gate.py` (`PreToolUse` on `Bash`, `timeout: 100s`)**: Parses shell segments (multiline, global flags, chained `cd`, and `git -C` target directories) — allows inline, combined-flag (`-am`), and HEREDOC `wip:`, `[skip-gate]`, and `fast_path` commits, while enforcing a fresh `gate --verify-finalized` receipt on `full_gate` changes or active loops.
- **`agents/repo-docs-reviewer.md`**: Independent reviewer subagent (`@agent-docthin:repo-docs-reviewer`) blocking direct file-write tools (`Edit`, `Write`, `NotebookEdit`) via `disallowedTools` and restricting `Bash` to read-only commands by policy when auditing `repo_docs.py review-packet` before `gate --finalize`.

Zero runtime dependencies (Node.js 20+ and Python 3 stdlib for hooks): `npm run check` validates all 21 skills, trigger windows, invocation parity, bundled `repo-docs` tree hash integrity (`UPSTREAM.json`), manifest sync, DAG acyclicity, and plugin hooks/agents; `npm test` runs all 107 bundled tests (`skills` + `hooks` + `scripts`, including real bundled `repo_docs.py` E2E smoke tests).

---

## Syncing upstream

### 1. DocTology (`repo-docs-intelligence-bootstrap`)
Keep `tteggu87/DocTology` as the single source of truth; mirror runtime files (excluding `evals/` and `__pycache__/`) and refresh `UPSTREAM.json`:

```bash
npm run sync:repo-docs -- --source /path/to/DocTology
npm run sync:repo-docs -- --source /path/to/DocTology --check   # check for drift only
npm run check && npm test
```

### 2. Paperthin (16 unpatched skills)
The 4 patched wrappers (`sip`, `re0-loop`, `recap0`, `nba`) are automatically protected; sync the remaining 16 skills directly into the flat `skills/<name>/` layout:

```bash
git remote add upstream https://github.com/LilMGenius/paperthin.git
git fetch upstream main
npm run sync:paperthin                     # sync all 16 unpatched skills
npm run sync:paperthin -- --skill demock   # sync one skill
npm run check && npm test
```

## License & Attribution

MIT License — see [LICENSE](./LICENSE) and [NOTICE](./NOTICE). Adapted from [LilMGenius/paperthin](https://github.com/LilMGenius/paperthin) (built on [mattpocock/skills](https://github.com/mattpocock/skills)) and bundles `repo-docs-intelligence-bootstrap` from [tteggu87/DocTology](https://github.com/tteggu87/DocTology).
