---
name: principle-bounded-repair
version: 1.2.0
description: Bounds repair loops when the same failure repeats. Changes the hypothesis after two identical failures and stops at the repair budget instead of retrying indefinitely or weakening acceptance.
recommended: false
---

# Principle: bounded repair

State the budget before the first fix. Track two counts per issue, total rounds and consecutive stalls. Start both at zero for a new issue. Respect stricter task or project limits.

1. Count each attempted fix and its verification as one round, including repeated failures. A verified pass clears consecutive stalls and ends the loop. Keep the total if the same issue reopens.
2. On failure, reset only the stall count when new evidence narrows the cause or shows measurable improvement. Name the evidence. Otherwise add one stall. For example, going from ten failures to two on the same checks counts. A different error message alone, a flake or fewer checks cannot establish progress.
3. After two identical failures, change the hypothesis or observation method, or stop. Stop and report a blocker after **three consecutive rounds without new evidence** or **six total rounds**, whichever comes first, even if round six made progress.

Keep both counts and the last evidence across skill changes, handoffs and resumes. Record them in Work when checkpointing. A new session does not replenish the budget.

## When the budget expires

Report the blocker instead of weakening acceptance. An expired budget yields:

- What was tried, with the round each attempt happened on.
- The failure as it currently stands, verbatim where it matters.
- The hypothesis that remains untested and why.
- What unblocks it: a decision, an authority grant, an environment fix.

Never lower acceptance to fit the result. Report missing verification explicitly.

## Observations

Reading a log, confirming a flake or rerunning an unchanged gate after unrelated edits consumes no round and resets neither count. Stop when further observation cannot add information.
