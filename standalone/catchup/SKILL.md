---
name: catchup
version: 1.0.0
description: Catch me up on an old thread (catch up, catch-up or ketchup). Summarize the conversation, original goal, decisions, progress and where we left off. Read-only recap to restore context before you decide whether you can continue later.
dependencies: []
recommended: true
---

# Catch up

Give the user enough context to pick up the conversation later. The entire turn is read-only. “I want to continue later” explains why they need a recap. It does not start work.

Read the requested conversation from the original goal through the latest corrections. In T3, use the current thread or the supplied thread link and page through messages with `t3_thread_read`. If needed, use `t3_thread_list` to resolve the target. Ask which one only when ambiguous. Use the host's returned link for any thread you cite. Stay within the requested thread. If history is incomplete, identify the gap.

Summarize in plain language for someone who has forgotten the project.

- **Goal** — What were we trying to achieve and why?
- **Progress** — What actually worked? Separate verified results from proposals, launches and unfinished attempts.
- **Decisions** — Keep the few choices and constraints that still matter, including the user's latest corrections.
- **Where we stopped** — Name the last known state and any blocker. Flag stale information as last reported.
- **Next step** — Suggest the single most useful action, or say the work was complete.

Aim for a short screenful. Skip empty sections, logs, secrets and narration about your process. Stop after the summary. Do not invoke setup, delivery, resume or snapshot. Never edit, start jobs, contact others, rebase, clean up, close PRs or settle the thread.
