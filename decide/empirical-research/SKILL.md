---
name: empirical-research
version: 1.0.0
description: Research new asks, assumptions, design tradeoffs and speed claims against design principles and project goals using primary sources, live code, falsifying prototypes and interleaved ABBA measurements.
dependencies: [design-principles, project-goals]
recommended: true
argument-hint: "[question, claim, or design option]"
---

# Empirical research

Test assumptions before committing to an implementation. Check every new ask or idea against `design-principles` and `project-goals` using evidence you observed directly.

## Method

1. **Read primary sources.** Inspect live code, docs, specs, or logs directly. Separate what you observed from your explanation of why it happened. Mark unverified claims explicitly.
2. **Design a falsifying check.** Ask: *"What small probe, reproduction, or prototype would prove this idea wrong?"* Run the smallest experiment that can flip the decision before writing production code.
3. **Benchmark honestly.** For speed, memory, or latency claims, confirm equivalent work on the same input and hardware. Separate cold and warm runs, run interleaved `A -> B -> B -> A` trials when noise matters, and report elapsed time, memory, and any lost coverage.
4. **Evaluate workflow and skill edits.** Test skill changes on representative tasks (including an ambiguous case and a held-out case) with blinded comparison when practical. Keep edits that show real lift; delete rules with zero lift.

## Output

Return a short recommendation — **adopt**, **adapt**, or **skip** — tied to primary evidence, the smallest next experiment if uncertainty remains, and what would falsify the choice. Research alone grants no permission to edit, install, spend, or publish.
