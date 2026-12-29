# docthin

A curated, slim subset of [LilMGenius/paperthin](https://github.com/LilMGenius/paperthin) (20 skills instead of 45), adapted to pair cleanly with DocTology's `repo-docs-intelligence-bootstrap` workflow without duplicate ledgers or context bloat.

## Included skills (20)

| Role | Skills | Notes |
| --- | --- | --- |
| Pre-work gates (4) | `readback`, `scopechk`, `factchk`, `elon` | Confirm intent, scope, truth, and necessity before building |
| Design thinking (4) | `macrothink` (user), `multithink` (user), `crossthink`, `whychk` (user) | Break tunnel vision, borrow cross-domain mechanisms, adjudicate by evidence, stress-test choices |
| Post-change review (8) | `sip` *(patched)*, `shower`, `mandela`, `demock`, `debloat`, `re0-style`, `re0`, `detool` | `sip` integrates `repo-docs` (`review-packet`, `impact`, `drift`) and `demock`; `debloat` cuts slop; `re0-style` aligns diff to repo conventions |
| Strategic loop (4) | `re0-loop` *(patched)*, `recap0` *(patched)*, `hate` (user), `nba` | `re0-loop` layers real-surface Drive and keep/iterate/restart over `repo-docs loop`; `recap0` briefs from live state and `repo-docs` surfaces |

## What changed vs upstream paperthin

1. **`sip` (`skills/depth/sip/SKILL.md`)**:
   - Uses `repo_docs.py review-packet` as input for `shower` when `repo-docs` is present.
   - Replaces `ssotize` with read-only `repo_docs.py impact` + `drift` in `repo-docs` repos.
   - Adds `demock` for code, fallback, and configuration changes to close the anti-mock gap.
2. **`re0-loop` (`skills/coil/re0-loop/SKILL.md`)**:
   - Drops `re0-memo` and `.re0/iteration/` in favor of `repo-docs` (`verified_lessons` -> `harness.yaml` / `lessons.yaml`, `docs/evidence/`, `wiki/analyses/`).
   - Delegates tactical verification rounds to `repo_docs.py loop start/step --verify-impacted` while keeping real-surface Drive, `/hate` plan attack, and `keep / iterate / restart` decisions.
3. **`recap0` (`skills/coil/recap0/SKILL.md`)**:
   - Replaces `re0-memo` reads with `repo-docs` surfaces (`docs/evidence/`, `intelligence/policies/lessons.yaml`, `wiki/_meta/log.md`).
4. **Slimmed catalog**: Removed overlapping doc/release/upgrade skills (`re0-memo`, `re0-plan`, `re0-workflow`, `ssotize`, `re0-release`, `re0-upgrade`, etc.) to keep context overhead low.

## Verification

```bash
npm run check
npm test
```

## Syncing upstream updates

```bash
git fetch upstream main
git checkout upstream/main -- skills/depth/<skill-name>
npm run check && npm test
```

See [NOTICE](./NOTICE) and [LICENSE](./LICENSE) for MIT attributions.
