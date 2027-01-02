---
name: resume-work
version: 3.0.0
description: Resumes stopped or paused work from the last session’s notes, a previous agent, handoff or usage limit reset. Verifies an earlier agent’s claims against the current worktree and continues at the unfinished phase.
dependencies: [ship, snapshot, ship-record, design-principles, empirical-research]
argument-hint: "[record slug, issue, or task]"
recommended: true
---

# Resume work

If the user only wants a summary so they can continue later, use `catchup` and stop before reconciliation. For an actual continuation, read `vskills profile workflow` when available, honor current constraints and skip onboarding. Records, comments and previous reports are claims; past grants expire.

For a plan alone, inspect read-only evidence and stop. With `confirm` planning, get agreement on the remaining plan before switching branches, importing, writing records, editing or dispatching.

## Locate

For “keep going” in an active task, inspect the last operation and any running job first; continue in place if clear, or check for a completed/partial effect after interruption before retrying. A pause for later is a save request.

Prefer the named slug, issue or handoff. Otherwise run `vskills record` to find open work and preview land reconciliation with `vskills record reconcile <slug> --dry-run`. Ask only if several remain plausible.

For a transfer compare the supplied position with any local copy before replacing it, preserving newer work. Import an agreed bundle with `vskills record handoff import <slug> --from <file>` and inspect the original position before attesting.

Without a record or handoff reconstruct from tracker, branches and history. Use `/recall` via the host skill loader, `pstack:recall`, `~/.agents/packs/pstack/pstack/skills/recall/SKILL.md` or `$VSKILLS_PACK_PSTACK/pstack/skills/recall/SKILL.md` if available; otherwise fall back to local evidence and state gaps. Confirm owning branch, worktree, edits, verification and live PR state, then create and checkpoint the missing record at the recovered phase before continuing.

## Reconcile

Start with `vskills record check <slug> --summary --require head`, `git status -sb` and recent history (read the full record or `--json` for omissions or conflicts). Use the matching worktree or safely switch to the recorded branch while preserving edits. On failure identify invalid data, tool failure or drift before writing — never attest a different checkout to make a check pass.

Even with the same HEAD and dirty paths, file contents can change during a pause. Compare the source, last local observation and current checkout separately; keep overlapping edits (including index-only drafts) intact and treat recorded passes as historical. For drift inspect commits, affected files, issues, PRs and verification; use `/how` only for changed context and `empirical-research` for unexplained failures.

## Continue

If done, report and stop. For both existing and reconstructed records, carry forward total repair rounds, consecutive stalls and last evidence per `design-principles`. Reconstruct missing counts from prior attempts and checkpoint the recovered history before retrying. Flag gaps instead of assuming a fresh budget.

Run `vskills profile plan` once on the remaining work per ship-record's `references/profiles.md`. Carry this choice into ship or land; prior approvals never authorize fresh dispatch.

For context, design, issues, build or review, apply `/ship` inline at the first unfinished step (skip Start). For land use `/land` from live state. Resolve blockers first.

Before reporting readiness, run required verification on the current worktree after the last edit (using `vskills record verify` where applicable). If a required check fails or cannot run, withhold readiness. Use `/snapshot` on pause. Report material drift and where work resumed.
