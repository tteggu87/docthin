---
name: sip
description: "After you create or change code, docs, or a skill, taste-test it with independent clarity, truth, drift, anti-mock, and cleanup checks before calling it done. Use right after writing or editing anything, before committing, finalizing, or handing off."
---

Taste-test what you just made with independent clarity, truth, drift, anti-mock, and cleanup checks before calling it done.

## Goal

Your judgment of a thing is most biased right after you make it. `sip` runs independent clarity, truth, consistency, anti-mock, and cleanup checks on an artifact or change you just produced, so verification does not rest on in-session confidence. It works both in `repo-docs` repositories (reusing `review-packet`, `impact`, and `drift` instead of duplicating them) and in ordinary repositories.

## Workflow

Run the steps in this order.

1. **Cold read.** If `repo_docs.py` is available in the repository, run `repo_docs.py review-packet` (read-only) first so the change surface and `completeness_gaps` are explicit. Then call the Skill tool with "shower" and hand it the focused artifact or review packet (without your intent or session history) for a zero-context cold read. When running in Claude Code on a `repo-docs` full-gate change, you may also delegate the independent `review-packet` / `drift` / feature-invariant audit to the read-only `@agent-docthin:repo-docs-reviewer` subagent before `gate --finalize`.
2. **Truth.** Call the Skill tool with "factchk" for claims grounded in external reality, and call it separately with "mandela" for any eval, metric, benchmark, or experiment. Skip this step when the change has neither kind of content.
3. **Consistency and drift.** In a `repo-docs` repository, run `repo_docs.py impact` and `repo_docs.py drift` (read-only) to check affected docs, contracts, entrypoints, and `completeness_gaps`, and report any drift findings. Outside a `repo-docs` repository, inspect directly related sibling docs for contradictions or duplication (never edit unrelated files without approval).
4. **Anti-mock reality check.** When the change touches live code paths, error handling, fallbacks, service or environment configuration, or deployed artifacts, call the Skill tool with "demock" on the changed scope to catch fakes, stubs, swallowed failures, and development defaults that green tests miss. Skip for pure prose or documentation edits.
5. **Portability.** Call the Skill tool with "detool" only when the artifact claims portability, tool-neutrality, stack-agnostic durability, or cross-agent reuse. Skip for provenance, operational notes, repo-specific runbooks, and anything making no such claim.
6. **Tidy.** Call the Skill tool with "re0" on changed durable docs so they read as a clean v0 with no traces of patching. Skip when no durable doc was edited.
7. **Apply and hand over.** Return all findings to the author session, which applies each fix or defers it with a stated reason, then hands the artifact over (or proceeds to `repo_docs.py gate --finalize` when running a full-gate closeout).

## Rules

- Use the named skills; never reimplement their checks inline. `shower` covers clarity, `factchk` and `mandela` truth, `repo-docs` (`impact`/`drift`) consistency, `demock` real-path integrity, `detool` portability claims, and `re0` doc cleanup.
- `sip` orchestrates and reports findings; fixes are applied deliberately by the author session (and any `demock` code fix still requires explicit human approval and a failing-first test per `demock`'s contract).
- Skip any check that plainly does not apply or whose skill is not installed, and state every skip with its reason.
- Stop at the artifact: never stage, commit, push, or silently run `gate --finalize` from inside `sip`.
- Call only model-invoked skills. Never call a user-invoked skill (such as `hate`, `macrothink`, or `multithink`) through the Skill tool.

## Verification

Before handing over, confirm:

1. Every applicable check actually ran (`shower`, `factchk`/`mandela`, `repo-docs` `impact`/`drift`, `demock`, `detool`, `re0`); an informal glance does not count.
2. Every skipped check has an explicit reason.
3. Either the artifact improved as a result (a diff exists), or every check that ran found nothing and the clean report plus skip list is handed over unchanged.
