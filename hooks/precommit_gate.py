#!/usr/bin/env python3
"""Claude Code PreToolUse(Bash) hook: enforces fresh finalize receipt on Full-path git commits."""
import os
import re
import shlex
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _locate  # noqa: E402

ENV_ASSIGN_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")
HEREDOC_START_RE = re.compile(r"<<(-?)\s*(?:'([^']+)'|\"([^\"]+)\"|([A-Za-z0-9_]+))")
SKIP_GATE_RE = re.compile(r"\[skip-gate\]", re.IGNORECASE)
COMMIT_BOOL_SHORT_FLAGS = set("anqsvieopz")
WIP_MSG_RE = re.compile(
    r"""(?<!\S)(?:-[anqsvieopz]*m|--message)(?:=|\s+)["']?\s*(?:wip(?:\s*:|\s|$))""",
    re.IGNORECASE,
)
WIP_HEREDOC_RE = re.compile(
    r"""(?<!\S)(?:-[anqsvieopz]*m|--message)(?:=|\s+)[^\n]*<<-?\s*['"]?[A-Za-z0-9_]+['"]?[^\n]*\r?\n(?:[ \t]*\r?\n)*[ \t]*wip(?:\s*:|\s|$)""",
    re.IGNORECASE,
)
GIT_VALUE_FLAGS = {
    "-C",
    "-c",
    "--git-dir",
    "--work-tree",
    "--namespace",
    "--config-env",
    "--super-prefix",
    "--exec-path",
}
NON_COMMIT_FLAGS = {"-h", "--help", "--dry-run"}


def _unquote(token):
    if len(token) >= 2 and token[0] == token[-1] and token[0] in ("'", '"'):
        return token[1:-1]
    return token


def split_shell_commands(command):
    """Split a Bash command string into top-level command segments respecting quotes, $(...), and heredocs."""
    if not command or not isinstance(command, str):
        return []

    segments = []
    buf = []
    pending_heredocs = []  # list of (delimiter, strip_tabs)
    in_single = False
    in_double = False
    subshell_depth = 0
    i = 0
    n = len(command)

    def flush():
        seg = "".join(buf).strip()
        if seg:
            segments.append(seg)
        buf.clear()

    def consume_heredocs(pos):
        while pending_heredocs and pos < n:
            delim, strip_tabs = pending_heredocs.pop(0)
            while pos < n:
                nl = command.find("\n", pos)
                if nl == -1:
                    line = command[pos:]
                    pos = n
                else:
                    line = command[pos : nl + 1]
                    pos = nl + 1
                buf.append(line)
                check = line.rstrip("\r\n")
                if strip_tabs:
                    check = check.lstrip("\t")
                if check == delim:
                    break
        return pos

    while i < n:
        ch = command[i]

        if in_single:
            buf.append(ch)
            if ch == "'":
                in_single = False
            i += 1
            continue

        if in_double:
            if ch == "\\" and i + 1 < n:
                buf.append(command[i : i + 2])
                i += 2
                continue
            if ch == "$" and i + 1 < n and command[i + 1] == "(":
                buf.append("$(")
                subshell_depth += 1
                i += 2
                continue
            if subshell_depth > 0 and ch == "<" and i + 1 < n and command[i + 1] == "<":
                m = HEREDOC_START_RE.match(command, i)
                if m:
                    delim = m.group(2) or m.group(3) or m.group(4)
                    pending_heredocs.append((delim, m.group(1) == "-"))
                    buf.append(m.group(0))
                    i = m.end()
                    continue
            if subshell_depth > 0 and ch == "\n" and pending_heredocs:
                buf.append(ch)
                i = consume_heredocs(i + 1)
                continue
            if ch == "(" and subshell_depth > 0:
                buf.append(ch)
                subshell_depth += 1
                i += 1
                continue
            if ch == ")" and subshell_depth > 0:
                buf.append(ch)
                subshell_depth -= 1
                i += 1
                continue
            buf.append(ch)
            if ch == '"' and subshell_depth == 0:
                in_double = False
            i += 1
            continue

        # Unquoted context (may still be inside $(...))
        if ch == "\\" and i + 1 < n:
            buf.append(command[i : i + 2])
            i += 2
            continue
        if ch == "'":
            in_single = True
            buf.append(ch)
            i += 1
            continue
        if ch == '"':
            in_double = True
            buf.append(ch)
            i += 1
            continue
        if ch == "$" and i + 1 < n and command[i + 1] == "(":
            buf.append("$(")
            subshell_depth += 1
            i += 2
            continue
        if ch == "(" and subshell_depth > 0:
            buf.append(ch)
            subshell_depth += 1
            i += 1
            continue
        if ch == ")" and subshell_depth > 0:
            buf.append(ch)
            subshell_depth -= 1
            i += 1
            continue

        if ch == "<" and i + 1 < n and command[i + 1] == "<":
            m = HEREDOC_START_RE.match(command, i)
            if m:
                delim = m.group(2) or m.group(3) or m.group(4)
                pending_heredocs.append((delim, m.group(1) == "-"))
                buf.append(m.group(0))
                i = m.end()
                continue

        if ch == "\n":
            buf.append(ch)
            i = consume_heredocs(i + 1)
            if subshell_depth == 0:
                flush()
            continue

        if subshell_depth == 0:
            if ch == "#" and (not buf or buf[-1].isspace()):
                # Shell comment to end of line
                nl = command.find("\n", i)
                if nl == -1:
                    break
                i = nl
                continue

            if ch in (";", "|", "&"):
                if i + 1 < n and command[i + 1] == ch:
                    i += 2
                else:
                    i += 1
                flush()
                continue

        buf.append(ch)
        i += 1

    flush()
    return segments


def _tokenize_segment(segment):
    try:
        return shlex.split(segment, posix=True)
    except ValueError:
        raw = re.findall(r'"[^"]*"|\'[^\']*\'|\S+', segment)
        return [_unquote(t) for t in raw]


def _parse_git_commit_segment(segment):
    """Return {'c_paths': [...], 'commit_args': [...], 'segment': segment} if segment invokes git commit, else None."""
    tokens = _tokenize_segment(segment)
    idx = 0
    while idx < len(tokens):
        tok = tokens[idx]
        if ENV_ASSIGN_RE.match(tok) or tok in ("command", "env"):
            idx += 1
            continue
        break

    if idx >= len(tokens):
        return None

    cmd_name = os.path.basename(tokens[idx].replace("\\", "/")).lower()
    if cmd_name not in ("git", "git.exe"):
        return None
    idx += 1

    c_paths = []
    while idx < len(tokens):
        tok = tokens[idx]
        if tok == "--":
            return None
        if tok == "-C":
            if idx + 1 >= len(tokens):
                return None
            c_paths.append(tokens[idx + 1])
            idx += 2
            continue
        if tok.startswith("-C") and len(tok) > 2:
            c_paths.append(tok[2:])
            idx += 1
            continue
        if tok in GIT_VALUE_FLAGS:
            idx += 2
            continue
        if tok.startswith("-"):
            idx += 1
            continue
        if tok == "commit":
            commit_args = tokens[idx + 1 :]
            for arg in commit_args:
                if arg == "--":
                    break
                if arg in NON_COMMIT_FLAGS:
                    return None
            return {
                "c_paths": c_paths,
                "commit_args": commit_args,
                "segment": segment,
            }
        return None

    return None


def _extract_short_flag_message(arg, args, idx):
    """Extract commit message from -m or combined boolean short flags like -am / -sam."""
    if not arg.startswith("-") or arg.startswith("--") or len(arg) < 2:
        return None
    for pos, ch in enumerate(arg[1:], start=1):
        if ch in COMMIT_BOOL_SHORT_FLAGS:
            continue
        if ch == "m":
            if pos + 1 < len(arg):
                return arg[pos + 1 :]
            if idx + 1 < len(args):
                return args[idx + 1]
            return None
        return None
    return None


def _is_segment_wip_or_bypass(parsed):
    segment = parsed["segment"]
    if SKIP_GATE_RE.search(segment):
        return True
    if WIP_MSG_RE.search(segment) or WIP_HEREDOC_RE.search(segment):
        return True

    args = parsed["commit_args"]
    for i, arg in enumerate(args):
        if arg == "--":
            break
        msg = None
        if arg == "--message" and i + 1 < len(args):
            msg = args[i + 1]
        elif arg.startswith("--message="):
            msg = arg.split("=", 1)[1]
        else:
            msg = _extract_short_flag_message(arg, args, i)
        if msg is not None:
            if SKIP_GATE_RE.search(msg):
                return True
            first_nonempty = next((ln.strip() for ln in msg.splitlines() if ln.strip()), "")
            if re.match(r"^wip(?:\s*:|\s|$)", first_nonempty, re.IGNORECASE):
                return True
    return False


def _parse_cd_segment(segment, current_dir, prev_dir):
    """Return resolved destination Path if segment is a simple `cd <dir>`, else None."""
    tokens = _tokenize_segment(segment)
    idx = 0
    while idx < len(tokens):
        tok = tokens[idx]
        if ENV_ASSIGN_RE.match(tok) or tok in ("builtin", "command"):
            idx += 1
            continue
        break
    if idx >= len(tokens) or tokens[idx] != "cd":
        return None
    idx += 1
    while idx < len(tokens) and tokens[idx] in ("-L", "-P", "-e", "-@"):
        idx += 1
    if idx < len(tokens) and tokens[idx] == "--":
        idx += 1
    if idx >= len(tokens):
        return Path.home().resolve()
    target = tokens[idx]
    if target == "-":
        return prev_dir
    if "$" in target or "`" in target:
        return None
    try:
        resolved = (current_dir / Path(target).expanduser()).resolve()
    except Exception:
        return None
    return resolved if resolved.is_dir() else None


def find_gated_git_commits(command, base_dir):
    """Return list of target Path directories for non-bypassed git commit invocations in command."""
    targets = []
    current_dir = Path(base_dir).resolve()
    prev_dir = current_dir
    for segment in split_shell_commands(command):
        next_dir = _parse_cd_segment(segment, current_dir, prev_dir)
        if next_dir is not None:
            prev_dir = current_dir
            current_dir = next_dir
            continue
        parsed = _parse_git_commit_segment(segment)
        if not parsed:
            continue
        if _is_segment_wip_or_bypass(parsed):
            continue
        target_dir = current_dir
        for c_path in parsed["c_paths"]:
            if not c_path:
                continue
            target_dir = (target_dir / Path(c_path).expanduser()).resolve()
        targets.append(_locate.find_repo_root(target_dir))
    return targets


def is_git_commit_command(command):
    return any(_parse_git_commit_segment(seg) is not None for seg in split_shell_commands(command))


def is_wip_or_bypass(command):
    commits = [p for p in (_parse_git_commit_segment(seg) for seg in split_shell_commands(command)) if p]
    return bool(commits) and all(_is_segment_wip_or_bypass(p) for p in commits)


def _check_project_commit_gate(project_dir):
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


def main():
    hook_input = _locate.read_hook_input()
    tool_name = hook_input.get("tool_name")
    if tool_name and tool_name != "Bash":
        return 0

    tool_input = hook_input.get("tool_input") or {}
    command = tool_input.get("command") if isinstance(tool_input, dict) else ""
    base_dir = _locate.resolve_cwd(hook_input)
    targets = find_gated_git_commits(command, base_dir)
    if not targets:
        return 0

    seen = set()
    for target_dir in targets:
        if target_dir in seen:
            continue
        seen.add(target_dir)
        rc = _check_project_commit_gate(target_dir)
        if rc != 0:
            return rc
    return 0


if __name__ == "__main__":
    sys.exit(main())
