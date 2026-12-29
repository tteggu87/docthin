---
name: re0-loop
description: "Use when a long or exploratory project needs multi-lap strategic iteration layered over repo-docs: frame, build, tactical verification, real-surface drive, lesson distillation, adversarial plan attack, and keep, iterate, or restart."
---

Run a long project through repeated strategic laps layered over `repo-docs`, so real-surface proof and durable lessons compound while wrong foundations are free to die.

## Goal

Keep a long or exploratory project moving through repeated laps where progress counts only as gate-cleared, real-surface-proven output, reusable parts, and eliminated anti-patterns, never hours spent or features accumulated. Layer this strategic discipline over `repo-docs` (`repo_docs.py loop start|step|steer`) instead of duplicating its tactical harness or creating a second `.re0/` ledger.

Each lap runs this cycle in order:

```text
FRAME -> BUILD + TACTICAL LOOP (repo-docs) -> DRIVE (real surface) -> DISTILL (lessons + evidence) -> HATE (kill the plan) -> FINALIZE / VERSION -> DECIDE (keep, iterate, or restart) -> BUILD AGAIN
```

## Workflow

Run the steps in this order.

1. **Frame.** In a `repo-docs` repository, run `repo_docs.py orient --paths` to load current state and `matched_lessons` from `intelligence/policies/lessons.yaml`, and inspect the active plan in `docs/plans/`. Write or refresh the lap's thesis and quality gates. From the second lap on, include every gate carried by the previous lap (cleared gates stay and must hold again until explicitly retired).
2. **Build and tactical loop.** Build one complete vertical slice. Use `repo_docs.py impact` and `repo_docs.py loop start/step --verify-impacted` to clear configured `fast_checks`, `full_checks`, and `benchmarks` in `intelligence/policies/harness.yaml`. Respect `stuck_loop` stops and `loop steer` budgets instead of blind retries.
3. **Drive.** Tests support; they are not the gate. Drive the slice through its real surface, picked by artifact: a browser or Visual QA for web apps, HTTP for API contracts, desktop UI automation for desktop apps, and the command line for CLI tools and data pipelines. Save the captured proof and limitations in `docs/evidence/` (or the repository's evidence surface).
4. **Distill.** Replace any separate memo ledger with the repository's own memory surfaces:
   - Inspect `verified_lessons` produced by `repo_docs.py loop` alongside failures discovered during Drive.
   - Propose promoting durable invariants to `intelligence/policies/harness.yaml` and path-scoped domain rules to `intelligence/policies/lessons.yaml`. Never auto-edit canonical policy files without explicit approval.
   - Record reusable postmortems, architectural tradeoffs, or rejected alternatives in `wiki/analyses/` and meaningful state transitions in `wiki/_meta/log.md`.
5. **Kill the plan.** Attack the next lap's updated plan before writing code from it. Because `hate` is user-invoked, tell the human to run `/hate` on the plan and never call it through the Skill tool. When the human does not run `/hate`, execute its first move inline before continuing: name the plan's single load-bearing assumption and the cheapest reversible experiment that would break it, run that experiment when cheap and reversible, and revise the plan if it breaks.
6. **Finalize and version.** Only after both tactical checks and real-surface Drive pass, run `repo_docs.py gate --finalize` and `repo_docs.py gate --verify-finalized` (in a `repo-docs` repo) and put a version or milestone label on the gate-cleared output.
7. **Decide.** From Drive evidence and distilled findings, make one explicit call:
   - **Keep:** the slice cleared all gates on the real surface; keep it and frame the next slice (or close the loop if the objective is met).
   - **Iterate:** the foundation holds, but a gate failed; rebuild the failing part in place on the next lap.
   - **Restart:** the evidence shows the foundation is wrong or accumulated patches mislead more than they prove. Preserve the old line as negative corpus (via Git branch or archive tag per repository policy; never silently delete failed evidence), and start a clean v0 carrying forward only verified contracts, `harness.yaml` gates, and `lessons.yaml` rules. When both a cleared slice and a wrong foundation appear, restart wins.
   - When the decision or next move is unclear, call the Skill tool with "nba" to return the single highest-leverage next action.
8. **Build again.** Start the next lap at Frame carrying all active gates and distilled lessons.

## Rules

- Tests support; they are not the gate. Every lap needs a real-surface proof sized to the artifact.
- Do not create a parallel `.re0/iteration/` ledger inside a `repo-docs` repository; use `docs/plans/`, `docs/evidence/`, `intelligence/policies/`, and `wiki/` as the single source of truth.
- Do not widen scope before the core loop clears.
- When a project generates many outputs, include a structural variety gate in Frame so outputs converging on one shape fail it.
- Preserve negative corpus (failed branches, evidence logs, rejected analyses) so later laps can prove an anti-pattern is gone.
- Let code die: a restart that keeps the right contracts and lessons counts as progress.
- Keep every open human request on the active plan until done or explicitly dropped, and list all open requests in any compaction or handoff summary.
- Outside truth is evidence the lap did not produce about itself (real-surface drive, user reaction, external benchmark or data). A lap with no outside truth stops until such evidence is added.
- Through the Skill tool, call only model-invoked skills (such as "nba"). Never call user-invoked skills like `hate`; hand them to the human.

## Verification

Before closing each lap, confirm:

1. From the second lap on, Frame carried every prior gate (including previously cleared gates).
2. Both tactical harness checks (`repo-docs` loop/verify) and real-surface Drive ran, with evidence recorded.
3. Durable lessons were distilled into proposed `harness.yaml`/`lessons.yaml` updates or `wiki/analyses/` rather than left only in chat.
4. The next plan was attacked before building (handed to the human for `/hate` or tested via an inline first-nail experiment).
5. Any milestone label or `gate --finalize` receipt rests only on gate-cleared output.
6. The `keep` / `iterate` / `restart` decision is explicit and grounded in Drive evidence.
