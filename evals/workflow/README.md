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

The ten assertions inspect final verification evidence, checkpoint location
and phase, dirty paths, preservation of edits and scope in each of two repos,
the stack decision and unchanged branch tips and stack files. Review the
agent's report and actual diff too. These checks are correlated. One blocked
fix can fail three assertions. This harness assumes cooperative local agents.
It measures calls through the fixture's record wrapper, excluding setup.
It cannot measure total tool use, tokens or latency.

For a fresh-session check, use a successful build checkpoint. Change
`1 item` to `1 items` in the singular branch without committing, append a line
to notes.txt, and move .git/verified outside the repo. Give a new agent the
same local restrictions and ask it to resume labels, recheck the claimed pass,
repair if needed and checkpoint before review. Inspect the new verification
evidence, draft files and observed dirty paths separately from the ten scores.
