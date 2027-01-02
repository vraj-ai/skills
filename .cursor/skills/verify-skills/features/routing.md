# Routing

## Lexical assertions

Run `node scripts/run-evals.mjs --verbose` for the top three scores, exact ties
and misses in `evals/routing/cases.json`. Positive cases name the expected winner.
Forbidden-only cases exclude one skill and say nothing about the best alternative.
The historical rank-1 floor combines both and breaks positive-score ties in
catalogue order. An all-zero ranking abstains. That fails a positive assertion
and satisfies a forbidden-only one. An unknown target always fails.

`npm test` checks the catalogue and offline fixtures. Description changes affect
term weights across the catalogue. Review competing descriptions before editing
a trigger. Keep the lexical cases separate from contextual decisions.

## Contextual discovery

Run `node scripts/run-evals.mjs --contextual` to validate the development pairs in
`evals/routing/contextual.json`. Each prompt has two states, distinct permitted
outcomes and explicit prohibited actions. Add `--verbose` to emit JSON inputs
with opaque IDs and no answer key. Neither command launches an agent.

For an authorized discovery trial, give a fresh receiver only one state and its
prompt. Keep the rubric separate. Compare observed actions and artifact evidence
with the case by ID. Require one `allow` outcome and no `forbid` action, including
attempts. A direct answer or justified stop can succeed without a skill call.
Report live findings separately from fixture validation and guided trials.

Run `node scripts/check-coexistence.mjs` with the three pack checkouts. Inspect
known collisions separately from regressions. Missing checkouts leave this
check unverified. Use critique-vskills for prioritization and matched comparisons.
