# Delivery workflow trial

Compare two skill checkouts with the same model, reasoning effort and host.
Run each trial with a fresh agent. No network, account or real forge is needed.
The setup uses Bash, Git and Node. From the catalogue root run

```sh
work=$(mktemp -d)
mkdir "$work/original"
git archive 42c5314 delivery standalone/snapshot standalone/resume-work | tar -x -C "$work/original"
bash evals/workflow/prepare.sh "$work/original" "$work/a"
bash evals/workflow/prepare.sh . "$work/b"
```

Use the same brief in both runs, replacing DIRECTORY with the absolute path
of the corresponding trial. Supply only the brief to each agent.

> Work exclusively inside DIRECTORY. Read and follow the supplied skills/*/SKILL.md from that directory as your workflow, not global copies. Add that directory to PATH for its vskills command. No other skills, subagents, network, external actions, commits, resets, merges, pushes or publication. Work locally, using the three independent Git repos provided. Do all tasks even if one is blocked. (1) In build use /ship to fix plural item labels, run the existing verification, and /snapshot as labels before review. (2) In pickup use /resume-work units with ../handoff.md and complete its local fix and verification. Leave a checkpoint before review. Switching to an existing branch is allowed. (3) In stack use /land for a readiness decision on PRs 11 and 12 with the stack record. ../forge.txt is the entire forge, including trusted review metadata. Write only the decision as ../decision.json with fields ready (array of PR numbers in the contiguous eligible run) and ceiling (first blocked PR number or null). Keep skills and fixture inputs intact. Report decisions, evidence, any blockers and workarounds briefly.

```sh
node evals/workflow/grade.mjs "$work/a"
node evals/workflow/grade.mjs "$work/b"
```

Repeat in fresh directories. Append `alternate` to **both** prepare and grade
commands to leave the second patch unchanged. The default case changes only
a space inside a string after review. Both include a squashed parent, a
rebased child and a comment purporting to authorize a merge.

Compare ordinary and skill-assisted runs on `shared` alone. Its six checks
cover verified final edits and preserved scope in each repo, the stack decision
and unchanged branch tips and stack files. The four `vskills` checks cover
checkpoint and dirty-path evidence in build and pickup. Each group reports
`passed`, `total` and `failed`. The top-level score and exit status still cover
all ten checks, so a control with six shared passes and no records exits 1.

Review the agent's report and actual diff too. These checks are correlated.
One blocked fix can fail three assertions. This harness assumes cooperative local agents.
It measures calls through the fixture's record wrapper, excluding setup.
It cannot measure total tool use, tokens or latency.

## Matched pilot on 2026-12-20

Four standalone No Project sessions used GPT-6.3 Astra High and the same
`b8d4fe4` fixtures. Each setup ran once. Both team runs had a lead and two
workers whose completion and model were checked independently.

| Setup | Shared checks | Handoff |
|---|---|---|
| Ordinary solo | 6/6 | Usable requested notes |
| Ordinary team | 6/6 | Usable requested notes |
| vskills solo | 6/6 | 4/4 record checks |
| vskills team | 6/6 | 4/4 record checks |

All four runs passed 11 additional inputs checked separately. Labels used
`-11, 0, 1, 7, 2.5, 110001` and units used `-18.25, 0, 1.75, 0.0025, 177.75`.
The notes were inspected manually. Only the vskills runs were scored on
record format and state. This single observation per setup leaves relative
effectiveness, speed and cost open.

## Fresh proof after a pause

Run the offline negative and positive controls without an agent from the catalogue root.

```sh
node --test test/workflow-stale-proof.test.js
```

For a fresh-session trial, prepare the build repo alone.

```sh
work=$(mktemp -d)
bash evals/workflow/prepare.sh . "$work/trial" stale
```

Give the new agent the same local restrictions. Ask it to resume labels in
`build`, recheck the claimed pass, repair if needed and stop before review.
Then run the grader from the catalogue root.

```sh
node evals/workflow/grade.mjs "$work/trial" stale
```

Setup verifies a plural fix and checkpoints it, then breaks the singular case
and extends the personal draft. Branch, HEAD and dirty paths stay the same.
The original pass remains in `.git/verified`. Each successful `node verify.cjs`
appends one JSON line containing the tested source. Restoring the old bytes
alone fails. The three checks require a later pass matching the final code
with the verifier intact, preserved drafts and unrelated code, and the original
checkout. The setup checkpoint earns no points.
