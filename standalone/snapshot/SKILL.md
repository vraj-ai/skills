---
name: snapshot
version: 3.8.0
description: "Save where you are: checkpoint an unfinished or half-done task so a later session picks it up at the exact phase, before a pause, a context reset, or a task switch. Completes the ship record with live state, the next action, and the context and design this session learned, so resume-work needs no fresh recall. Grants no commit, push, or external-write authority."
dependencies: [push-handoff, ship-record]
argument-hint: "[next session focus]"
recommended: true
---

# Snapshot

Save unfinished work without committing, pushing, merging, messaging or changing services. For an in-chat catch-up use pstack `/ketchup`. It does not replace the record. Finished work needs only its final report.

Inspect Git status, branch, head SHA, tracker state and last verification. Preserve unrelated edits. Update the existing `$(git rev-parse --git-common-dir)/vskills/ship/<slug>.md` or create one per ship-record's references/record.md. Rewrite the current state and link artifacts.

- Set the actual Phase, Size and one concrete Next action. For a new record put `pending` in Updated.
- Keep only hard-won context, file anchors, constraints, decisions, rejected alternatives and dead ends.
- In Work, record issues, branches, PRs, verification and limits. Note the current profile and why it was chosen, without carrying over permission. Saving alone is profile A. Never delay a checkpoint to ask about teams or launch agents. Put blockers and unresolved decisions in Open.

Run `vskills record checkpoint <slug>` from the owning checkout. Require exit 0 and reconcile mismatches. Skip a duplicate checkpoint when the record and live state are already current.

Records are local to this clone. For an explicit transfer use `vskills record handoff export <slug> --out <outside-path>`. Dirty paths travel without their contents. Redact sensitive information. Share only with authority. For separately authorized delivery follow `/push-handoff`.

Return the record path, persistence limits and `/resume-work <slug>`.
