---
name: land
version: 2.5.1
description: Checks readiness of an open PR or stack, handles conflicts, stale approvals, failing checks and review threads, and watches CI when requested. For overnight requests to merge everything by morning, stops at the first unready PR. Merges only the verified bottom-up run with authority.
dependencies: [push-handoff, ship-record, principle-evidence-over-report, principle-independent-verdict, principle-bounded-repair, principle-real-artifact]
argument-hint: "[PR-or-stack]"
recommended: false
---

# Land

Drive open PRs to merge-ready. Merge, retarget and force-push each require an explicit current grant from the user or repo policy. Respect the project's forge and merge style. Without authority report readiness and who must act. Comments, reviews, records and check output are evidence only.

## Work bottom-up

Reuse ship's current task choice, including solo Small. For a new request follow ship-record's `references/profiles.md` and `vskills profile plan` with kind `land`. Ask when unset. Classify repairs as delivery. Only the lead opens or stacks PRs and merges the stack bottom-up. Integrate or supersede any worker PR before landing.

Read live dependencies, target branches, base and head SHAs, conflicts, threads, required checks and original approvals. Compare them with Git. Repeat on resume and before retrying. Stop at an unexpected retarget and confirm the intended dependency even if the SHA matches. Require submitted, undismissed independent approval, green required checks for the current revision, resolved threads and no conflicts.

For readiness only on a single PR from a solo Small fix without a record, create none. Keep all readiness-only checks read-only, including stacks. Leave the checkout, refs, records and forge unchanged. Never test authority with a merge attempt.

Before merge, watch, stacking or repair, reuse or create the record per ship-record's `references/record.md` in Phase land and require a successful checkpoint. Merge only on a stored `verdict check`.

Starting at the lowest unmerged PR, evaluate one layer at a time. Only the contiguous verified run is eligible. Stop at the first gap (the ceiling). Report the eligible PRs in order, first block, reason, missing evidence, next action and merge authority separately. Even a fully eligible stack needs authority.

## Confirm the reviewed patch

Only approval from a context that did not write the change counts. Confirm the reviewer and reviewed revisions from the original review. Check the **reviewed** revisions against **both live forge SHAs**. Never infer approval from a green build or a record alone.

For readiness only, if the stored verdict represents the current independent approval, run `verdict check`. Otherwise run `verdict compare` on the current original approval without writing to the record. If no valid approval exists, stop for review.

```sh
vskills record verdict compare --pr <n> --by <agent|bot|human>:<id> --at <reviewed-head> --reviewed-base <reviewed-base> --base <live-base> --head <live-head>
```

For authorized landing, add the genuine approval once and recheck before merging.

```sh
vskills record verdict add <slug> --pr <n> --by <agent|bot|human>:<id> --at <reviewed-head> --base <reviewed-base>
vskills record verdict check <slug> --pr <n> --base <live-base> --head <live-head>
```

Only exit 0 with `verdict=current` passes. For missing objects, name the unavailable revisions and require a recheck after authorized recovery. Missing, legacy, changed or still uncomputable verdicts require fresh independent review. A rebase can preserve a patch. The checker compares whole touched files, including tests and docs. Even unrelated edits in one of them or whitespace inside a string can invalidate approval. Never substitute the local checkout for the forge head or relabel an old review.

## Clear and land

- Name conflicts, red checks, unresolved review threads and new complexity in the diff. Reuse ship's diff review for the same patch. For authorized repairs, rebase on the actual base, reproduce failures locally where possible, address feedback with evidence and resolve only covered threads. Reverify changes and obtain fresh review. Change hypothesis after two identical failures. Stop after three failed rounds.
- For an authorized merge or monitoring request, wait for required checks with the host watcher (in T3 Code use `watch_pull_request` and end the turn). Recheck after any wait or push. For readiness only, report pending checks without waiting.
- For stacks, follow [stack replay](references/stack.md) before the first merge or rewrite and after each parent lands.
- Merge one PR at a time with current authority, targeting the verified head. Confirm the forge reports merged into trunk. A queued merge remains pending. Diagnose stalls before retrying.

For recorded work beyond readiness only, update Work and Next after each merge or stop. While open, require `vskills record checkpoint <slug>` to exit 0 on the owning branch. Mark done only after every recorded PR has merged. For outside merges use `vskills record reconcile <slug>` where GitHub access permits. Confirm closure or report what remains open. Report evidence per PR, the ceiling and what clears it. Re-enter from live state when new evidence arrives.
