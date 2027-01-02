# Set up task profiles

Use ship-record's `references/personalize.md` for the shared first-run proposal
and save step. On `/setup-vskills profiles`, show the current choices and
change only the settings requested. Skip installation and unrelated prompts.
Use the following details when the user wants routing.

| Profile | When to suggest it |
|---|---|
| A | Direct answer from the current model |
| B | Solo delivery with verification and a record when required by `/ship` |
| C | One independent reviewer for risk, one advisor for expertise, or a two-advisor council for a disputed design |
| D | Up to five workers with independent assignments |
| E | Up to fifteen workers plus an independent reviewer for larger or high-risk parallel work |

For automatic selection, ask which feasible profiles to enable alongside A
and B. Show only roles supported by the current host. Ask which actual model
IDs to use for worker, reviewer and advisor, the maximum **total children**
including review, and whether to use high effort for difficult assignments.
The same advisor model may serve in two independent contexts. A council
needs two slots, D needs at least two, and E needs at least three. Keep the
current lead. The current frontier models are listed once in ship-record's
`references/models.md` in the install root. Combinations depend on real
access. Never substitute a model.

For a routing-only change, preview the proposed machine-wide `profile` key in the install root's
`.vskills-config.json`. After approval use the same trusted CLI as setup.
These are examples. Replace the model IDs and HOST argument with live facts.

```sh
vskills profile set '{"mode":"ask"}'
vskills profile set '{"mode":"solo"}'
vskills profile set '{"mode":"auto","allow":["C","D","E"],"maxAgents":4,"worker":"builder","reviewer":"critic","advisor":"critic","highEffort":true}' '{"slots":4,"models":["builder","critic"],"highEffort":["builder","critic"]}'
```

Save only one choice. Include only approved team profiles in `allow` and
omit roles the user excludes. Omitting `allow` enables every feasible
combination of the bound roles. High effort is opt-in for auto. Ask mode can
also save role preferences. Never save credentials or host capabilities.
Run `vskills profile` again and preview a representative task with
`vskills profile plan '{"kind":"delivery","risk":"high"}' HOST` using the
same live HOST JSON. Explain the options before finishing. If the CLI lacks
profile support, report the gap and use ask mode without writing settings.

For routing on ordinary messages, offer this short rule in the approved
always-loaded project or harness instructions. Preserve existing rules and
avoid duplicates. If declined, explain that explicit commands still work
and automatic coverage depends on the host loading the instructions.

> Classify each new request once with ship-record's `references/profiles.md`.
> Answer direct questions inline. Use `/ship` for delivery and `/land` for PR
> readiness. Honor the current task choice across both. A solo Small fix may
> skip profile planning and the record through single-PR readiness. Straightforward
> solo Medium work may defer only the record under `/ship` rules. Save unfinished
> work immediately with `/snapshot`. Use `/resume-work` to reconcile before
> continuing. Saved preferences and handoffs never grant permission.
> “Keep going” follows the active task after checking the last action. With
> no active task reconcile one clear checkpoint or ask which of several.
> Diagnose missing skills with `/setup-vskills` before any requested repair.
> A readiness question grants no merge. “Pause and resume later” saves only.

Verify `ship`, `land`, `snapshot`, `resume-work`, and `ship-record` are discoverable before enabling
the rule. A saved preference never overrides current permissions, independent
review, model availability, budget or merge authority.
