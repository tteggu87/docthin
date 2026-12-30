#!/usr/bin/env python3
"""Claude Code SessionStart hook: injects Repo Docs workflow rules and live loop/receipt state."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _locate  # noqa: E402

WORKFLOW_LINES = [
    "[docthin / repo-docs] Workflow:",
    "- Fast path (single-file or local fix preserving contracts): skip Repo Docs scaffolding and run focused tests.",
    "- Full path (multi-file, structural, entrypoint, or contract change):",
    "  1. Before editing: run `orient --paths` to inspect structure and `matched_lessons`.",
    "  2. After editing: run `impact` and `verify --impacted` (use `loop` on repeated failures).",
    "  3. Before done: run `sip` / `review-packet` (or `@agent-docthin:repo-docs-reviewer`), then `gate --finalize` and `gate --verify-finalized`.",
]


def main():
    hook_input = _locate.read_hook_input()
    cwd = _locate.resolve_cwd(hook_input)
    project_dir = _locate.find_repo_root(cwd)

    if not _locate.is_repo_docs_project(project_dir):
        return 0

    lines = []
    if not _locate.has_global_claude_instructions():
        lines.extend(WORKFLOW_LINES)

    if (project_dir / "docs" / "CURRENT_STATE.md").is_file():
        lines.append(
            "[docthin / repo-docs] Active repository memory: read AGENTS.md and docs/CURRENT_STATE.md before major edits."
        )
    else:
        lines.append(
            "[docthin / repo-docs] Active repository memory: read AGENTS.md before major edits."
        )

    cli_path = _locate.find_repo_docs_cli(project_dir)
    if cli_path:
        py_cmd = os.environ.get("DOCTHIN_PYTHON_CMD") or ("python" if os.name == "nt" else "python3")
        repo_root_arg = "." if cwd == project_dir else f'"{project_dir}"'
        lines.append(
            f'[docthin / repo-docs] CLI: {py_cmd} -S "{cli_path}" --repo-root {repo_root_arg} <command>'
        )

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
