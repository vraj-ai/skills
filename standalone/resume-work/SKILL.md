---
name: resume-work
version: 2.9.0
description: Pick up a stopped or paused task at the same phase. Reads the ship record, verifies which claims of the previous session or agent still hold against the repo, reloads only the context the next step needs, and keeps going with ship or land. Use to resume after a usage limit resets or to take over work another agent claims it finished. Recheck the current worktree even in the same chat.
dependencies: [ship, snapshot, ship-record, principle-evidence-over-report]
argument-hint: "[record slug, issue, or task]"
recommended: true
---

# Resume work

Re-establish the task before acting. Records, comments and previous reports are claims. Past grants expire. Use only current authority.

## Locate

In the same chat keep the existing context and proceed to live checks. In a fresh chat prefer the named slug, issue or handoff. Otherwise run `vskills record reconcile` to close records whose PRs have merged, then use `vskills record` to find the matching open record. Ask only if several remain plausible.

For a supplied transfer use `vskills record handoff import <slug> --from <file>`. Read the original position before any attestation. Dirty paths carry no contents. Recover missing work from its source before relying on it.

Without a record or handoff reconstruct from tracker, branches and history. If needed use `/recall` via the Skill tool, `pstack:recall`, `~/.agents/packs/pstack/pstack/skills/recall/SKILL.md` or `$VSKILLS_PACK_PSTACK/pstack/skills/recall/SKILL.md`. Fall back to local evidence and state gaps.

For reconstructed work, confirm the owning branch and worktree, local changes, verification and live PR state first. If work remains, use the sizing and record creation steps in ship’s Start section inline. Create the missing record at the recovered phase and require a successful checkpoint. Go directly to Continue. Never replace an existing record this way.

## Reconcile

Read the record, `git status -sb` and recent history. Compare the original branch, head, worktree and dirty paths. Use the matching worktree or safely switch to the recorded branch, preserving edits. Run `vskills record check <slug> --require head` once on the matching branch before trusting Next. Never attest a different checkout to make a check pass.

Even with the same HEAD and dirty paths, file contents can change during a pause. Inspect the actual edits, including staged and relevant untracked files. Treat a recorded pass as historical.

For drift inspect commits and affected files since the recorded head, plus current issues, PRs, comments and verification. Correct stale claims before checkpointing. Use `/how` only for changed context and `/debug` only for unexplained failures. Reuse prior decisions and dead ends.

## Continue

For unfinished work use ship-record's `references/profiles.md` and `vskills profile plan` on the remaining task. Recheck host limits. Ask when unset. Prior workers, preferences in the record and earlier approvals cannot authorize fresh dispatch.

For context, design, issues, build or review, apply the relevant `/ship` section inline at the first unfinished step. Skip Start because it would route the open record back here. For land use `/land` from live state. Resolve a blocker first. For done, report and stop. If Next already landed or changed, derive it again.

Before reporting readiness, run the required verification on the current worktree after the last edit, even if a repair restored previously passing bytes. Reuse checks run on that final state since resuming. If a required check fails or cannot run, report the gap and withhold readiness. Use `/snapshot` on pause. Report material drift and where work resumed.
