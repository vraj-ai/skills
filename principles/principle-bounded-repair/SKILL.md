---
name: principle-bounded-repair
version: 1.2.0
description: Bounds repair loops when the same failure repeats. Changes the hypothesis after two identical failures and stops at the repair budget instead of retrying indefinitely or weakening acceptance.
recommended: false
---

# Principle: bounded repair

State the budget before the first fix. Unless the task sets another limit, allow three repair rounds per issue. Count each attempted change and its verification, including failed attempts that taught nothing. After two identical failures, change the hypothesis or observation method, or stop.

When a retry matters, keep one short line per attempt in the task record or current session. Include failure class, operation and target, result, changed condition and budget left. Resume that count across interruptions.

| Failure | Before taking another action |
|---|---|
| Deterministic | Change the input or hypothesis. Repeating the same failure proves nothing. |
| Environment | Run a clean control. Retry the affected check only after the condition changes. |
| Forge or review | Refresh target, base, head, checks and eligibility before spending another review. |
| Quota or permission | Preserve progress and name the blocked action. Keep the selected model, provider, effort and authority. |
| Interrupted write | Inspect the job and destination. Reuse completed work. Repeat only if absent and no longer running. If uncertain, stop that action. |

## When the budget expires

Report the blocker instead of weakening acceptance. An expired budget yields:

- What was tried, with the round each attempt happened on.
- The failure as it currently stands, verbatim where it matters.
- The hypothesis that remains untested and why.
- What unblocks it: a decision, an authority grant, an environment fix.

Never lower acceptance to fit the result. Report missing verification explicitly.

## Observations

Rereading existing evidence, confirming a flake or rerunning an unchanged gate after unrelated edits costs no repair round. Stop when further observation cannot add information.
