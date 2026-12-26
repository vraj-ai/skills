---
name: principle-evidence-over-report
version: 1.1.0
description: Resolves a mismatch between a report and the work itself. Investigates worker success claims, missing artifacts and cases where the tracker says done but nothing changed.
recommended: false
---

# Principle: evidence over report

Compare the claim with the artifact at the stated revision and the production path that uses it. Use the live forge for remote facts. If either source is unavailable, flag the gap.

## False-green smells

| Smell | What it actually means |
|---|---|
| A worker reports success but there is no commit, no state change, no artifact | Success is unverified. Check the assigned checkout and artifact location. |
| The ticket is in an implementing state but the production entry point bypasses the tested seam | The test proves nothing about the shipped path |
| The locked verification command references a harness that does not exist | The claimed run needs its original command, environment and evidence |
| State says done but the gate is red on a fresh checkout | The report no longer establishes readiness |
| Repeated retries produce identical failure output | No new information is being generated — burn without learning |

## Resolve the mismatch

Check the relevant ticket, comments, spec, history and working tree before changing anything. Trace the production entry point. Confirm the verification command against trusted project configuration before running it within scope. Preserve actual output and distinguish old proof from a fresh pass.

Record discrepancies. Only the authorized owner corrects tracker or pipeline state. Never change status to hide a failed check.
