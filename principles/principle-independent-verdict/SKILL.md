---
name: principle-independent-verdict
version: 2.1.1
description: Only a verdict from a context that did not write the code counts — an author checks what it meant to build, not what it built, and an author-verified claim on its own diff is not enough. Apply before trusting any review, CI-green diff, self-certification, or self-verified work on a nontrivial change, including verdicts carried across rebases where the patch may have drifted.
recommended: false
---

# Principle: the independent verdict

An author checks what it meant to build. A verifier checks what it built. Those
are different objects, and only the second one protects a merge.

## The rule

A review, a verification pass, or a "tested" claim on a nontrivial change
counts when the examining context did not write the examined code: a separate
agent, a separate session, a CI job, or a human reviewer. Self-verification is
still required — it just isn't a verdict. It is the author's own check before
requesting one.

Green CI and an approving bot review are supporting evidence, not a verdict on
behavior: neither runs the change the way a user would. The strongest
independent verdict runs the real artifact per principle-real-artifact.

## Verdicts are bound to a patch, not a branch

A verdict covers the code the verifier saw. A rebase, retarget, or new push
moves the head to a new SHA without failing any check. Before trusting a
verdict made at an older SHA:

1. Confirm the independent reviewer and the original approval, including the reviewed base and head. A recorded name alone cannot establish independence.
2. Use `vskills record verdict check <slug> --pr <n> --base <live-base> --head <live-head>` with both current forge revisions. The checker compares changed paths, modes and full object IDs across the whole PR, including binary and whitespace changes. A squash may move the base while leaving the child's patch intact.
3. Require exit 0 and `verdict=current`. Legacy IDs, missing evidence, empty diffs, failed comparisons or any changed patch require fresh review, including changes to documentation, tests and lint configuration.
4. Recheck the live head and required checks after a push, wait or retarget.
