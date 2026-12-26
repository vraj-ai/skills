# Skill packs

Use the script beside this skill. **Before passing flags to an older copy, confirm it supports them in the source.** Old versions can interpret unknown flags as an install. If unsupported, inspect links directly or use a trusted newer copy. From the installed copy on a POSIX shell run

```sh
packs="$HOME/.agents/skills/setup-vskills/scripts/install-packs.mjs"
node "$packs" --check
```

Use the equivalent absolute path on other shells.

- `--check` verifies local pack sources and links offline. Missing packs, conflicts and broken links return nonzero. Intentional priority skips are reported separately.
- For an authorized link repair, `--repair-links` restores absent harness links for pack skills already linked in the install root. It leaves conflicts and absent packs alone. Recheck afterwards.
- `--status` compares Git revisions online. Use it for upstream freshness. Report unknown results, origin mismatches and pinned overrides. A lockfile entry alone cannot prove the links work.
- With installation or update authority, run `node "$packs"` without flags after catalogue setup. It clones or fast-forwards all four packs under `~/.agents/packs` and records revisions in `.vskills-packs.lock.json` in the install root. A `VSKILLS_PACK_<ID>` override uses its checkout as-is. Check Git failures even when cached links work. Repeat `--check`.

Priority is the managed catalogue, pstack, Addy Osmani, Matt Pocock, then caldoai (only `untangle-codebase`). Preserve existing foreign paths. `--force` applies across packs and targets, backs up real directories and unlinks foreign symlinks. Prefer resolving only approved conflicts individually.

If Claude Code already uses the pstack plugin, avoid a duplicate install. The pack command includes pstack. Confirm the desired source before changing it. For the checkout adapter see `pstack/docs/harness/claude-code.md` inside the pstack checkout.

## Full health check

Use `vskills doctor --full` for the catalogue plus all four managed packs. Add `--offline` to suppress remote lookups. Check flag support on older versions. It reports collisions, pack links, local checkout edits and revision status. Local changes, including intentional activation overrides, are separate from upstream freshness and fail full diagnostics. Review them before updating. It neither installs nor repairs. An absent pack checkout can have a separate plugin installation. Report these separately. For core-only setups use ordinary doctor.

Use `--inventory FILE` with `--full` to check an explicit local JSON snapshot from native discovery. Capture fresh skill paths and visible model IDs from the harness, with one entry per provider or namespace. Give the required skill and model names independently of what was found. Use the absolute directory containing each SKILL.md. Include only vskills commands and strip namespace prefixes. Example shape:

```json
{"observedAt":"2026-12-26T00:00:00Z","providers":[
  {"name":"editor","expected":["ship"],"skills":[{"skill":"ship","dir":"/absolute/path/to/ship"}],
   "requiredModels":["builder"],"models":["builder"]}
]}
```

Keep snapshots private. Include no credentials or account data. A listed model proves neither access nor remaining quota. A matching directory alone cannot prove activation in a cached session. Explicitly mark providers without fresh discovery unverified. Never edit plugin caches to make a check pass.
