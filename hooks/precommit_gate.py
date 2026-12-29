#!/usr/bin/env python3
"""Claude Code PreToolUse(Bash) hook: enforces fresh finalize receipt on Full-path git commits."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _locate  # noqa: E402

_ARG = r"""(?:"[^"]*"|'[^']*'|\S+)"""
GIT_COMMIT_RE = re.compile(
    rf"(?:^|[;&|]\s*|\$\(\s*)git(?:\s+-C\s+{_ARG}|\s+--git-dir(?:=|\s+){_ARG}|\s+--work-tree(?:=|\s+){_ARG}|\s+-c\s+{_ARG})*\s+commit\b"
)
NON_COMMIT_FLAGS_RE = re.compile(r"\s(?:--help|-h|--dry-run)\b")
SKIP_GATE_RE = re.compile(r"\[skip-gate\]", re.IGNORECASE)
WIP_MSG_RE = re.compile(
    r"""(?:-m|--message)(?:=|\s+)["']?\s*(?:wip(?:\s*:|\s|$))""",
    re.IGNORECASE,
)
WIP_HEREDOC_RE = re.compile(
    r"""<<-?\s*['"]?[A-Za-z0-9_]+['"]?[^\n]*\r?\n(?:[ \t]*\r?\n)*[ \t]*wip(?:\s*:|\s|$)""",
    re.IGNORECASE,
)


def is_git_commit_command(command):
    if not command or not isinstance(command, str):
        return False
    if not GIT_COMMIT_RE.search(command):
        return False
    if NON_COMMIT_FLAGS_RE.search(command):
        return False
    return True


def is_wip_or_bypass(command):
    return bool(
        SKIP_GATE_RE.search(command)
        or WIP_MSG_RE.search(command)
        or WIP_HEREDOC_RE.search(command)
    )


def main():
    hook_input = _locate.read_hook_input()
    tool_name = hook_input.get("tool_name")
    if tool_name and tool_name != "Bash":
        return 0

    tool_input = hook_input.get("tool_input") or {}
    command = tool_input.get("command") if isinstance(tool_input, dict) else ""
    if not is_git_commit_command(command):
        return 0
    if is_wip_or_bypass(command):
        return 0

    project_dir = _locate.resolve_project_dir(hook_input)
    if not _locate.is_repo_docs_project(project_dir):
        return 0
    cli_path = _locate.find_repo_docs_cli(project_dir)
    if not cli_path:
        return 0

    # Block commit if a verification loop is still unfinished or stuck.
    loop_state = _locate.read_loop_state(project_dir)
    if loop_state and loop_state.get("loop_state") in ("running", "stuck"):
        state_val = loop_state.get("loop_state")
        sys.stderr.write(
            f"Blocked git commit: repo-docs loop is currently '{state_val}'. "
            "Complete the loop (`loop step` -> `ready_to_finalize`) or reset it, "
            "or use a `wip:` / `[skip-gate]` commit message for a checkpoint commit.\n"
        )
        return 2

    # Classify impact: allow fast_path commits unless a finalize receipt already exists and must stay fresh.
    impact_code, impact_payload, _ = _locate.run_repo_docs(
        cli_path,
        project_dir,
        ["impact"],
        timeout=30,
    )
    if impact_code != 0 or not isinstance(impact_payload, dict):
        # Fail open if impact check cannot run cleanly.
        return 0

    data = impact_payload.get("data") or {}
    gear = str(data.get("recommended_gear") or "fast_path").lower()
    receipt_exists = (project_dir / "state" / "repo_docs_finalize.json").is_file()

    if not gear.startswith("full") and not receipt_exists:
        return 0

    # Full-path change (or existing receipt): require a fresh finalize receipt.
    verify_code, verify_payload, _ = _locate.run_repo_docs(
        cli_path,
        project_dir,
        ["gate", "--verify-finalized"],
        timeout=60,
    )
    if verify_code == 0:
        return 0

    status = (verify_payload or {}).get("status") or f"exit_{verify_code}"
    sys.stderr.write(
        f"Blocked git commit: Full-path repo-docs change requires a fresh finalize receipt (status: {status}). "
        "Run `repo_docs.py gate --finalize` and retry the commit, "
        "or include `wip:` / `[skip-gate]` in the commit message for a local checkpoint.\n"
    )
    return 2


if __name__ == "__main__":
    sys.exit(main())
