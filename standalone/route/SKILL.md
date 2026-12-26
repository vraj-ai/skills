---
name: route
version: 1.8.0
description: Answers which skill fits a task, where to start and what the user should run next in the pipeline. Maps intent to a vskills entry point or sequence and returns a paste-ready invocation. Routing alone starts no work.
disable-model-invocation: true
dependencies: [ship-record]
argument-hint: "[what you're trying to do]"
recommended: false
---

# Route

Recommend how to proceed and stop. Leave execution to the chosen workflow.
Use the requested outcome, current state and authority. Never dispatch by keyword.

- For an active task, recommend inspecting the pending job and last result before continuing. Avoid duplicate launches. If already done, cite the evidence and stop.
- In a fresh session, recommend `resume-work` to reconcile the checkpoint, branch, edits, proof and current instructions. Past grants expire. If ownership evidence still leaves two plausible tasks, ask which one. Recency alone cannot decide.
- A pause with future continuation calls for `snapshot` now. Preserve exclusions, record interrupted jobs and incomplete proof, and skip planning for a save alone.
- Questions about missing skills call for read-only visibility and dependency checks before any authorized repair. A readiness question goes to `land` for a decision only. Dismissed approval blocks readiness even with green checks.
- A fix through a PR stays with `ship`. Require proof on the changed artifact before readiness. A PR mention alone never requests a review bot.

For a delivery profile use `vskills profile plan` and ship-record's `references/profiles.md` to
recommend A for a direct answer, B for solo delivery, C for independent
review, advice or a council, D for separate worker assignments or E for
parallel work with integrated review. For an unset preference explain the
classification and give options. Routing alone never dispatches agents.
An explicitly named standalone specialist owns only its requested task. Qualify ambiguous names by pack. Production launch planning belongs to shipping-and-launch when available and grants no deploy authority.

The everyday commands are `ship`, `land`, `snapshot` and `resume-work`.
Use the specialist table when the user requests just one part.

| Intent | Skill |
|---|---|
| Unclear or consequential product/design choice | `grill` |
| Turn an agreed outcome into tracker work | `issues` |
| Build a feature, fix, or referenced issue end to end, from context through design, issues, build, and land | `ship` |
| The codebase feels generated or messy before a new feature | `ship` (clean up only if needed to build or verify safely) |
| Check open PRs, threads or stacks and merge only with explicit authority | `land` |
| Understand a subsystem, a call chain, or a blast radius — no changes | `investigate` |
| A bug or regression whose cause isn't known | `debug` |
| Checkpoint unfinished work for a later session | `snapshot` |
| Continue stopped work at the phase it stopped | `resume-work` |
| Commit and push under explicit authority, proven by remote SHA | `push-handoff` |
| Install the GitHub-Actions review bot into a repo | `pr-review` |
| Audit a whole codebase into a ranked ticket backlog | `audit` |
| The constraint, not the code, decides whether work can ship | `delivery-constraints` |
| One-ticket TDD at a real production seam | `implementation-tdd` |
| Plan how to divide explicitly authorized parallel work | `subagent-delegation` |
| Decide between approaches or harden a choice | `ponytail` |
| Cost/throughput model for an AI subscription or provider | `ai-subscription-unit-economics` |
| Benchmark a model's tokens-per-second | `test-tps` |
| Turn a game idea into a playable Three.js game | `game-dev-workflow` |
| Turn a docs folder into a retrieval graph | `setup-obsidian` |
| Install vskills on a new machine or harness | `setup-vskills` |

Principles are not entry points — they are disciplines the delivery skills
invoke: real-artifact, evidence-over-report, bounded-repair, named-constraints,
independent-verdict. Name one when the user is asking how to think, not what to
run.

## The usual sequences

- New delivery → `ship`. It runs the context, design, grill, and issues steps a
  feature needs and hands off to `land`. A small task goes straight to its build.
- Product questions only, nothing to build yet → `grill`. Agreed work to queue
  without building → `issues`.
- "Is it broken?" → `investigate`; "fix it" → `debug` → `ship` → `land`.
- Away and back, or a usage limit → `snapshot` out, `resume-work` in.
- Crosses modules, a design fork, or the cause is still unknown during the build → `ship` only. `/poteto-mode` runs inside `ship`. Do not route that request to `/poteto-mode` as well.
- Catch me up on this chat → pstack `/ketchup`, not `snapshot`. A later session still needs `snapshot`.

pstack is installed beside this catalogue. It is not a route. `/how`, `/architect`, and `/interrogate` are hand-offs from `grill`. `/ketchup` is the in-chat catch-up that `snapshot` maps to. None of them is a destination in the table above.

## The reply

One line per hop: the skill, why it fits, and the invocation to paste —
`/route` answers like "`issues` — the outcome is agreed, it needs tracker work:
`/issues spec.md`". When no skill fits, say so plainly instead of forcing the
nearest one.
