# skills

vskills catalogue and installer for `vraj-ai/skills`. Node >= 18. `npm test` runs the suite. `node scripts/validate-skills.mjs` lints skill frontmatter and cross-references.

For the workflow and the current frontier model roster, see the vskills skills: ship-record's `references/models.md`. Frontier models take ambitious, end-to-end autonomous tasks through `/ship` and `/land`. An authorized swarm is in scope when the work has independent lanes. Evidence-based routing, verification, and PR readiness still apply.

## Which skill

pstack `/poteto-mode` is the inner loop: understand, design, build, verify, interrogate, ship. Install pstack beside this catalogue. Do not copy it into the repo. These skills own the queue and delivery.

- Start delivery with `/ship`. A solo Small fix may skip `vskills profile plan` and the ship record. Otherwise classify with `vskills profile plan` and ship-record's `references/profiles.md`. Carry the requested change through to a verified, ready-to-review PR. Use `/how`, `/why`, `/recall`, `/teach` and `/architect` when they resolve uncertainty, and `/grill` for product decisions. Use `/issues` for separately deliverable units. For complex work apply the relevant `/poteto-mode` guidance inside `/ship`. Prove the result with the repo's `verify-<app>` skill. Hand PRs to `/land` for readiness.
- Product questions only: `/grill`. Agreed work to queue without building: `/issues`. When a repo has a `verify-<app>` skill, name that feature in Verification.
- Stopping before done: `/snapshot` completes the ship record (`$(git rev-parse --git-common-dir)/vskills/ship/<slug>.md`, never committed). `/resume-work` continues at its phase. An in-chat catch-up maps to pstack `/ketchup`.
- Merge is `/land`, and only with explicit authority. Self-merge is off (fleet ADR 0003).

`/route` maps an intent to one of these. It must not send the same request to both `/ship` and `/poteto-mode`. Task profiles A–E choose solo work, independent review, or an authorized swarm from live host limits. A saved preference never grants merge, spend, or unverified swarm authority.

## Verify

Before claiming this repo works, run `.cursor/skills/verify-skills`: `node scripts/validate-skills.mjs`, then `npm test`. Paste both summaries. A model verdict is not a pass.

## Tracker and context

GitHub Issues on `vraj-ai/skills` via `gh`. This repo does not commit `docs/` or `CONTEXT/` (see `setup-vskills`). Consumer projects keep durable decisions in their own `CONTEXT/architecture.md`.

## Authority

Do not merge, force-push `main`, or commit secrets. Open ready-to-review PRs. Opening a PR is the delivery.
