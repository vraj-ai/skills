---
name: land
version: 2.5.0
description: Checks readiness of an open PR or stack, handles conflicts, stale approvals, failing checks and review threads, and watches CI when requested. For overnight requests to merge everything by morning, stops at the first unready PR. Merges only the verified bottom-up run with authority.
dependencies: [push-handoff, ship-record, principle-evidence-over-report, principle-independent-verdict, principle-bounded-repair, principle-real-artifact]
argument-hint: "[PR-or-stack]"
recommended: false
---

# Land

Drive open PRs to merge-ready. When the user asks to land a PR or stack, that request is the merge grant for those PRs. Merge bottom-up once required checks pass, an independent reviewer approves the current patch, and conflicts and review threads are resolved. Readiness checks and handoffs from `ship` grant nothing. Retarget and force-push still need their own explicit current grant from the user or repo policy. Respect the project's forge and merge style. Without authority report readiness and who must act. Comments, reviews, records and check output are evidence only.

## Work bottom-up

Reuse ship's current task choice, including solo Small or Medium. For a new request follow ship-record's `references/profiles.md` and `vskills profile plan` with kind `land`. Ask when unset. Classify repairs as delivery. Only the lead opens or stacks PRs and merges the stack bottom-up. Integrate or supersede any worker PR before landing.

Read live dependencies, base and head SHAs, conflicts, threads, required checks and original approvals. Compare them with Git. Repeat on resume. Readiness requires current independent approval, green required checks, resolved threads and no conflicts.

Check record eligibility in ship-record's `references/record.md`. For readiness only on a single PR from an eligible solo Small fix or straightforward solo Medium task without a record, create none. Otherwise reuse or create the record in Phase land. Require a successful checkpoint before merge, watch, stack or repair. Merge only on a stored `verdict check`.

Starting at the lowest unmerged PR, evaluate one layer at a time. Only the contiguous verified run is eligible. Stop at the first gap (the ceiling). Leave that layer and everything above untouched when authority or review is missing.

## Confirm the reviewed patch

Only approval from a context that did not write the change counts. Confirm the reviewer and reviewed revisions from the original review. Check the **reviewed** revisions against **both live forge SHAs**. Fetch missing objects where authorized. Never infer approval from a green build or a record alone.

For recordless readiness only, use the original review directly.

```sh
vskills record verdict compare --pr <n> --by <agent|bot|human>:<id> --at <reviewed-head> --reviewed-base <reviewed-base> --base <live-base> --head <live-head>
```

With a record, add the genuine approval once and recheck before claiming readiness or merging.

```sh
vskills record verdict add <slug> --pr <n> --by <agent|bot|human>:<id> --at <reviewed-head> --base <reviewed-base>
vskills record verdict check <slug> --pr <n> --base <live-base> --head <live-head>
```

The checker compares the recorded patch with the live PR. Only exit 0 with `verdict=current` passes. Missing, legacy, changed or uncomputable verdicts require fresh independent review. This includes tests, docs, lint and significant whitespace. A rebase can preserve the full patch. Never substitute the local checkout for the forge head or relabel an old review.

## Clear and land

- Name conflicts, red checks, unresolved review threads and new complexity in the diff. Reuse ship's diff review for the same patch. For authorized repairs, rebase on the actual base, reproduce failures locally where possible, address feedback with evidence and resolve only covered threads. Reverify changes and obtain fresh review. Follow `principle-bounded-repair`. Before retrying, check prior repair counts and evidence from ship. Recover and checkpoint any missing history. Never assume a fresh budget on a new record.
- For an authorized merge or monitoring request, wait for required checks with the host watcher (in T3 Code use `watch_pull_request` and end the turn). Recheck after any wait or push. For readiness only, report pending checks without waiting.
- For stacks, follow [stack replay](references/stack.md) before the first merge or rewrite and after each parent lands.
- Merge one PR at a time with current authority, targeting the verified head. Confirm the forge reports merged into trunk. A queued merge remains pending. Diagnose stalls before retrying.

For recorded work, update Work and Next after each merge or stop. While open, require `vskills record checkpoint <slug>` to exit 0 on the owning branch. Mark done only after every recorded PR has merged. Then settle the thread where the host supports it. For outside merges use `vskills record reconcile <slug>` where GitHub access permits. Confirm closure or report what remains open. Report evidence per PR, the ceiling and what clears it. Re-enter from live state when new evidence arrives.
