# Choose how to work

The lead classifies each new request, including ordinary questions. A solo
Small delivery may skip this plan and the ship record through single-PR
readiness per `/ship`. A straightforward solo Medium may defer the record only.
A direct save uses A immediately, even when unset. Run this
once across skill transitions. Reconsider before expanding scope or adding
agents. A worker stays within its assignment and never delegates.

## Classify from the work

Determine the requested outcome and inspect only enough context to identify
risk, uncertainty and ownership. Use `vskills profile plan TASK HOST` with two
JSON arguments. The current model stays lead. The command reads machine
preferences, returns choices and never launches agents.

```sh
vskills profile plan '{"kind":"delivery","risk":"high","lanes":3}' '{"slots":4,"models":["builder","critic"],"highEffort":["critic"]}'
```

- `kind` is `answer` for a disposable response, `delivery` for changes or
  recoverable work, `land` for PR readiness or `snapshot` for saving progress.
  On resume use the remaining work. Count repairs as delivery.
- `risk` is `high` for consequential errors such as data loss, permission
  changes or breaking a public contract. Otherwise use `routine`.
- Set `ambitious` to true for assignments that require deep reasoning, such
  as reconciling several interacting invariants. This raises the proposed
  effort of eligible helpers without adding workers.
- `decision` is `specialist` for one question needing expertise, `contested`
  for competing approaches with material tradeoffs, otherwise `clear`.
- `lanes` counts substantial independent implementation tasks. Name their
  disjoint files, acceptance checks and integration check first. Use zero
  for coupled edits, a few tiny fixes or an unresolved dependency. File count,
  task ambition and available slots alone never justify a swarm.
- HOST describes **live** available child `slots`, exact allowed `models`
  and the `highEffort` subset. Discover them through the current harness.
  Subtract children already used on this task from the approved total when
  replanning. Omit HOST when unavailable. Example IDs are placeholders. Never test a
  model by spending tokens or infer availability from a saved profile.

## Confirm the choice

`recommended` describes the work. Only entries in `options` are feasible.
Explain any `unavailable` reason. Follow the user's current direction first,
including explicit limits. Honor the exact model and provider. Map effort only to a supported host
setting. Speed and priority do not specify reasoning effort. Never enable persistent execution as a substitute for high effort.
Never switch providers, raise effort or retry a quota failure on another model
without approval.

- If `ask` is true, state the class and reason. Offer the recommended feasible
  option first, the solo option and a chance to adjust settings. Show roles,
  number of agents, model IDs and effort. Resolve each `chooseFrom` with the
  user. Wait for a choice before proceeding. Apply it to this task only.
  Example — “C · This changes access rules. Use one high-effort independent
  reviewer, keep implementation solo with the existing review process, or
  change the plan?”
- With `solo`, use no child agents. With `auto` and `ask` false, use the first feasible
  option within the approved roles and limits. If the user already chose a
  valid approach for this task, skip the duplicate prompt. A direct save
  always proceeds immediately. If questions are impossible, do only authorized
  solo work and surface any unmet requirement.
- If the CLI is missing, too old or rejects configuration, use the table
  below and ask. Never assume a grant. A profile cannot authorize spending,
  provider access, sharing code, writes, delegation forbidden by the host,
  or a merge. Respect current permissions and budgets before dispatch.

## Execute with the host's native tools

| Profile | What to do |
|---|---|
| A | Answer directly with the current model. No delivery record for a disposable answer. Save-only requests use the normal snapshot procedure. |
| B | One implementer owns the checks, handoff and any required record. Preserve all required review gates. |
| C | For high risk, obtain independent review of the actual patch. For a specialist question, ask one read-only advisor. For a contested decision, obtain two independent read-only opinions as a council. Give each the same facts and different concerns. Compare evidence, resolve disagreement or surface the user decision. Advice never counts as patch approval. Reclassify implementation once the decision is settled. |
| D | Assign up to five independent workers. Keep coupled work with the lead. |
| E | For more than five assignments or high-risk parallel work, use up to fifteen workers and reserve a separate reviewer for the integrated patch. |

Use the returned counts as ceilings, including a reserved reviewer. Sequence
remaining assignments within the approved total or keep them with the lead.
Match each brief to the model's guidance tier (`vskills profile guidance` /
the `guidance` field when configured): keep `lean` briefs focused on
constraints, invariants and verification bars; give `guided` models ordered
steps, exact file boundaries, reproduction-first commands and explicit stop
rules. Verify their actual changes, run the integrated checks and preserve
independent review. Record the choice, reason and verification in Work when
recording delivery. Never carry a one-time grant across a handoff.

The matched pilot had one run per setup. Solo and two-worker teams all passed
the same six checks and eleven extra inputs. Start small for similar fixes.
Council, model mix and larger team sizes are heuristics. Use comparable
verified project results when judging whether work merits splitting.
