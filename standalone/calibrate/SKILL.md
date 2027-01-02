---
name: calibrate
version: 2.0.0
description: Calibrate personal agent workflows, model-tier guidance (lean for frontier models, guided for smaller or worker models) and skills from recurring friction, past conversations, corrections and verified outcomes. Prefers mechanical checks over prose and cuts zero-lift rules.
dependencies: [ship-record, design-principles, project-goals, empirical-research]
recommended: true
argument-hint: "[project, model, threads, or date range]"
---

# Calibrate how we work

Find repeated mismatches between what the user wanted and what agents did — including mismatches caused by giving a model too much or too little guidance. Default to a read-only assessment and run only on request.

For a user-requested recurring review, follow the [weekly review](references/weekly.md) as well. Only its explicitly approved outputs may be written. A one-off calibration stays read-only.

## Establish the evidence

Start with the user's current goals and project rules. Inspect `vskills profile workflow` and `vskills profile guidance` when available. Use the current conversation and supplied evidence. For a history review, respect its projects, accounts, dates and machines; ask before widening scope. In T3, list matching threads, read messages in pages and cite threads by their returned links. Report coverage, inaccessible attachments and missing history. Avoid reading a child result if that would change its delivery status.

Separate user directions from agent suggestions, copied prompts and automated messages. Count distinct tasks, not retries or duplicated handoffs. Prefer later corrections. Never turn an old permission into a standing grant. Keep private examples out of shared docs.

## Calibrate by model tier

Group recurring friction by **cause** and **model tier**, not just globally:

- **`lean` (frontier models — e.g. Opus, Astra, Neon):** Watch for over-prescription — wasted turns on ceremony, checklist theater, unnecessary pauses or rigid steps fighting strong judgment. Fix by **deleting zero-lift rules**, trimming prose to durable judgment (`design-principles`, `project-goals`), or moving checks into code.
- **`guided` (smaller or worker models — e.g. DeepSeek, Sol, Haiku, local models):** Watch for drift — skipped verification, vague edits outside scope, looping retries or missing reproduction steps. Fix by assigning the `guided` tier and adding short, concrete worker brief notes via `vskills profile guidance set` (exact file boundaries, reproduction-first command, verification template, strict repair stop).

Check `vskills profile guidance resolve <model-id>` to see how each model currently resolves (`override`, `heuristic`, or `default`). Never rank a model by how often it was selected; missing telemetry is unknown.

## Decide what to change (Evolve loop)

1. Check what the agent had available at the time. Distinguish a preference or guidance-tier mismatch from unavailable tools, project requirements or a one-off exception. Require multiple independent examples for a pattern unless the user stated a preference directly.
2. **Shift left first.** Choose the smallest enforcement point in order:
   1. **Code, type, lint, fixture or test** (mechanical enforcement — always preferred over prose).
   2. **Model-tier guidance override** (`vskills profile guidance set`) when the fix depends on model capability (`lean` vs `guided`).
   3. **Personal workflow default** (`vskills profile workflow`) for planning, update style or delivery endpoint.
   4. **Skill edit** only for durable judgment that cannot live in code.
3. **Cut zero-lift rules.** Look for existing instructions or skills that never changed an outcome or actively slowed frontier models down; recommend deleting them.
4. **Eval before keeping.** For any proposed skill edit, specify a concrete regression test or blinded A/B comparison (including an ambiguous case and a held-out case) per `empirical-research` so changes only ship when they show real lift.

## Report and stop

Give a short assessment with coverage, strengths, any **zero-lift rules to cut**, and up to three prioritized recommendations. For each show the evidence, affected model tier or scope, proposed before and after, tradeoff, and how to test lift on a future task. If evidence is thin, recommend no change and say what would resolve it.

Preview the exact affected settings and scope. Calibration alone never changes preferences, model guidance, skills, comparisons, schedules or published files. Apply changes only after user approval:
- Workflow preferences: ship-record's `references/personalize.md` (`vskills profile workflow`).
- Model-tier guidance: `vskills profile guidance set '{"defaultTier":"lean","models":{...}}'`, then read back with `vskills profile guidance`.
