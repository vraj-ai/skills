---
name: snapshot
version: 4.0.0
description: Saves where an unfinished task stands locally. Checkpoints a half-done change, decisions, evidence and next action for a later session before a pause, context reset or task switch. Grants no push authority.
dependencies: [ship-record]
argument-hint: "[next session focus]"
recommended: true
---

# Snapshot

Save unfinished work locally without committing, pushing, merging, messaging or changing services. For an old thread summary use `catchup` and stop without saving. For a recap since the last message use pstack `/ketchup`. It does not replace the record. Finished work needs only its final report.

“Pause and resume later” means save now. Respect any excluded workstream and check the last operation's outcome (including running or partly published jobs) without restarting, cancelling or replaying them.

Inspect Git status, branch, head SHA, actual edits, available tracker state and last verification. Reconcile any existing record with the owning checkout before editing it. Preserve unrelated edits. Update the existing `$(git rev-parse --git-common-dir)/vskills/ship/<slug>.md` or create one per ship-record's `references/record.md`.

- Set the actual Phase, Size and one concrete Next action. For a new record put `pending` in Updated.
- For complex recovery, put short `- Owner:`, `- Artifact:`, `- Attempts:`, `- Proof:` and `- Limits:` lines in Work as needed. Distinguish the usable build from newer source. Include the last failed approach, remaining budget, required check, missing evidence and any machine constraint. Link detail. Never copy credentials or grants.
- Keep only hard-won context, file anchors, constraints, decisions, rejected alternatives and dead ends.
- In Work, record issues, branches, PRs, verification and limits. For ongoing repairs include total rounds, consecutive stalls and last evidence. Note the current profile without carrying over permission. Saving alone is profile A — never delay a checkpoint to ask about teams or launch agents. Put blockers and unresolved decisions in Open.

Run `vskills record checkpoint <slug>` from the owning checkout and require exit 0. Reconcile mismatches. Skip a duplicate checkpoint only when record and observation are current. Matching dirty paths cannot prove matching contents.

Records are local to this clone. For an explicit transfer use `vskills record handoff export <slug> --out <outside-path>`. Dirty paths travel without contents. Redact sensitive information before export and share only with authority. Any commit or push requires separate explicit push authority and remote SHA verification.

Return the record path, persistence limits and `/resume-work <slug>`.
