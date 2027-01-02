# Personalize delivery

The delivery lead and setup share this intake. Use it once on first full setup or first new delivery, and again on an explicit request to change preferences. Skip it for status, updates, queue lookups, planning-only requests, recaps, checkpoints and delegated jobs.

## Read before asking

Use the trusted CLI's `vskills profile workflow`. It reads just the workflow and routing profile. A null workflow means no saved delivery preferences. A null profile means the default ask mode. Keep an existing profile, even when the workflow is new. If unavailable or invalid, explain the gap briefly, preserve the files and use task instructions plus the [profile fallback](profiles.md).

Recheck each project's rules, tracker, verification commands, available skills and actual host capabilities. Respect existing user preferences and reuse authorized evidence. Never infer access or budgets from installed tools. Offer deeper history analysis via `calibrate` only when useful. Do not scan unrelated conversations during onboarding.

## Propose one fit

For an existing workflow, apply it without an interview. For a new one, propose a short, concrete working agreement tailored to what you found. Ask only about unresolved decisions, grouped into one choice to accept, adjust or skip. For example:

> I can handle routine fixes directly, outline bigger changes, keep updates short and stop after local verification. I'll work solo. Save this on this machine, adjust it, or just handle this task?

Explain what will happen on the user's actual task. Use their words. Let them choose routing only if they want it or it remains undecided. Never require an account inventory. An explicit one-task direction takes priority and is never saved as a default. If the user skips, is unavailable or requests no questions, write nothing. Continue authorized work using existing settings and the normal task choice. Avoid blocking a small fix on optional onboarding.

## Apply the agreement

- **planning** — `adaptive` handles simple changes directly and outlines consequential work. `direct` proceeds without a separate planning message. `outline` previews the steps. `confirm` waits for the user's agreement on the plan before edits. Combine plan and routing questions where possible.
- **updates** — `brief` leads with outcomes, evidence and blockers. `detailed` also explains decisions and tradeoffs. Always answer direct questions.
- **delivery** — `local` stops after local verification and review, before publishing. `pr` targets a verified ready-to-review PR within current authority. Neither grants permission to publish, merge, deploy or spend.
- **routing** — Keep existing choices unless changed explicitly. Offer solo, ask per task or automatic within approved limits. For automatic routing, inspect live roles, provider/model IDs, effort and child slots first. Use the [task planner](profiles.md) to choose feasible assignments. Preserve repo review gates. A saved preference never authorizes a swarm.
- **guidance** — Optional per-model tier (`lean` for frontier models, `guided` for smaller/worker models) managed via `vskills profile guidance`. Frontier models stay concise; guided workers receive ordered steps and explicit check templates.

On a rough or spoken request, translate symptoms into testable requirements internally. Distinguish alternative causes before selecting a technique. Preserve constraints, correct obvious dictation errors and clarify material ambiguity. For a requested vocabulary lesson or rewrite, use `vframe` when installed. Honor an explicit choice of pstack's `reframe`. A rewrite alone starts no implementation.

## Save only by agreement

Preview the exact choices and their machine-wide scope. After approval, pass one JSON argument to the same CLI. Example:

```sh
vskills profile workflow '{"workflow":{"planning":"adaptive","updates":"brief","delivery":"local"}}'
```

Omit `profile` to preserve existing routing. To save a new choice together, include a sibling `"profile":{"mode":"solo"}` or `"profile":{"mode":"ask"}`. For automatic routing, include the approved profile and pass current HOST JSON as a second argument, for example:

```sh
vskills profile workflow '{"workflow":{"planning":"outline","updates":"brief","delivery":"pr"},"profile":{"mode":"auto","allow":["C"],"reviewer":"critic","maxAgents":1}}' '{"slots":1,"models":["critic"]}'
```

Replace examples with real choices. Verify with `vskills profile workflow`. Only the settings go into the install root's `.vskills-config.json`. Keep private history, credentials, host inventory and project-specific instructions out. On errors, report the unsaved change. Never broaden an unavailable role or silently replace the user's provider.
