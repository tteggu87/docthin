<p align="center">
  <img src="assets/banner.webp" alt="docthin — Slim Paperthin Skills Adapted for DocTology" width="100%" />
</p>

<p align="center">
  <strong>A curated 20-skill subset of <a href="https://github.com/LilMGenius/paperthin">LilMGenius/paperthin</a>, adapted for <a href="https://github.com/tteggu87/DocTology">DocTology</a> (<code>repo-docs</code>) workflows</strong>
</p>

<p align="center">
  <a href="README.md">한국어</a> ·
  <a href="#why-docthin">Why docthin</a> ·
  <a href="#workflow-architecture">Architecture</a> ·
  <a href="#included-skills-20">20 Skills</a> ·
  <a href="#changes-vs-upstream-paperthin">Changes</a> ·
  <a href="#install--usage">Install &amp; Usage</a> ·
  <a href="#syncing-upstream">Sync Upstream</a>
</p>

<p align="center">
  <a href="https://github.com/tteggu87/docthin/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/tteggu87/docthin/ci.yml?style=flat-square&label=CI" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/Skills-20%20%2F%2045-14B8A6?style=flat-square" alt="20 of 45 Skills" />
  <img src="https://img.shields.io/badge/Paired%20with-DocTology%20repo--docs-4F46E5?style=flat-square" alt="Paired with DocTology repo-docs" />
  <img src="https://img.shields.io/badge/Upstream-paperthin%20(MIT)-111827?style=flat-square" alt="Upstream paperthin" />
  <img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 20+" />
  <img src="https://img.shields.io/badge/License-MIT-6366F1?style=flat-square" alt="MIT License" />
</p>

---

**docthin** is a lean, zero-overlap fork of [LilMGenius/paperthin](https://github.com/LilMGenius/paperthin) (20 skills instead of 45), tailored to pair cleanly with [DocTology](https://github.com/tteggu87/DocTology)'s `repo-docs-intelligence-bootstrap` workflow.

Because `repo-docs` already owns deterministic doc sync, quality gates, and durable memory (`harness.yaml`, `lessons.yaml`, `docs/evidence/`, `wiki/`), `docthin` drops overlapping ledger and release skills while keeping paperthin's strongest thinking, review, cleanup, and real-surface iteration skills — patched so `sip`, `re0-loop`, and `recap0` plug directly into `repo_docs.py`.

---

## Why docthin

| Friction with full 45-skill paperthin | How `docthin` solves it (20 skills, 3 patched) |
| --- | --- |
| `.re0/` ledgers (`re0-memo`, `re0-plan`) duplicate `repo-docs` memory | Drops 25 overlapping ledger, SSOT, and self-release skills |
| `sip` calls `ssotize` instead of `repo-docs` drift checks | Patches `sip` to use `repo_docs.py review-packet`, `impact`, `drift`, and `demock` |
| `re0-loop` couples to `.re0/iteration/` and 4k-word `re0-work` | Layers real-surface Drive, `/hate`, and keep/iterate/restart over `repo_docs.py loop` |
| `recap0` expects `re0-memo` notes | Patches `recap0` to read `docs/evidence/`, `lessons.yaml`, and `wiki/_meta/log.md` |

---

## Workflow architecture

```mermaid
flowchart LR
  A["01 Pre-Work Gates<br/>readback · scopechk<br/>factchk · elon"] --> B["02 Design Thinking<br/>macrothink · multithink<br/>crossthink · whychk"]
  B --> C["03 Build + Tactical Loop<br/>repo_docs.py orient / impact<br/>repo_docs.py loop start|step"]
  C --> D["04 Post-Change Review<br/>sip (review-packet · drift · demock)<br/>debloat · re0-style · re0"]
  D --> E["05 Strategic Loop &amp; Recap<br/>re0-loop (real-surface Drive · /hate)<br/>recap0 · nba · gate --finalize"]
  E -. "keep / iterate / restart" .-> C
```

---

## Included skills (20)

| Group | Skills | Notes |
| --- | --- | --- |
| **Pre-work gates (4)** | `readback`, `scopechk`, `factchk`, `elon` | Lock intent, scope, truth, and necessity before writing code |
| **Design thinking (4)** | `macrothink` *(user)*, `multithink` *(user)*, `crossthink`, `whychk` *(user)* | Break tunnel vision, borrow cross-domain mechanisms, adjudicate by evidence, stress-test choices |
| **Post-change review (8)** | `sip` *(patched)*, `shower`, `mandela`, `demock`, `debloat`, `re0-style`, `re0`, `detool` | Independent cold read, truth/eval audit, anti-mock scan, slop cutting, repo-style alignment, doc cleanup |
| **Strategic loop (4)** | `re0-loop` *(patched)*, `recap0` *(patched)*, `hate` *(user)*, `nba` | Real-surface Drive laps over `repo-docs loop`, live-state recaps, adversarial plan attack, single next best action |

---

## Changes vs upstream paperthin

1. **`skills/depth/sip/SKILL.md`**: Feeds `repo_docs.py review-packet` into `shower`, replaces `ssotize` with read-only `repo_docs.py impact` + `drift`, and runs `demock` on code/fallback/config changes.
2. **`skills/coil/re0-loop/SKILL.md`**: Replaces `re0-memo` / `.re0/iteration/` with `repo-docs` memory surfaces (`harness.yaml`, `lessons.yaml`, `docs/evidence/`, `wiki/analyses/`, `wiki/_meta/log.md`) and delegates tactical checks to `repo_docs.py loop start|step --verify-impacted`.
3. **`skills/coil/recap0/SKILL.md`**: Replaces `re0-memo` references with `docs/evidence/`, `intelligence/policies/lessons.yaml`, and `wiki/_meta/log.md`.

---

## Install & usage

Clone the repository and point your agent plugin or skills directory to it (`.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, and Codex `agents/openai.yaml` are all synced):

```bash
git clone https://github.com/tteggu87/docthin.git
cd docthin
npm run check
npm test
claude --plugin-dir .
```

### Claude Code Plugin Hooks & Reviewer Subagent
Loading `docthin` as a Claude Code plugin automatically registers zero-noise local hooks (silent pass-through outside `repo-docs` repos or on `fast_path` edits) and a read-only reviewer subagent:

- **`hooks/stop_loop_gate.py` (`Stop`)**: Runs `repo_docs.py loop step --verify-impacted` only when `state/repo_docs_loop.json` is `running` (blocks with `retry_context` on exit `4`, yields for human `steer` on `stuck_loop` exit `6`).
- **`hooks/precommit_gate.py` (`PreToolUse` on `Bash`)**: Intercepts `git commit` — allows `wip:`, `[skip-gate]`, and `fast_path` commits, while enforcing a fresh `gate --verify-finalized` receipt on `full_gate` changes or active loops.
- **`hooks/compact_reorient.py` (`SessionStart` on `compact`)**: Re-injects active `repo-docs` / loop / receipt state in 3 lines after compaction.
- **`agents/repo-docs-reviewer.md`**: Independent read-only subagent (`@agent-docthin:repo-docs-reviewer`) for auditing `repo_docs.py review-packet` before `gate --finalize`.

Zero runtime dependencies: `npm run check` validates all 20 skills, trigger windows, invocation parity, manifest sync, DAG acyclicity, and plugin hooks/agents; `npm test` runs all 90 bundled tests (`skills` + `hooks`).

---

## Syncing upstream

```bash
git remote add upstream https://github.com/LilMGenius/paperthin.git
git fetch upstream main
git checkout upstream/main -- skills/depth/<skill-name>
npm run check && npm test
```

## License & Attribution

MIT License — see [LICENSE](./LICENSE) and [NOTICE](./NOTICE). Adapted from [LilMGenius/paperthin](https://github.com/LilMGenius/paperthin) (built on [mattpocock/skills](https://github.com/mattpocock/skills)).
