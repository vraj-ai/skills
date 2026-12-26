# Skill evals

How this repo measures whether the skills actually work — that they are
well-formed, that they trigger when they should, and that they change agent
behavior the way each one promises.

Model test coverage before model choice: a skill that never triggers is dead
documentation no matter how good its prose is, and a skill that triggers for
every prompt routes nothing.

## The three tiers

| Tier | What it checks | Runs | Cost |
|---|---|---|---|
| 1. Structural | Frontmatter, name==dir, version, description budget, dependency closure, relative links, route-table targets, no retired-name invocations | `npm test` (`scripts/validate-skills.mjs`, wired by `test/evals-structure.test.js`) | Free |
| 2. Routing | A natural prompt ranks the intended skill top-1; negative prompts don't rank a wrong-but-tempting skill top-1 | `npm test` (`scripts/run-evals.mjs`, wired by `test/evals-routing.test.js`) | Free |
| 3. Behavioral | An agent following the skill satisfies its `expectations[]` | On demand (`scripts/run-evals.mjs --behavioral <skill>`) | Tokens |

Tier 2 is a lexical approximation of routing (IDF-weighted term overlap over
descriptions). It cannot judge semantics — Tier 3's job — but it catches the
two failures that dominate real trigger bugs: a description missing the
vocabulary users actually say (false negative), and an over-broad description
that outranks the right skill (false positive). A Tier-2 failure usually means
fix the description, not the eval.

## Running

```bash
node scripts/validate-skills.mjs            # tier 1: frontmatter and cross-references
node scripts/run-evals.mjs                  # tier 2, all cases
node scripts/run-evals.mjs --verbose        # show the top-3 ranking per case
node scripts/run-evals.mjs --min-rank1 90   # relax the pass floor

# tier 3 — spends tokens, runs on demand only
node scripts/run-evals.mjs --behavioral ship --dry-run   # print the plan
node scripts/run-evals.mjs --behavioral ship             # run + grade the primary case
node scripts/run-evals.mjs --behavioral land --case complex --dry-run
node scripts/run-evals.mjs --behavioral snapshot --case all --dry-run
```

Tier 3 keeps the original single-case default. `--case all` selects the primary
case and every named scenario in fresh directories, stopping at the first
failure. Omit `--dry-run` only for an authorized live run. Each case uses one
agent and one grader call. Set `VSKILLS_EVAL_AGENT_CMD` (default `claude -p`)
and `VSKILLS_EVAL_GRADER_CMD` (default same) to trusted wrappers accepting a
final prompt argument. Use absolute executable paths or commands on PATH.
The grader runs in a separate directory and must return one JSON result per
expectation with a boolean grade and evidence.

Each agent receives the skill before the task and can open its own files
and declared dependencies under `.skills/`. A scenario can list additional catalogue names in `include_skills` for coexistence tests. The transcript sits beside the trial’s `work/` directory so it cannot dirty a checkpoint.
`"git": true` seeds a disposable Git repository on branch `fixture`. These
are cooperative fixtures, not a sandbox. Use a restricted host without
production data or write access. Inspect the transcript, git state and
artifacts before accepting a grade. A dry run validates case plans only.

For a comparison, fix the model, effort, host and prompt across revisions.
Record the requested and observed model separately, failures, missing tools
and artifact checks. Report unavailable runs as unverified. A prompted
non-trigger tests restraint after loading. It cannot prove host discovery.
Use the [workflow trial](workflow/README.md) for artifact-level checks.

## Writing cases

Routing cases live in `evals/routing/cases.json`. Write the prompt the way a
user would actually type it — including the misspelling and the jargon — not
the way the description is phrased. A case that parrots the description tests
nothing. Negative cases (`"kind": "negative"`) name a skill that must NOT rank
top-1; use them for prompts that sit between two skills.

Behavioral cases live in `evals/behavioral/<skill>.json`. The primary case and each optional `scenarios` entry (complex, ambiguous, failure, non-trigger) have `prompt`,
`setup_files`, and `expectations[]`. Expectations are checkable claims about
the run ("opened a PR", "ran the verification command before editing"), not
vibes ("was thorough"). Pressure cases — time pressure, sunk cost, authority
pressure — are how discipline skills get verified; a skill that only holds when
nothing argues against it is prose, not a gate.

## Companion routing

Run `node scripts/check-coexistence.mjs [PACKS_DIRECTORY]` against the three local checkouts (default ~/.agents/packs). CI uses pinned copies. It repeats the lexical test using all four catalogues, including manual-only entries, and adds prompts that should stay with a companion. Earlier names win using installer precedence. Real hosts differ in namespacing and automatic invocation. Treat misses as pressure cases for live discovery.

[companions.json](routing/companions.json) records each known miss by exact prompt, intended owner and competing result. Any new mismatch fails, even if another case improved. Remove resolved exceptions. Review dependency counts, prompts, accepted debt and pinned revisions together when updating packs. Keep the standalone suite at 100%. A passing combined check can still have known misses.

Use the [four-way protocol](workflow/README.md#compare-the-four-workflows) for artifact comparisons.

## Separate context from lexical ranking

The lexical summary splits positive assertions from forbidden-only exclusions.
A tie keeps catalogue order for compatibility. A zero score abstains. Neither
a passing exclusion nor a tied first place demonstrates correct discovery.

`node scripts/run-evals.mjs --contextual` checks the six development pairs
offline. Add `--verbose` for unhinted inputs. Keep [the action rubric](routing/contextual.json)
private from trial agents. Grade observed work, including denied actions,
against the relevant state. See the [release protocol](workflow/release.md)
for independent evaluation on unseen families.
