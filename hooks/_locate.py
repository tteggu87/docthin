#!/usr/bin/env python3
"""Zero-dependency helper shared by docthin Claude Code hooks."""
import json
import os
import subprocess
import sys
from pathlib import Path

SKILL_REL = Path("repo-docs-intelligence-bootstrap/scripts/repo_docs.py")


def read_hook_input():
    """Read Claude Code hook JSON payload from stdin without failing on empty input."""
    try:
        raw = sys.stdin.read()
    except Exception:
        return {}
    raw = raw.strip()
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def resolve_project_dir(hook_input):
    """Resolve target repository root from hook payload or Claude env vars."""
    for candidate in (
        hook_input.get("cwd"),
        os.environ.get("CLAUDE_PROJECT_DIR"),
        os.getcwd(),
    ):
        if candidate and os.path.isdir(candidate):
            return Path(candidate).resolve()
    return Path.cwd().resolve()


def is_repo_docs_project(project_dir):
    """Fast check for a Repo Docs-managed repository (zero subprocess overhead)."""
    if not ((project_dir / "AGENTS.md").is_file() and (project_dir / "docs").is_dir()):
        return False
    file_markers = (
        project_dir / "docs" / "CURRENT_STATE.md",
        project_dir / "intelligence" / "policies" / "harness.yaml",
        project_dir / "intelligence" / "policies" / "lessons.yaml",
        project_dir / "state" / "repo_docs_loop.json",
        project_dir / "state" / "repo_docs_finalize.json",
        project_dir / ".agents" / "skills" / SKILL_REL,
    )
    dir_markers = (
        project_dir / "docs" / "repo-map",
    )
    return any(marker.is_file() for marker in file_markers) or any(
        marker.is_dir() for marker in dir_markers
    )


def find_repo_docs_cli(project_dir):
    """Locate DocTology's repo_docs.py CLI without failing if absent."""
    env_cli = os.environ.get("REPO_DOCS_CLI")
    if env_cli:
        p = Path(env_cli).expanduser()
        if p.is_file():
            return p.resolve()

    home = Path.home()
    candidates = [
        project_dir / ".agents" / "skills" / SKILL_REL,
        home / ".claude" / "skills" / SKILL_REL,
        home / ".codex" / "skills" / SKILL_REL,
    ]
    for path in candidates:
        if path.is_file():
            return path.resolve()
    return None


def read_json_file(path):
    """Read a JSON object file if it exists, otherwise return None."""
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def read_loop_state(project_dir):
    return read_json_file(project_dir / "state" / "repo_docs_loop.json")


def run_repo_docs(cli_path, project_dir, args, timeout=120):
    """Execute repo_docs.py in stdlib-only mode and parse its JSON envelope."""
    cmd = [
        sys.executable,
        "-S",
        str(cli_path),
        "--repo-root",
        str(project_dir),
        "--compact",
        *args,
    ]
    try:
        proc = subprocess.run(
            cmd,
            cwd=str(project_dir),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
    except Exception as exc:
        return 1, None, str(exc)

    payload = None
    out = (proc.stdout or "").strip()
    if out:
        try:
            payload = json.loads(out)
        except Exception:
            for line in reversed(out.splitlines()):
                line = line.strip()
                if line.startswith("{") and line.endswith("}"):
                    try:
                        payload = json.loads(line)
                        break
                    except Exception:
                        pass
    return proc.returncode, payload, (proc.stderr or "").strip()
