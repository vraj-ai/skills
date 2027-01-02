---
name: land
version: 3.0.0
description: Checks readiness of an open PR or stack, handles conflicts, stale approvals, failing checks and review threads, and watches CI when requested. For overnight requests to merge everything by morning, stops at the first unready PR. Merges only the verified bottom-up run with authority.
dependencies: [ship-record, design-principles]
argument-hint: "[PR-or-stack]"
recommended: false
---

# Land

Sole writer for merging open PRs bottom-up. When the user asks to land a PR or stack, that request is the merge grant for those PRs once required checks pass, an independent reviewer approves the current patch, and conflicts and review threads are resolved. Readiness checks and handoffs from `ship` grant no merge authority. Retarget and force-push still require explicit current authorization. Without authority report readiness and who must act.

## Work bottom-up

Reuse ship's task choice, including solo Small or Medium. For a new request run `vskills profile plan` with kind `land` per ship-record's `references/profiles.md`. Classify repairs as delivery. Only the lead opens or stacks PRs and merges the stack bottom-up. Integrate or supersede any worker PR before landing.

Read live dependencies, target branches, base and head SHAs, conflicts, threads, required checks and original approvals from the forge and compare them with Git. Repeat on resume and before retrying. Stop at an unexpected retarget even if the SHA matches.

Check record eligibility in ship-record's `references/record.md`. For readiness only on a single PR from an eligible solo Small fix or straightforward solo Medium task without a record, create none. Keep readiness-only checks read-only, including stacks. Otherwise reuse or create the record in Phase `land`, and require a successful checkpoint before merge, watch, stack or repair. Merge only on a stored `verdict check`.

Evaluate one layer at a time from the lowest unmerged PR. Only the contiguous verified run is eligible; stop at the first gap (the ceiling) and leave higher layers untouched.

## Confirm the reviewed patch

Only approval from a context that did not write the change counts. Confirm reviewer and reviewed revisions from the original review and compare against **both live forge SHAs**. Never infer approval from a green build or record alone.

For readiness only, if the stored verdict represents the current independent approval, run `verdict check`. Otherwise run `verdict compare` on the current original approval without writing to the record:

```sh
vskills record verdict compare --pr <n> --by <agent|bot|human>:<id> --at <reviewed-head> --reviewed-base <reviewed-base> --base <live-base> --head <live-head>
```

For authorized landing, add the genuine approval once and check before claiming readiness or merging:

```sh
vskills record verdict add <slug> --pr <n> --by <agent|bot|human>:<id> --at <reviewed-head> --base <reviewed-base>
vskills record verdict check <slug> --pr <n> --base <live-base> --head <live-head>
```

Only exit 0 with `verdict=current` passes. For missing objects, name the unavailable revisions and require a recheck after authorized recovery. Missing, legacy, changed or uncomputable verdicts require fresh independent review. Never substitute the local checkout for the forge head or relabel an old review.

## Clear and land

- Name conflicts, red checks, unresolved threads and weakened gates. Target 1–2 review rounds max and block only on live reproductions or real defects. For authorized repairs, rebase on the actual base, reproduce locally, verify with `vskills record verify` where applicable, obtain fresh review, and obey `design-principles` bounded repair (carry forward prior counts and evidence from ship; recover missing history before retrying).
- For an authorized merge or watch request, wait with the host watcher (`watch_pull_request` in T3 Code, then end the turn) and recheck after any wait or push. For readiness only, report pending checks without waiting.
- For stacks, follow [stack replay](references/stack.md) before the first merge or rewrite and after each parent lands.
- Merge one PR at a time with current authority, targeting the verified head, and confirm the forge reports merged into trunk.

For recorded work beyond readiness only, update Work and Next and run `vskills record checkpoint <slug>` (exit 0) after each merge or stop. Mark `done` only after every recorded PR has merged, or reconcile outside merges with `vskills record reconcile <slug>`. Report evidence per PR, the ceiling and what clears it. Re-enter from live state when new evidence arrives.
