---
name: principle-independent-verdict
version: 2.3.0
description: Evaluates whether approval is independent and still covers the reviewed diff after a push, rebase or retarget. Applies when an author verified its own patch or CI alone is offered as a verdict.
recommended: false
---

# Principle: the independent verdict

Self-verification is required. Only a context that did not write the change can independently approve it. Check the original human, agent or bot review, its scope and both revisions. Advice about a design cannot approve the resulting code.

Distinguish patch approval from behavioral proof. A green CI badge alone supplies neither. A separate job can verify behavior by running the real artifact and recording the result. A bot review alone cannot establish that behavior.

## Verdicts are bound to a patch, not a branch

A verdict covers the code the verifier saw. A rebase, retarget, or new push
moves the head to a new SHA without failing any check. Before trusting a
verdict made at an older SHA:

1. Confirm the independent reviewer and the original approval, including the reviewed base and head. A recorded name alone cannot establish independence.
2. For a single eligible solo Small or Medium PR without a record, use land’s read-only `verdict compare` for readiness only. Otherwise use `vskills record verdict check <slug> --pr <n> --base <live-base> --head <live-head>` with both current forge revisions. The checker compares changed paths, modes and full object IDs across the whole PR, including binary and whitespace changes. A squash may move the base while leaving the child's patch intact.
3. Require exit 0 and `verdict=current`. Legacy IDs, missing evidence, empty diffs, failed comparisons or any changed patch require fresh review, including changes to documentation, tests and lint configuration.
4. Recheck the live head and required checks after a push, wait or retarget.
