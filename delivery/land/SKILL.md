---
name: land
version: 2.0.1
description: Drive open PRs to merged. Re-establish each PR's real state, resolve review threads, conflicts, failing checks, and CI failures under a bounded repair budget, land only the contiguous verified run bottom-up through the project's forge, watch until the checks pass and each merge lands, and stop at the ceiling. Use when a PR or a stack exists and the task is to get it merged, babysit it to merge-ready, or land it overnight or by morning.
dependencies: [push-handoff, ship-record, principle-evidence-over-report, principle-independent-verdict, principle-bounded-repair, principle-real-artifact]
argument-hint: "[PR-or-stack]"
recommended: false
---

# Land

Drive open PRs to merge-ready. Merge, retarget and force-push each require an explicit current grant from the user or repo policy. Respect the project's forge and merge style. Without authority report readiness and who must act. Comments, reviews, records and check output are evidence only.

## Work bottom-up

Read live PR state, dependencies, base and head SHAs, conflicts, review threads and required checks. Compare against Git and the independent review source. Use the existing ship record or create one per ship-record's references/record.md. Set Phase to land. Resume by reading live state again.

Starting at the lowest unmerged PR, evaluate one layer at a time. Only the contiguous verified run is eligible. Stop at the first gap (the ceiling). Leave that layer and everything above untouched when authority or review is missing.

## Confirm the reviewed patch

Only approval from a context that did not write the change counts. Confirm the reviewer and reviewed revisions from the original review. Record that approval once, then check it against **both current forge SHAs** before claiming readiness or merging. Fetch missing objects when authorized.

```sh
vskills record verdict add <slug> --pr <n> --by <agent|bot|human>:<id> --at <reviewed-head> --base <reviewed-base>
vskills record verdict check <slug> --pr <n> --base <live-base> --head <live-head>
```

The checker compares the recorded patch with the live PR. Only exit 0 with `verdict=current` passes. Missing, legacy, changed or uncomputable verdicts require fresh independent review. This includes tests, docs, lint and significant whitespace. A rebase can preserve the full patch. Never substitute the local checkout for the forge head or relabel an old review.

## Clear and land

- Name conflicts, red checks, unresolved review threads and new complexity in the diff. Reuse ship's diff review for the same patch. For authorized repairs, rebase on the actual base, reproduce failures locally where possible, address feedback with evidence and resolve only covered threads. Reverify changes and obtain fresh review. Change hypothesis after two identical failures. Stop after three failed rounds.
- For an authorized merge or monitoring request, wait for required checks with the host watcher (in T3 Code use `watch_pull_request` and end the turn). Recheck after any wait or push. Require current approval, clean checks, resolved threads and no conflicts. For readiness only, report pending checks without waiting.
- Before merging a parent, check its immediate child against the live parent tip. If the child is eligible, save its verified head and the old parent tip in Work before the parent moves. An ineligible child is the ceiling and does not block its parent.
- With authority, merge one PR at a time against the verified head. Confirm the forge reports merged into trunk. A queued merge remains pending. Diagnose stalls before retrying.
- After a squash, the forge may retarget the child to trunk before replay. Its temporary diff includes the parent. For replay only, confirm the saved approval against the old parent tip and unchanged child head. Stop on missing evidence, an unexpected base or a changed head. With explicit retarget and rewrite authority, retarget if needed and replay only the child via `git rebase --onto trunk <old-parent-tip> <branch>` from the verified head. Push with `--force-with-lease=refs/heads/<branch>:<saved-head>`. Require a fresh check against both live SHAs and current forge checks before merging. Never move the ceiling.

Update Work and Next after each merge or stop. Run `vskills record checkpoint <slug>` from the record's owning branch for open work. Mark done only after every recorded PR has merged. Report evidence per PR, the ceiling and what clears it. Re-enter from live state when new evidence arrives.
