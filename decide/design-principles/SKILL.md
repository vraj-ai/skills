---
name: design-principles
version: 1.0.0
description: Establish and apply durable design principles, tradeoffs, defaults and hard invariants before coding — real-artifact proof, evidence over self-report, independent verdict, bounded repair loops and named constraints. Shift recurring rules into code and tests instead of prose.
dependencies: []
recommended: true
argument-hint: "[project or decision]"
---

# Design principles

Code, types, and tests enforce mechanics. Skills hold only durable judgment.

When starting or shaping a project, keep a short set of durable principles — tradeoffs, defaults, and hard invariants — that let an agent make good decisions without long procedural scripts. Whenever a mistake repeats, move the rule into a lint, type, fixture, or test rather than adding prose.

## Core delivery invariants

1. **Name constraints first.** State budget, spend, git, push, merge, privacy, and tracker boundaries before editing. An unnamed constraint gets violated; a named one chooses the path.
2. **Verify the real artifact.** Prove outcomes against the running app, real file, or live diff — never a build log, proxy, or self-report.
3. **Evidence over report.** When a worker summary, tracker status, or saved record disagrees with the worktree or live forge, inspect the live state and treat reports as claims.
4. **Independent verdict.** Approval only counts from a context that did not write the patch and matches the current base and head revisions. CI alone is not review, and any edit invalidates an old approval.
5. **Bounded repair.** Change hypothesis after two identical failures. Stop after three consecutive attempts without progress or new evidence, or six total attempts even with progress. Carry repair counts across handoffs and resumes instead of resetting the budget.

## Writing project principles

Keep project principles short, falsifiable, and ordered by priority. State what you optimize for, what you refuse to trade away, and the default choice when two options tie. Delete principles that never change a decision.
