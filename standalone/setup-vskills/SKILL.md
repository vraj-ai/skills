---
name: setup-vskills
version: 3.0.0
description: Set up vskills on a machine or project, update installed skills and packs, check installation health, or repair missing harness links. Use for first installs, vskills doctor, onboarding a repo, and setup-pstack model routing.
recommended: true
argument-hint: "[check | install | update | project] [scope]"
---

# Setup vskills

Follow the requested scope. A status check is read-only. A machine update leaves projects, hooks and model routing alone. For project-only work go straight to [project setup](references/project.md). On a first full setup install the catalogue and packs, then offer optional configuration together. Reuse decisions the user already made.

## Check the machine

Use Node 18+ and one trusted CLI throughout. Prefer the requested build. From a trusted catalogue checkout use `node bin/vskills.js` in place of `vskills`. Otherwise check the command path and `vskills --version`. For an offline check use an existing CLI or inspect files directly. For a registry install use `npx @vskills/cli@latest` or install the CLI globally if requested. An update copies the running CLI's bundled catalogue. Check the source before replacing a newer or pinned build.

The install root is `~/.agents/skills`. Inspect its `.vskills-config.json` (selection and absolute target directories) and `.vskills-manifest.json` (managed copies). Run `vskills doctor`. It checks selected skills, dependencies, content and every configured link offline. If packs are in scope, [check their links separately](references/packs.md). Stop here for status.

If doctor is unavailable, use `vskills list`, compare installed files with the intended source and resolve each expected target link to its managed directory. List alone can miss stale content and broken links. Report any unverified scope.

## Apply only the requested change

| Situation | Action |
|---|---|
| Clean first install | `vskills init` for recommended skills. Use `--all` or `--only` only for an explicit selection. |
| Existing install or missing target links | `vskills update` preserves the saved selection. For one managed skill use `vskills update <name>`. |
| Add a requested skill | `vskills add <name>` includes dependencies. Adding an opt-in skill can turn the recommended subscription into a fixed list. |
| Add a harness | Confirm its native skill directory and authorization to change configuration. Merge it into `targets`, preserving existing targets, selection and other keys. Without configured targets the default is `~/.claude/skills`. Never target the install root itself. Then update. |

Inspect conflicts before writes. Noninteractive init can replace existing copies. If metadata is missing or corrupt on an occupied machine, preserve the files and recover ownership first. A full update can retire deselected skills. Leave local edits and foreign links intact. Never force a replacement without explicit approval covering all affected copies.

For full setup or pack updates follow [packs](references/packs.md). For requested hooks, model routing or onboarding use [project setup](references/project.md).

## Verify

Repeat the relevant checks. Report the CLI source, verified skill and link counts, changes, conflicts and the smallest remaining action. Distinguish local link health from upstream freshness. Verify requested names explicitly. Respect intentional omissions. Reload affected sessions if discovery is cached.
