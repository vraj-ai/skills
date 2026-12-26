---
name: snapshot
version: 3.10.0
description: Saves where an unfinished task stands locally. Checkpoints a half-done change, decisions, evidence and next action for a later session before a pause, context reset or task switch. Grants no push authority.
dependencies: [push-handoff, ship-record]
argument-hint: "[next session focus]"
recommended: true
---

# Snapshot

Save unfinished work without committing, pushing, merging, messaging or changing services. For an in-chat catch-up use pstack `/ketchup`. It does not replace the record. Finished work needs only its final report.

“Pause and resume later” means save now. Respect any excluded workstream. Check the last operation's outcome, including jobs still running or only partly published. Record a safe way to inspect them without restarting, cancelling or replaying them.

Inspect Git status, branch, head SHA, actual edits, available tracker state and last verification. Reconcile any existing record with the owning checkout before editing it. Preserve unrelated edits. Update the existing `$(git rev-parse --git-common-dir)/vskills/ship/<slug>.md` or create one per ship-record's references/record.md. Rewrite the current state and link artifacts.

- Set the actual Phase, Size and one concrete Next action. For a new record put `pending` in Updated.
- For complex recovery, put short `- Owner:`, `- Artifact:`, `- Attempts:`, `- Proof:` and `- Limits:` lines in Work as needed. Distinguish the usable build from newer source. Include the last failed approach, remaining budget, required check, missing evidence and any machine constraint. Link detail. Never copy credentials or grants.
- Keep only hard-won context, file anchors, constraints, decisions, rejected alternatives and dead ends.
- In Work, record issues, branches, PRs, verification and limits. Note the current profile and why it was chosen, without carrying over permission. Saving alone is profile A. Never delay a checkpoint to ask about teams or launch agents. Put blockers and unresolved decisions in Open.

Run `vskills record checkpoint <slug>` from the owning checkout. Require exit 0 and reconcile mismatches. Skip a duplicate checkpoint only when record and observation are current. Matching dirty paths cannot prove matching contents. An observation alone never saves decisions or Next.

Records are local to this clone. For an explicit transfer use `vskills record handoff export <slug> --out <outside-path>`. Dirty paths travel without their contents. Redact sensitive information before export. Check the resulting file before sharing. Share only with authority. For separately authorized delivery follow `/push-handoff`.

Return the record path, persistence limits and `/resume-work <slug>`.
