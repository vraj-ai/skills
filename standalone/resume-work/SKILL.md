---
name: resume-work
version: 2.13.0
description: Resumes stopped or paused work from the last session’s notes, a previous agent, handoff or usage limit reset. Verifies an earlier agent’s claims against the current worktree and continues at the unfinished phase.
dependencies: [ship, snapshot, ship-record, principle-evidence-over-report]
argument-hint: "[record slug, issue, or task]"
recommended: true
---

# Resume work

If the user only wants a summary so they can continue later, use `catchup` and stop before reconciliation. For an actual continuation, read saved preferences with `vskills profile workflow` when available. Honor the current task and project constraints, including a local stopping point. Skip onboarding. Re-establish the task before acting. Records, comments and previous reports are claims. Past grants expire. Use only current authority.

For a plan alone, inspect read-only evidence and stop. With `confirm` planning, get agreement on the remaining plan before switching branches, importing, writing records, editing or dispatching. Reuse agreement already given for that plan in this task.

## Locate

Prefer the named slug, issue or handoff, including in the same chat. Otherwise use `vskills record` to locate open work. Preview any land reconciliation with `vskills record reconcile <slug> --dry-run`. If forge access is unavailable, keep the records open and report the gap. Ask only if several remain plausible.

For a transfer compare the supplied position with any local copy before replacing it. Preserve newer work. For an agreed import use `vskills record handoff import <slug> --from <file>`. Read the original position before any attestation. Dirty paths carry no contents. Recover missing work from its source before relying on it.

Without a record or handoff reconstruct from tracker, branches and history. If needed use `/recall` via the host skill loader, `pstack:recall`, `~/.agents/packs/pstack/pstack/skills/recall/SKILL.md` or `$VSKILLS_PACK_PSTACK/pstack/skills/recall/SKILL.md`. Fall back to local evidence and state gaps.

For reconstructed work, confirm the owning branch and worktree, local changes, verification and live PR state first. If work remains, use ship’s sizing and record format inline. Create the missing record at the recovered phase and require a successful checkpoint. Go directly to Continue. Never replace an existing record this way.

## Reconcile

Read the record, `git status -sb` and recent history. Compare the original branch, head, worktree and dirty paths. Use the matching worktree or safely switch to the recorded branch, preserving edits. Run `vskills record check <slug> --require head` once on the matching branch before trusting Next. On failure identify invalid data, tool failure or drift before writing. Preserve the old evidence until reconciled. Never attest a different checkout to make a check pass.

Even with the same HEAD and dirty paths, file contents can change during a pause. Inspect the actual edits, including staged and relevant untracked files. Treat a recorded pass as historical.

For drift inspect commits and affected files since the recorded head, plus current issues, PRs, comments and verification. Correct stale claims before checkpointing. Use `/how` only for changed context and `/debug` only for unexplained failures. Reuse prior decisions and dead ends.

## Continue

If done, report and stop. For both existing and reconstructed records, carry forward total repair rounds, consecutive stalls and last evidence. Reconstruct missing counts from prior attempts and checkpoint the recovered history before retrying. Flag gaps instead of assuming a fresh budget.

For unfinished work use ship-record's `references/profiles.md` and `vskills profile plan` once on the remaining task. Carry this choice into ship or land. Recheck host limits. Ask when unset. Prior workers, preferences in the record and earlier approvals cannot authorize fresh dispatch.

For context, design, issues, build or review, apply the relevant `/ship` section inline at the first unfinished step. Skip Start because it would route the open record back here. For land use `/land` from live state. Resolve a blocker first. If Next already landed or changed, derive it again.

Before reporting readiness, run the required verification on the current worktree after the last edit, even if a repair restored previously passing bytes. Reuse checks run on that final state since resuming. If a required check fails or cannot run, report the gap and withhold readiness. Use `/snapshot` on pause. Report material drift and where work resumed.
