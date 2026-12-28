---
name: setup-vskills
version: 3.8.0
description: Sets up vskills on a machine or project, installs or updates skills and packs, checks health with vskills doctor, repairs missing harness links and personalizes the shipping workflow, task profiles and model routing preferences, including setup-pstack.
dependencies: [ship-record]
recommended: true
argument-hint: "[check | install | update | project | profiles] [scope]"
---

# Setup vskills

Follow the requested scope. A status check is read-only. A machine update leaves projects, hooks and model routing alone. For project-only work go straight to [project setup](references/project.md). For profiles only use [task profiles](references/profiles.md) without reinstalling anything. On first full setup install the catalogue and packs, then offer optional configuration together. Read only the reference for each requested option. Reuse decisions the user already made.

## Teach the daily workflow

On first setup or onboarding, show the user these examples. Explain that the agent handles supporting skills internally.

| Command | What happens |
|---|---|
| `/ship fix duplicate invoices` | Classify the work, implement and verify up to the authorized endpoint. |
| `/land 42` | Clear checks, conflicts and review threads, then merge. The request to land is the approval. |
| `/snapshot invoices` | Save the current phase, evidence and next action locally. |
| `/resume-work invoices` | Reconcile the saved state and verify current work before declaring readiness. |
| `/catchup` | Recap an old thread, then stop. |
| `/vframe <rough idea>` | Explain the terms and rewrite the request. Choose quick, standard or deep, or let the skill decide. |
| `/calibrate` | Propose workflow changes from repeated corrections. |

On first full setup after installation, or for `/setup-vskills profiles`, use [personal setup](references/profiles.md). Follow ship-record's `references/personalize.md` once, just as on first ship. Reuse approved choices. Show only commands that are installed. Do not prompt on status checks or routine updates.

## Check the machine

Use Node 18+ and one trusted CLI throughout. Prefer the requested build. From a trusted catalogue checkout use `node bin/vskills.js` in place of `vskills`. Otherwise check the command path and `vskills --version`. For an offline check use an existing CLI or inspect files directly. For a registry install use `npx @vskills/cli@latest` or install the CLI globally if requested. An update copies the running CLI's bundled catalogue. Check the source before replacing a newer or pinned build.

The install root is `~/.agents/skills`. Inspect its `.vskills-config.json` (selection and absolute target directories) and `.vskills-manifest.json` (managed copies). Run `vskills doctor` (use `vskills doctor --offline` for a local check). It checks selected skills, dependencies, content and every configured link. An installed CLI also compares itself with `main`. `source: differs from main` signals a content difference even with 0 issues. Check which build is intended before updating. Local checkouts and `--offline` skip that comparison. For a full install or update use `vskills doctor --full` (add `--offline` for local checks). Separate core, pack, plugin and live provider results. For packs see [pack recovery](references/packs.md). Stop here for status.

If doctor is unavailable, use `vskills list`, compare installed files with the intended source and resolve each expected target link to its managed directory. List alone can miss stale content and broken links. Report any unverified scope.

## Apply only the requested change

| Situation | Action |
|---|---|
| Clean first install | `vskills init` for recommended skills. Use `--all` or `--only` only for an explicit selection. |
| Existing install or missing target links | `vskills update` preserves the saved selection. For one managed skill use `vskills update <name>`. |
| Add a requested skill | `vskills add <name>` includes dependencies. Adding an opt-in skill can turn the recommended subscription into a fixed list. |
| Add a harness | Confirm its native skill directory and authorization to change configuration. Merge it into `targets`, preserving existing targets, selection and other keys. Without configured targets the default is `~/.claude/skills`. Keep all targets outside the install root. Then update. |

Inspect conflicts before writes. Noninteractive init can replace existing copies. If metadata is missing or corrupt on an occupied machine, preserve the files and recover ownership first. A full update can retire deselected skills. Leave local edits and foreign links intact. Never force a replacement without explicit approval covering all affected copies.

For full setup or pack updates follow [packs](references/packs.md). For requested hooks, model routing or onboarding use [project setup](references/project.md).

## Verify

Repeat the relevant checks. Check the full installation after changing targets. Restore missing pack links only within the requested scope. Report the CLI source, verified skill and link counts, changes, conflicts and the smallest remaining action. Distinguish local link health from upstream freshness. Verify requested names explicitly. Respect intentional omissions. If discovery is cached, report which sessions need a reload.
