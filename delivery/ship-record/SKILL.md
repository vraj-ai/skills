---
name: ship-record
version: 2.7.0
description: Validates a stale ship record, checks branch and head drift, attests Git state, compares review verdicts and imports or exports handoffs. For direct record operations or diagnostics across delivery skills.
dependencies: []
recommended: false
argument-hint: "[slug]"
---

# Ship record

Owns the [local record format](references/record.md) and checker. Delivery skills decide when to act. Setup and ship share [delivery preferences](references/personalize.md). Consult [task profiles](references/profiles.md) once per new task. A record operation alone never starts a task or grants dispatch authority.

## Commands

```sh
vskills record              # every open record
vskills record <slug>       # one record, any phase
```

`vskills record` is the CLI's passthrough: it resolves the installed ship-record script and runs it with the arguments given, so the same command works on every host and install root. When the vskills CLI is not on PATH, fall back to `node <install-root>/ship-record/scripts/ship-record.mjs` with `<install-root>` written out in full — Windows shells do not expand `~` for `node`.

A record is valid when it carries `Phase`, `Size`, `Updated`, and `Next`, its phase and size are known values, and `Updated` matches `<ISO time>, <branch> at <head SHA>, <worktree>` with a parseable time.

## Checkpoint and resume

- Create the directory and record per [references/record.md](references/record.md). Start Updated as `pending`. Run `vskills record checkpoint <slug>` to attest from Git, observe dirty and upstream state, and check the result. Require exit 0.
- Start with `vskills record check <slug> --summary`. Use `--json` instead for full paths and positions. Both compare the current checkout with the imported source and linked local observation separately. Follow the [recovery limits](references/record.md) for unknowns. Prior proof is historical.
- Add `--require head` to require the checked-out branch and tip to match the record. Exit 3 means head or branch drift, 1 invalid or missing record data, 2 usage or tool failure. Missing edits can still return 0. Never overwrite evidence to make a check pass.
- `observe` alone writes `<slug>.observed.json` without editing the record. See [optional hooks](references/hooks.md). `attest` updates Updated and Peak without capturing dirty state.

## Reconcile

`vskills record reconcile [slug] [--dry-run]` asks GitHub about records in `land` and marks one done only when every PR it mentions has merged into the default branch and the branch holds no later commit or edit. Everything else stays open with the reason. It changes local records only and needs a signed-in `gh`. Exit 1 means a lookup failed.

## Verify

`vskills record verify [--allow-zero-tests] -- <command> [args...]` runs a verification command inside a fail-closed checkout guard. It rejects unresolved merge conflicts, fails with exit 3 if `HEAD`, index, tracked diffs or untracked files mutate during the run, and fails with exit 4 if a passing command reports zero executed tests (unless `--allow-zero-tests` is passed explicitly).

## Verdicts

Use land's `verdict add` for a genuine independent approval. `verdict check <slug> --pr <n> --base <live-base> --head <live-head>` compares the whole PR patch using `v3` fingerprints of changed paths, modes and full before/after object IDs. This includes whitespace and binary changes. A rebase that changes other lines in a touched file also needs review. The caller supplies both forge revisions and confirms the original approval independently. Only exit 0 with `verdict=current` passes. Stored revisions must resolve to the recorded fingerprint. Missing objects or legacy IDs cannot pass.

For readiness only on one eligible solo Small or Medium PR with no record, `verdict compare --pr <n> --by <kind:id> --at <reviewed-head> --reviewed-base <rev> --base <live-base> --head <live-head>` runs the same patch comparison read-only from the review's own revisions. It stores nothing; a merge still needs a record and a stored `verdict check`.

## Handoff

`handoff export <slug> --out <outside-path>` writes the record and captured position, including paths and fingerprints without file contents. Both directions refuse suspected credentials (exit 4). Inspect before sharing. Export refuses paths inside the checkout. Without `--out` it prints to stdout.

`handoff import <slug> --from <file>` preserves the source separately, leaves local observations alone and backs up replaced copies. Exit 3 preserves a newer or invalid receiver record or conflicting source evidence. Compare before replacing anything. Recover missing edits before attesting. Treat imported permissions and approvals as unverified.
