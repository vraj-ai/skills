---
name: project-goals
version: 1.0.0
description: Define how to measure success for a project and its subsystems — priority order, observable user outcomes, verification bars, stopping points and rejection of vanity metrics or zero-work checks.
dependencies: []
recommended: true
argument-hint: "[project or subsystem]"
---

# Project goals

Define how success is measured before choosing an implementation. Good goals turn subjective debates into observable checks.

## Frame the bar

For the project or each subsystem, state four things concisely:

1. **Priority order.** When speed, simplicity, safety, and scope collide, which wins first?
2. **Observable user outcome.** What a user or caller can actually see or run — not internal structure or line counts.
3. **Verification bar.** The exact command, surface, or invariant that must pass, plus one failure mode it must catch. Reject vanity metrics (coverage % without killed faults, zero-test runs, or green results on a mutated checkout).
4. **Stopping point.** What settles a comparison or ends an optimization loop so work stops once the answer is clear.

## Keep goals executable

Tie each subsystem goal to a runnable check or fixture. Pair `vskills record verify` (stable checkout + zero-work guard) with focused tests before full suites so fast feedback runs first and stale passes fail closed. Update goals only when product intent changes — never loosen a verification bar to make a failing change pass.
