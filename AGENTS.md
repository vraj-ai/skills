# skills

vskills catalogue and installer for `vraj-ai/skills`. Node >= 18. `npm test` runs the suite. `node scripts/validate-skills.mjs` lints skill frontmatter and cross-references.

Asked to install or set up vskills for someone? Follow the [agent setup runbook](README.md#agent-setup-runbook). The rest of this file is for changing this repo.

## Which skill

- `/ship` owns delivery through a verified, ready-to-review PR. Apply pstack `/poteto-mode` inside complex deliveries. Keep pstack installed separately and out of this repo. `/route` recommends one entry point.
- Use `/burn-limits` for bounded extra work before a reset or on request. Ask which provider to use if unspecified for this run. Verify its actual windows and preserve review capacity.
- Use `/vframe` for terminology and rewrites. Honor an explicit request for pstack's original `/reframe`.
- Use `/grill` for product questions alone, `/issues` to queue agreed work. Name the relevant `verify-<app>` feature in Verification.
- `/land` checks PR readiness and merges when the owner asks to land. Unrequested self-merge is off (fleet ADR 0003).
- `/snapshot` saves unfinished work in the Git common directory, never in a commit. `/resume-work` reconciles it. Use `/catchup` for a read-only recap of an old thread and `/calibrate` for workflow recommendations.

Follow ship-record's `references/profiles.md` for task choices and `references/models.md` for the current roster. A solo Small fix can skip profile planning and the record through single-PR readiness. Straightforward solo Medium work may defer only the record under `/ship` rules. Save-only requests proceed immediately. Preferences grant no spend, merge or swarm authority.

## Verify

Before claiming this repo works, run `.cursor/skills/verify-skills`: `node scripts/validate-skills.mjs`, then `npm test`. Paste both summaries. `node scripts/run-evals.mjs` checks lexical routing. Report live trials separately. A model verdict is not a pass.

## Tracker and context

GitHub Issues on `vraj-ai/skills` via `gh`. This repo does not commit `docs/` or `CONTEXT/` (see `setup-vskills`). Consumer projects keep durable decisions in their own `CONTEXT/architecture.md`.

## Authority

Do not force-push `main` or commit secrets. Open ready-to-review PRs. Opening a PR is the delivery. When Vraj asks to land a PR or stack, including through `/land`, that request is the merge approval for those PRs. Merge bottom-up once required checks pass, an independent reviewer approves the current patch, and conflicts and review threads are resolved. A readiness check or a handoff from `/ship` stops before merge. Otherwise do not merge.

## Reassess updates

After workflow changes apply `.cursor/skills/critique-vskills`. Keep the previous rubric weights fixed. Include new and known routing misses, proof of the changed behavior and the tradeoff accepted in the PR. Run paid or delegated comparisons only within the user's scope. A green CI result cannot award an editorial score.
