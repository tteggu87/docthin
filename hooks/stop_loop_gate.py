#!/usr/bin/env python3
"""Claude Code Stop hook: runs repo_docs.py loop step only when a loop session is running."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _locate  # noqa: E402


def _as_int(value):
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _get_round_count(loop_state):
    if not isinstance(loop_state, dict):
        return None
    for key in ("rounds_used", "round"):
        val = _as_int(loop_state.get(key))
        if val is not None:
            return val
    return None


def _extract_retry_reason(payload):
    if not isinstance(payload, dict):
        return "repo-docs loop step returned gate_blocked (4). Fix the failing checks and retry."
    data = payload.get("data") or {}
    cont = data.get("continuation") or {}
    content = (cont.get("content") or "").strip()
    if content:
        return content
    retry = data.get("retry_context") or {}
    blockers = retry.get("blockers") or []
    if blockers:
        summary = "; ".join(str(b) for b in blockers[:3])
        return f"repo-docs loop gate blocked: {summary}"
    return "repo-docs loop step returned gate_blocked (4). Inspect `repo_docs.py loop status` and resolve blockers."


def main():
    hook_input = _locate.read_hook_input()
    project_dir = _locate.resolve_project_dir(hook_input)

    # Zero-noise fast exit for non-Repo-Docs projects or idle/fast-path sessions.
    if not _locate.is_repo_docs_project(project_dir):
        return 0
    loop_state = _locate.read_loop_state(project_dir)
    if not loop_state or loop_state.get("loop_state") != "running":
        return 0
    cli_path = _locate.find_repo_docs_cli(project_dir)
    if not cli_path:
        return 0

    stop_hook_active = bool(hook_input.get("stop_hook_active"))
    before_rounds = _get_round_count(loop_state)
    before_max = _as_int(loop_state.get("max_rounds"))

    code, payload, _stderr = _locate.run_repo_docs(
        cli_path,
        project_dir,
        ["loop", "step", "--verify-impacted"],
    )

    if code == 4:
        if stop_hook_active:
            after_state = _locate.read_loop_state(project_dir) or {}
            after_rounds = _get_round_count(after_state)
            effective_max = _as_int(after_state.get("max_rounds"))
            if effective_max is None:
                effective_max = before_max
            current_rounds = after_rounds if after_rounds is not None else before_rounds

            if (
                effective_max is not None
                and effective_max > 0
                and current_rounds is not None
                and current_rounds >= effective_max
            ):
                print(json.dumps({
                    "systemMessage": (
                        f"repo-docs loop reached max_rounds ({current_rounds}/{effective_max}) while still blocked. "
                        "Stopping to avoid an infinite hook loop; inspect `repo_docs.py loop status`."
                    )
                }))
                return 0

            if before_rounds is not None and after_rounds == before_rounds:
                print(json.dumps({
                    "systemMessage": (
                        "repo-docs loop step returned gate_blocked (4) without advancing round count. "
                        "Stopping to avoid an infinite hook loop; inspect `repo_docs.py loop status`."
                    )
                }))
                return 0

        # Gate blocked but retryable: instruct Claude to continue fixing in-session.
        print(json.dumps({
            "decision": "block",
            "reason": _extract_retry_reason(payload),
        }))
        return 0

    if code == 6:
        # Stuck loop (repeated blocker or budget exhausted): allow stop and ask human to steer.
        print(json.dumps({
            "systemMessage": (
                "repo-docs loop stopped (stuck_loop): repeated blocker or budget exhausted. "
                "Inspect `repo_docs.py loop status` and guide with `repo_docs.py loop steer --note \"...\"`."
            )
        }))
        return 0

    if code == 0:
        state_name = ((payload or {}).get("data") or {}).get("loop_state", "")
        if state_name == "ready_to_finalize":
            print(json.dumps({
                "systemMessage": (
                    "repo-docs loop passed (ready_to_finalize). "
                    "Review with `review-packet` (or @agent-docthin:repo-docs-reviewer) and run `gate --finalize` before committing."
                )
            }))
        return 0

    # Fail open on unexpected CLI errors so the user is never trapped.
    return 0


if __name__ == "__main__":
    sys.exit(main())
