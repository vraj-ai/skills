---
name: calibrate
version: 1.0.0
description: Calibrate my personal agent workflow from recurring friction, past conversations, corrections and verified outcomes. Recommend changes to preferences, skills or model routing.
dependencies: [ship-record]
recommended: true
argument-hint: "[project, threads or date range]"
---

# Calibrate how we work

Find repeated mismatches between what the user wanted and what agents did. Default to a read-only assessment. Run only on request.

For a user-requested recurring review, follow the [weekly review](references/weekly.md) as well. Only its explicitly approved outputs may be written. A one-off calibration stays read-only.

## Establish the evidence

Start with the user's current goals and the relevant project rules. Inspect `vskills profile workflow` when available. Use the current conversation and supplied evidence. For a requested history review, respect its projects, accounts, dates and machines. Ask before widening the scope. In T3, list matching threads, read their messages in pages and cite threads by their returned links. Report the actual coverage, inaccessible attachments and missing history. Avoid reading a child result if that would change its delivery status.

Separate the user's own directions from agent suggestions, copied prompts and automated messages. Count distinct tasks, not retries or duplicated handoffs. Prefer later corrections. Never turn an old permission into a standing grant. Keep private examples out of shared docs.

## Decide what to change

1. Group corrections by cause. Look for unnecessary pauses, missed constraints, excess explanation, repeated rework, poor routing and skipped verification. Include successful counterexamples.
2. Check what the agent had available at the time. Distinguish a preference mismatch from unavailable tools, project requirements or a one-off exception. Require multiple independent examples for a pattern unless the user stated a preference directly.
3. Compare outcomes on similar tasks. Use measured time, cost or output quality only where the evidence supports it. Never rank a model by how often it was selected. Missing telemetry is unknown.
4. Choose the smallest fix. A personal default belongs in the workflow, a local convention in the project, a repeated procedure in a skill and a reproducible failure in a check. Preserve what already works.

## Report and stop

Give a short assessment with coverage, strengths and up to three recommendations. For each show the evidence, proposed before and after, tradeoff, and a concrete way to test improvement on a future task. If evidence is thin, recommend no change and say what would resolve it.

Preview the exact affected settings and scope. Calibration alone never changes preferences, installs skills, launches comparisons, schedules future runs or publishes anything. Only apply changes the user has approved. For approved workflow edits use ship-record's `references/personalize.md`, preserve unrelated choices and read the settings back.
