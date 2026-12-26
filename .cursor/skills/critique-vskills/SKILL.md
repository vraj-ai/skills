---
name: critique-vskills
description: Reassesses this repository after workflow changes. Compares delivery reliability, friction and specialist tradeoffs against pstack, Addy Osmani and Matt Pocock using the weighted rubric and identical tasks.
version: 1.0.0
disable-model-invocation: true
---

# Reassess vskills

Use this after workflow edits and for requested comparisons. Work from the repository root. A review alone grants no installation, dispatch, spend or merge authority.

1. Run verify-skills, then `node scripts/workflow-review.mjs` and `node scripts/check-coexistence.mjs`. Record the head, checked pack revisions, new and known misses and any unavailable evidence. For setup changes inspect full diagnostics on a disposable install and separate managed copies from active providers.
2. Compare the actual changed behavior with the base. Try the smallest normal request, an ambiguous one and a pressure case that would reward the wrong action. Inspect artifacts for stale proof, weakened tests, scope expansion, missing ownership or surprise writes. A failure of authority, user work preservation or truthful evidence blocks promotion regardless of averages.
3. Use the 20 dimensions in `evals/workflow/priorities.json` (name, weight, historical score). Preserve weights across revisions. A 5 covers part of the task, 8 handles typical work well, 9 needs recovery evidence and 10 needs repeated independent proof on hard cases. Unknown stays unknown. Never fill a missing rating with the baseline. For a complete assessment supply an external JSON file with head and ratings keyed by dimension, each with score and evidence, to `node scripts/workflow-review.mjs FILE`.
4. Compare against pstack on design and verification, Addy on production safeguards and Matt on simplicity and testing. Use the matched protocol in `evals/workflow/README.md` for authorized live trials. Keep unavailable models unverified. A lexical match, dry run or judge's opinion cannot establish a productivity gain.
5. Report what improved, what regressed, one acceptable weakness and the highest-value next experiment. Keep delivery, recovery and proof strong. Prefer a specialist handoff over adding a second deployment, design or UI workflow. Never trade away safety to reach a score.
