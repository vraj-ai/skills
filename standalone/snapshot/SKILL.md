---
name: snapshot
version: 3.11.0
description: Saves where an unfinished task stands locally. Checkpoints a half-done change, decisions, evidence and next action for a later session before a pause, context reset or task switch. Grants no push authority.
dependencies: [push-handoff, ship-record]
argument-hint: "[next session focus]"
recommended: true
---

# Snapshot

Save unfinished work without committing, pushing, merging, messaging or changing services. For an old thread summary use `catchup` and stop without saving. For a recap since the last message use pstack `/ketchup`. It does not replace the record. Finished work needs only its final report.

Inspect Git status, branch, head SHA, actual edits, available tracker state and last verification. Reconcile any existing record with the owning checkout before editing it. Preserve unrelated edits. Update the existing `$(git rev-parse --git-common-dir)/vskills/ship/<slug>.md` or create one per ship-record's references/record.md. Rewrite the current state and link artifacts.

- Set the actual Phase, Size and one concrete Next action. For a new record put `pending` in Updated.
- Keep only hard-won context, file anchors, constraints, decisions, rejected alternatives and dead ends.
- In Work, record issues, branches, PRs, verification and limits. For ongoing repairs include total rounds, consecutive stalls and the last evidence. Note the current profile and why it was chosen, without carrying over permission. Saving alone is profile A. Never delay a checkpoint to ask about teams or launch agents. Put blockers and unresolved decisions in Open.

Run `vskills record checkpoint <slug>` from the owning checkout. Require exit 0 and reconcile mismatches. Skip a duplicate checkpoint only when record and observation are current. Matching dirty paths cannot prove matching contents. An observation alone never saves decisions or Next.

Records are local to this clone. For an explicit transfer use `vskills record handoff export <slug> --out <outside-path>`. Dirty paths travel without their contents. Redact sensitive information before export. Check the resulting file before sharing. Share only with authority. For separately authorized delivery follow `/push-handoff`.

Return the record path, persistence limits and `/resume-work <slug>`.
