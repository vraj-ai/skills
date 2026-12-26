# Optional configuration

Use only the requested sections. Confirm the project root and inspect existing files first. Group any outstanding choices in one short proposal with paths and effects. Get approval before changing project or harness configuration. Preserve human edits and skip satisfied steps.

## Harness

- **Model routing.** Run `/setup-pstack` when requested. Verify available models and the host's rules location. Examples include `~/.cursor/rules/pstack-models.mdc` and `~/.claude/rules/pstack-models.md`. Reuse existing rules. Keep credentials out of them.
- **Automatic checkpoints.** Offer `vskills record observe` on supported stop and pre-compaction events. It records branch, head and dirty paths beside the open record. It never updates the agent's attestation. Verify the command in the host environment. Merge only the approved entries from the installed ship-record skill's `references/hooks.md` into the named host and scope. Preserve existing hooks and avoid duplicates.

## Project

For the vskills catalogue itself use [its local documentation instructions](vskills-repo.md) instead of scaffolding a consumer project.

1. Find the project's own build, test, lint, tracker, decision records and user-facing verification commands. Where authorized, run `git fetch` and `vskills doctor --project` to find a `verify-*` skill the checkout lacks. Reuse an existing skill or harness. Offer `/create-verification-skill` for a gap and `/maintain-verification-skill` for drift.
2. For a requested scaffold run `node <setup-vskills>/scripts/init-context.mjs <project-root>`. It creates missing `AGENTS.md` and `CONTEXT/architecture.md`. Both paths must be in scope. Preview any further edits and preserve existing conventions.
3. For a first design, use `/how`, `/why` or `/teach` where existing code needs explanation. Use `/grill` for unresolved product choices and `/architect` for design tradeoffs. Record agreed purpose, decisions, invariants, non-goals and boundaries.
4. Keep `AGENTS.md` slim: only repo-specific rules, architecture notes, verified commands including `verify-<app>`, the tracker pointer and where decisions live. Point to vskills in one line for the workflow and the current frontier model roster, ship-record's `references/models.md` in the install root; never copy model lists into repo instructions. Offer the [task profile rule](profiles.md) before scaffolding. Verify all four commands and ship-record are discoverable before enabling it. With approval append `--profiles` to the initializer command above. It preserves existing files. Merge the rule into existing instructions only with approval.
5. Leave the PR review bot off unless requested. Follow `/pr-review` from a trusted checkout with its templates. Confirm provider, auth method, endpoint, model and secret **name**. Never write secret values.

Review the resulting diff and run applicable checks. Report files changed, checks skipped and any unresolved decisions.
