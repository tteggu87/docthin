#!/usr/bin/env python3
"""Claude Code SessionStart(compact) hook: re-injects concise Repo Docs & loop state after compaction."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _locate  # noqa: E402


def main():
    hook_input = _locate.read_hook_input()
    project_dir = _locate.resolve_project_dir(hook_input)

    if not _locate.is_repo_docs_project(project_dir):
        return 0

    if (project_dir / "docs" / "CURRENT_STATE.md").is_file():
        intro = "[docthin / repo-docs] Active repository memory: read AGENTS.md and docs/CURRENT_STATE.md before major edits."
    else:
        intro = "[docthin / repo-docs] Active repository memory: read AGENTS.md before major edits."
    lines = [intro]

    loop_state = _locate.read_loop_state(project_dir)
    if loop_state:
        state_val = loop_state.get("loop_state", "unknown")
        goal = loop_state.get("goal", "")
        rounds = loop_state.get("rounds_used", loop_state.get("round", "?"))
        max_rounds = loop_state.get("max_rounds", "?")
        lines.append(
            f"[docthin / repo-docs] Loop session: state={state_val}, rounds={rounds}/{max_rounds}, goal={goal}"
        )

    receipt_path = project_dir / "state" / "repo_docs_finalize.json"
    if receipt_path.is_file():
        lines.append(
            "[docthin / repo-docs] Finalize receipt present at state/repo_docs_finalize.json (verify with `repo_docs.py gate --verify-finalized` before committing)."
        )

    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
