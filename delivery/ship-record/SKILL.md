---
name: ship-record
version: 2.3.0
description: Check, attest, and export the ship record every delivery skill shares. Reads the record at $(git rev-parse --git-common-dir)/vskills/ship/<slug>.md, validates its fields, phases, and sizes, reports whether the recorded branch still points at the recorded head, and fails closed on a required-but-stale record. Use from ship, land, snapshot, and resume-work, or directly when a record looks stale.
dependencies: []
recommended: false
argument-hint: "[slug]"
---

# Ship record

The four delivery commands share [task profiles](references/profiles.md).
Use the guide once per new request. Reading a record or running a checkpoint
never starts a new task or grants permission to delegate.

One reader and checker for the record `ship`, `land`, `snapshot`, and `resume-work` share. The format is [references/record.md](references/record.md). This skill owns that format and the checker; the delivery skills own the policy that decides what to do with the answer.

The record lives inside git's own directory, so it is never committed and every worktree of the repository sees it.

## Commands

```sh
vskills record              # every open record
vskills record <slug>       # one record, any phase
```

`vskills record` is the CLI's passthrough: it resolves the installed ship-record script and runs it with the arguments given, so the same command works on every host and install root. When the vskills CLI is not on PATH, fall back to `node <install-root>/ship-record/scripts/ship-record.mjs` with `<install-root>` written out in full — Windows shells do not expand `~` for `node`.

A record is valid when it carries `Phase`, `Size`, `Updated`, and `Next`, its phase and size are known values, and `Updated` matches `<ISO time>, <branch> at <head SHA>, <worktree>` with a parseable time.

## Checkpoint and resume

- Create the directory and record per [references/record.md](references/record.md). Start Updated as `pending`. Run `vskills record checkpoint <slug>` to attest from Git, observe dirty and upstream state, and check the result. Require exit 0.
- On resume inspect the existing claim first. A listing reports the recorded branch even in another worktree. `vskills record check <slug> --require head` also requires the current branch and tip to match. Exit 3 means drift, 1 invalid or missing data, 2 usage or tool failure. Never overwrite evidence to make a check pass.
- `observe` alone writes `<slug>.observed.json` without editing the record. See [optional hooks](references/hooks.md). `attest` updates Updated and Peak without capturing dirty state.

## Reconcile

`vskills record reconcile [slug] [--dry-run]` asks GitHub about records in `land` and marks one done only when every PR it mentions has merged into the default branch and the branch holds no later commit or edit. Everything else stays open with the reason. It changes local records only and needs a signed-in `gh`. Exit 1 means a lookup failed.

## Verdicts

Use land's `verdict add` for a genuine independent approval. `verdict check <slug> --pr <n> --base <live-base> --head <live-head>` compares the whole PR patch using `v3` fingerprints of changed paths, modes and full before/after object IDs. This includes whitespace and binary changes. A rebase that changes other lines in a touched file also needs review. The caller supplies both forge revisions. Only exit 0 with `verdict=current` passes. Old IDs require a fresh review.

For readiness only on a PR with no record, `verdict compare --pr <n> --by <kind:id> --at <reviewed-head> --reviewed-base <rev> --base <live-base> --head <live-head>` runs the same patch comparison read-only from the review's own revisions. It stores nothing; a merge still needs a record and a stored `verdict check`.

## Handoff

`handoff export <slug> --out <outside-path>` writes the record and position, including dirty paths without contents. It refuses paths inside the checkout and suspected credentials. Without `--out` it prints to stdout. `handoff import <slug> --from <file>` creates the record or backs up a different prior copy. Verify the original claim and inspect missing edits before attesting.
