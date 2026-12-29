# docthin agent guide

`docthin` maintains a slim, `repo-docs`-compatible subset of 20 skills adapted from `LilMGenius/paperthin`, paired with optional Claude Code plugin hooks and a read-only reviewer subagent.

## Rules

1. Keep the skill set lean and orthogonal to `repo-docs-intelligence-bootstrap`. Do not re-introduce `.re0/` ledgers or overlapping doc-sync skills (`re0-memo`, `re0-plan`, `ssotize`, `re0-readme`, `re0-upgrade`).
2. Keep `skills/depth/sip/SKILL.md`, `skills/coil/re0-loop/SKILL.md`, `skills/coil/recap0/SKILL.md`, and `skills/coil/nba/SKILL.md` as the only customized wrappers; pull other upstream skill updates cleanly via `git checkout upstream/main -- skills/...`.
3. Every `SKILL.md` must have quoted YAML frontmatter, matching `agents/openai.yaml` invocation flags, no em dashes, and the four sections (`Goal`, `Workflow`, `Rules`, `Verification`).
4. Keep `hooks/` fail-open, zero-noise outside `repo-docs`-marked repositories, invoked through `hooks/run.mjs` for cross-platform Python resolution, and keep `agents/repo-docs-reviewer.md` strictly read-only (`disallowedTools` blocking write tools).
5. Run `npm run check` and `npm test` after any edit.
