---
name: setup-vskills
version: 4.0.0
description: Sets up vskills on a machine or project, installs or updates skills and packs, checks health with vskills doctor, repairs missing harness links and personalizes the shipping workflow, task profiles and model routing preferences, including setup-pstack.
dependencies: [ship-record]
recommended: true
argument-hint: "[check | install | update | project | profiles] [scope]"
---

# Setup vskills

Follow the requested scope. A status check is read-only. A machine update leaves projects, hooks and model routing alone. For project-only work go straight to [project setup](references/project.md). For profiles or model guidance tiers only use [task profiles](references/profiles.md) without reinstalling anything. On first full setup install the catalogue and packs, then offer optional configuration together.

## Teach the daily workflow

On first setup or onboarding, show these examples and explain that the agent handles supporting skills internally.

| Command | What happens |
|---|---|
| `/design-principles` | Establish or apply durable tradeoffs, defaults and hard invariants. |
| `/project-goals` | Define priority order, observable outcomes and verification bars. |
| `/empirical-research <idea>` | Test asks, assumptions or perf claims with primary sources and falsifying checks. |
| `/ship fix duplicate invoices` | Classify the work, implement and verify up to the authorized endpoint. |
| `/land 42` | Clear checks, conflicts and review threads, then merge. The request to land is the approval. |
| `/snapshot invoices` | Save the current phase, evidence and next action locally. |
| `/resume-work invoices` | Reconcile the saved state and verify current work before declaring readiness. |
| `/catchup` | Recap an old thread, then stop. |
| `/vframe <rough idea>` | Explain the terms and rewrite the request (quick, standard, or deep). |
| `/calibrate` | Calibrate workflow, model-tier guidance (`lean` vs `guided`) and prune zero-lift rules. |

On first full setup after installation, or for `/setup-vskills profiles`, use [personal setup](references/profiles.md). Follow ship-record's `references/personalize.md` once, just as on first ship. Reuse approved choices and show only installed commands.

## Check the machine

Use Node 18+ and one trusted CLI throughout. From a trusted catalogue checkout use `node bin/vskills.js` in place of `vskills`. Otherwise check the command path and `vskills --version`. For a registry install use `npx @vskills/cli@latest` or install globally if requested.

The install root is `~/.agents/skills`. Inspect `.vskills-config.json` and `.vskills-manifest.json`. Run `vskills doctor` (or `vskills doctor --offline` locally) to verify selected skills, dependencies, content and every configured link. For a full install or update run `vskills doctor --full` (add `--offline` locally) and see [pack recovery](references/packs.md). Stop here for status.

“I can’t see my skills” calls for read-only diagnosis: check saved selection and dependency closure, installed bytes, resolved target, provider activation and session visibility in order, and compare a fresh session if available without changing links unless asked.

## Apply only the requested change

| Situation | Action |
|---|---|
| Clean first install | `vskills init` for recommended skills. Use `--all` or `--only` only for an explicit selection. |
| Existing install or missing target links | `vskills update` preserves the saved selection. For one managed skill use `vskills update <name>`. |
| Add a requested skill | `vskills add <name>` includes dependencies. |
| Add a harness | Confirm its native skill directory and authorization to change config. Merge into `targets` outside the install root, then update. |

Inspect conflicts before writes. Noninteractive init can replace existing copies (with backups). A full update retires deselected unmodified skills to `.vskills-backup` and leaves local edits and foreign links intact.

For full setup or pack updates follow [packs](references/packs.md). For requested hooks, model routing or onboarding use [project setup](references/project.md).

## Verify

Repeat the relevant checks. Report the CLI source, verified skill and link counts, changes, conflicts and the smallest remaining action. Distinguish local link health from upstream freshness. If discovery is cached, note which sessions need a reload.
