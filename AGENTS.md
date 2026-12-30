# docthin agent guide

`docthin` is an all-in-one plugin bundle combining `DocTology`'s `repo-docs-intelligence-bootstrap` (1 bundled skill) with a slim, orthogonal subset of 20 skills adapted from `LilMGenius/paperthin` (21 skills total, flattened under `skills/<name>/`), plus Claude Code plugin hooks, a read-only reviewer subagent, and an optional global workflow installer.

## Rules

1. Keep the skill set flat (`skills/<name>/SKILL.md`), lean, and orthogonal to `repo-docs-intelligence-bootstrap`. Do not re-introduce nested perspective folders (`depth/`, `coil/`, `mesh/`), `.re0/` ledgers, or overlapping Paperthin doc-sync skills (`re0-memo`, `re0-plan`, `ssotize`, `re0-readme`, `re0-upgrade`).
2. Keep `skills/sip/SKILL.md`, `skills/re0-loop/SKILL.md`, `skills/recap0/SKILL.md`, and `skills/nba/SKILL.md` as the only customized Paperthin wrappers; sync the 16 unpatched upstream Paperthin skills via `npm run sync:paperthin`. Treat any residual prose handoff mentions in those 16 unpatched skills (`ssotize`, `dedash`, `dedot`, `paperthin:scopechk`) as mapping to `repo-docs drift`, inline editing, or local `scopechk` rather than hand-patching upstream files.
3. Treat `tteggu87/DocTology` as the single source of truth for `skills/repo-docs-intelligence-bootstrap/`. Never hand-edit bundled `repo-docs` files here; mirror updates via `npm run sync:repo-docs` (which excludes `evals/` and `__pycache__/` and updates `UPSTREAM.json`).
4. Every Paperthin-derived `SKILL.md` must have quoted YAML frontmatter, matching `agents/openai.yaml` invocation flags, no em dashes, and the four sections (`Goal`, `Workflow`, `Rules`, `Verification`).
5. Keep `hooks/` fail-open, zero-noise outside `repo-docs`-marked repositories, invoked through `hooks/run.mjs` for cross-platform Python 3 resolution, with `hooks/session_orient.py` deduplicating workflow injection against `~/.claude/CLAUDE.md` (`<!-- docthin:start -->`), and keep `agents/repo-docs-reviewer.md` blocking direct write tools (`Edit`, `Write`, `NotebookEdit`) in `disallowedTools`.
6. Run `npm run check` and `npm test` after any edit.
