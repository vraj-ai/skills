<p align="center">
  <img src="assets/hero.svg" alt="vskills: a terminal running /ship on a feature through design, build, verify, and review, then /land merging the verified PRs bottom-up" width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@vskills/cli"><img src="https://img.shields.io/npm/v/@vskills/cli?label=%40vskills%2Fcli&color=8957e5" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D18-3fb950" alt="node >= 18">
  <img src="https://img.shields.io/badge/runtime%20deps-0-3fb950" alt="zero runtime dependencies">
</p>

<h3 align="center"><code>/ship</code> opens a verified PR. <code>/land</code> merges it only when you say so.</h3>

<p align="center">
  <a href="#why-mechanical-checks">Verify guard</a> ·
  <a href="#the-workflow">Workflow</a> ·
  <a href="#model-tier-guidance">Model tiers</a> ·
  <a href="#set-it-up">Set it up</a> ·
  <a href="#the-skills">All 12 skills</a> ·
  <a href="#cli-reference">CLI</a>
</p>

**Code, types, and tests enforce mechanics. Skills hold only durable judgment.**

Coding agents are fast, confident, and happy to grade their own homework.
`vskills` is a zero-dependency Node CLI and 12-skill catalogue built around two
everyday commands (`/ship` and `/land`) plus ten compact supporting skills:

1. **Mechanical proof before PRs** — `vskills record verify` fails closed if
   `HEAD`, staged files, working tree diffs, or untracked files/symlinks mutate
   mid-run, or if a passing command produced no passing test count;
   `vskills record verdict check` verifies exact-SHA independent review.
2. **Decide before coding** — three short judgment files (`/design-principles`,
   `/project-goals`, `/empirical-research`) settle invariants, verification
   bars, and falsifying checks up front.
3. **Model-tier guidance (`lean` vs `guided`)** — lets a lead shape delegation
   briefs by model capability (`lean` constraints for frontier models, `guided`
   ordered steps and check templates for smaller/worker models), calibrated from
   real friction via `/calibrate`.

## Why mechanical checks

Prompts alone don't stop a false pass when a test run mutates the checkout or
executes zero tests. `vskills record verify` turns both failures into exit codes:

```text
$ vskills record verify -- npm test
ℹ tests 267 · pass 267 · fail 0
verify: OK  head=f9a691a4fe11  clean=true  command=npm test

$ vskills record verify -- node -e "fs.writeFileSync('app.js','changed'); console.log('pass 1')"
verify: FAILED — checkout mutated during verification (index, tracked files or untracked files changed during the run)
# exit 3

$ vskills record verify -- true
verify: FAILED — zero-work guard triggered (no passing test count observed (pass --allow-zero-tests for non-test commands))
# exit 4
```

**Setting this up with an agent?** Give it this repo and the
[prompt below](#set-it-up). It needs no other context.

## The workflow

<p align="center">
  <img src="assets/workflow.svg" alt="Set up once with /setup-vskills. Decide with /design-principles, /project-goals and /empirical-research. Deliver with /ship and /land. Recover with /snapshot, /resume-work and /catchup. Evolve with /calibrate." width="100%">
</p>

| Layer | Command | When to use it | What you get |
|---|---|---|---|
| **Decide** | `/design-principles` | Starting a project or settling a tradeoff | Short, falsifiable principles and hard delivery invariants |
| **Decide** | `/project-goals` | Defining how success is measured | Priority order, observable user outcomes, verification bars and stopping points |
| **Decide** | `/empirical-research` | Testing a new ask, assumption or speed claim | Primary-source check, falsifying prototype or ABBA measurement |
| **Deliver** | `/ship` | Building or fixing a task end to end | A verified, independently reviewed, ready-to-review PR |
| **Deliver** | `/land` | A PR or stack is ready to go in | Conflicts, checks and review threads cleared, then merged bottom-up |
| **Recover** | `/snapshot` | Stopping before work is finished | Local state, decisions and next action saved without pushing |
| **Recover** | `/resume-work` | Picking up paused or interrupted work | Prior claims re-checked against the live worktree before continuing |
| **Recover** | `/catchup` | Returning to an old thread | Read-only recap of goal, decisions, progress and stopping point |
| **Frame** | `/vframe` | A rough idea or spoken note | Precise engineering brief with adaptive depth (`quick`, `standard`, `deep`) |
| **Evolve** | `/calibrate` | Recurring friction or model-fit issues | Evidence-backed fixes: mechanical checks first, model-tier tuning, zero-lift cuts |
| **Setup** | `/setup-vskills` | Once per machine, then once per project | Skills installed, checked and fitted to your harnesses and preferences |

Most tasks only need two commands:

| Situation | Path |
|---|---|
| Clear task | `/ship` → `/land` |
| Rough idea or unfamiliar domain | `/vframe` → `/empirical-research` → `/ship` → `/land` |
| Stopping partway or hitting a usage limit | `/snapshot` → later `/resume-work` → `/land` |
| Old thread you've forgotten | `/catchup` → `/resume-work` → `/land` |
| Recurring agent friction | `/calibrate` |

**Authority stays explicit.** `/ship` stops at an open PR. Asking to `/land` a
specific PR or stack is your approval to merge it once required checks pass and
an independent reviewer approves the exact current patch. Saved preferences,
handoffs, and old sessions never grant permission to push, merge, deploy, or
spend.

## Model-tier guidance

Different model tiers respond differently to prompt density — the working
hypothesis behind `vskills` guidance tiers is that frontier models work best
with short judgment files and mechanical checks, while smaller or cheaper worker
models benefit from explicit step ordering and verification templates. Guidance
tiers do not rewrite installed skills; they shape the briefs a lead writes for
delegated models (resolved from saved overrides first, then a model-name
heuristic, then `defaultTier`):

- **`lean`** (frontier models) — concise judgment, constraints, invariants, and
  verification bars. No hand-holding or boilerplate ceremony.
- **`guided`** (smaller or worker models) — ordered steps, exact file
  boundaries, reproduction-first commands, explicit check templates, and strict
  repair stops.

```bash
vskills profile guidance                                # inspect saved model-tier overrides
vskills profile guidance resolve deepseek-v4.1-flash    # -> { tier: "guided", source: "heuristic", ... }
vskills profile guidance set '{"defaultTier":"lean","models":{"my-worker":{"tier":"guided","notes":["list exact files","run verification verbatim"]}}}'
```

When configured, `vskills profile plan` attaches the resolved `guidance` tier
and calibrated notes to each bound model, and `/calibrate` recommends cutting
zero-lift rules for `lean` models or adding explicit guardrails for `guided`
models based on real session evidence.

## Set it up

**With an agent (recommended).** Paste this into any coding agent that can run
shell commands:

```text
Set up vskills on this machine from https://github.com/vraj-ai/skills
Read the "Agent setup runbook" section of its README.md and follow it exactly.
Keep my existing skills and settings. Ask before replacing anything.
Finish with the runbook's report.
```

**By hand.** Requires Node 18+ and Git.

```bash
git clone https://github.com/vraj-ai/skills.git ~/.agents/vskills
cd ~/.agents/vskills
node bin/vskills.js init
npm install -g .
vskills doctor --offline
```

**From npm.** `npx @vskills/cli init` installs the latest published npm release
without a clone (check `npm view @vskills/cli version`; clone this repo directly
when you want unreleased changes on `main`).

> **What `vskills init` touches (and how to undo it)**
> - **Writes only:** copies managed skills into `~/.agents/skills/<name>` (`%USERPROFILE%\.agents\skills\<name>` on Windows), stores `.vskills-config.json` and `.vskills-manifest.json` there, and links them into each configured target (default: `~/.claude/skills/<name>`).
> - **Never touches:** your repos, git config, shell rc files, or foreign non-colliding skills. Any conflicting skill overwritten by `--yes` or `--force` is moved intact into `~/.agents/skills/.vskills-backup/` first.
> - **To undo:** remove the symlinks from your target directory (e.g. `~/.claude/skills/<name>`) and delete `~/.agents/skills/<name>` plus `.vskills-manifest.json` / `.vskills-config.json`.

## Agent setup runbook

This section is written for an agent performing setup with no earlier context.
Work through the steps in order and verify each result before moving on.

**Rules**

- Writing to `~/.agents` and the skill folders named below is in scope. Hooks,
  global instruction files, model routing and project files require the user's
  approval first.
- Never use `--force`, `sudo`, or delete a skill to bypass a conflict. Report it.
- Never report a step done without seeing its verification check pass.

**1. Check the machine.** Run `node --version` (18+) and `git --version`, then
list `~/.agents/skills` (`%USERPROFILE%\.agents\skills` on Windows).

| What you find | What to do |
|---|---|
| Missing or empty | Fresh install. Continue. |
| Contains `.vskills-manifest.json` | Already managed. In step 4 run `update` instead of `init`. |
| Skills but no manifest | Compare names with [the skills](#the-skills). Ask the user before step 4 if any collide. |

**2. Get the source.** Clone to a permanent location (or fast-forward an
existing clone).

```bash
git clone https://github.com/vraj-ai/skills.git ~/.agents/vskills
cd ~/.agents/vskills
```

**3. Choose target harnesses.** Skills are copied to `~/.agents/skills` and
linked into each directory in `targets` (default: `~/.claude/skills`).

| Harness | What it needs |
|---|---|
| Claude Code | Default (`~/.claude/skills`). |
| Codex, OpenCode | Reads `~/.agents/skills` directly. |
| Cursor | Reads `~/.claude/skills` automatically. |
| Anything else | Merge its user-level skills directory as an absolute path into `~/.agents/skills/.vskills-config.json` under `targets`. |

**4. Install the catalogue.** If step 1 found unmanaged skills with the same
names as this catalogue, stop and ask the user before continuing — `--yes`
overwrites conflicting same-named skills after moving the old copies into
`~/.agents/skills/.vskills-backup/`.

```bash
node bin/vskills.js init --yes        # or: node bin/vskills.js update (skips local edits)
node bin/vskills.js doctor --offline
```

Pass: `doctor` exits 0 with `0 issues`.

**5. Optional companion packs.** Several optional steps inside `/ship` can use
companion packs (`pstack`, Addy Osmani, Matt Pocock, caldoai). Tell the user
first and skip if they want core `vskills` only.

```bash
node ~/.agents/skills/setup-vskills/scripts/install-packs.mjs
node ~/.agents/skills/setup-vskills/scripts/install-packs.mjs --check
```

**6. Put `vskills` on `PATH`.**

```bash
npm install -g .
vskills --version
```

If global install isn't writable, report that instead of using `sudo` —
`node <clone>/bin/vskills.js` supports the exact same commands.

**7. Verify & agree on defaults.** Run `vskills doctor --full` (or `vskills doctor`
if step 5 was skipped), ask the user to reload their agent, and offer one short
personalization proposal per
[personalize.md](delivery/ship-record/references/personalize.md).

## Set up a project

Open any repo and run `/setup-vskills project`. It inspects build, test, lint,
and tracker commands, checks for an existing `verify-*` skill (`vskills doctor --project`),
and offers to scaffold `AGENTS.md` and `CONTEXT/architecture.md` without
overwriting human edits. Keep `AGENTS.md` slim and point to
[references/models.md](delivery/ship-record/references/models.md) for the
frontier model roster rather than duplicating model lists across repos.

## How `/ship` and mechanical checks work

<p align="center">
  <img src="assets/flow.svg" alt="Ship classifies risk, decides invariants and goals, builds and proves with fail-closed checks, gets independent review, and hands off to Land. Snapshot saves progress and resume-work reconciles it." width="100%">
</p>

- **Adaptive sizing.** Solo **Small** fixes skip profile planning and the ship
  record through readiness. Straightforward solo **Medium** work runs profile
  planning and can defer only the record until a pause, handoff, blocker,
  repair round, or agent dispatch. **Feature** work, stacks, and pauses always
  checkpoint a local record in `$(git rev-parse --git-common-dir)/vskills/ship/<slug>.md`.
- **Fail-closed verification.** Wrap key test commands in
  `vskills record verify -- <cmd>` to isolate `GIT_*` env vars, fail closed if
  `HEAD`, staged files, working tree diffs, or untracked files/symlinks mutate
  mid-run (exit 3), and require positive passing-test output unless
  `--allow-zero-tests` is passed explicitly (exit 4). Run
  [check-quality.mjs](delivery/ship/scripts/check-quality.mjs) when tests or
  thresholds change.
- **Exact-SHA independent review.** `/land` verifies independent approvals
  against both live PR base and head SHAs via `vskills record verdict check`
  (or `verdict compare` read-only for recordless readiness). Any edit after
  review invalidates the old verdict.
- **Bounded repair loops.** Change hypothesis after two identical failures;
  stop after three consecutive stalls or six total attempts, carrying counts
  across handoffs and resumes.
- **Task profiles (A–E).** `vskills profile plan` classifies tasks from live
  host capabilities without dispatching anything: **A** direct answer, **B**
  solo delivery, **C** independent review or advisor council, **D** up to 5
  independent workers, **E** up to 15 workers + reserved reviewer. The
  [matched pilot](evals/workflow/README.md) documents the comparison harness.

## The skills

Install the recommended set with `npx @vskills/cli init` (installs all 12
skills via dependencies), or add any single skill with `npx @vskills/cli add <skill>`.

**Decide** — durable judgment before code

| Skill | Use when |
|---|---|
| [`design-principles`](decide/design-principles/SKILL.md) | Establishing or applying durable tradeoffs, defaults, and hard delivery invariants (real artifact, evidence over report, independent verdict, bounded repair, named constraints) |
| [`project-goals`](decide/project-goals/SKILL.md) | Defining priority order, observable user outcomes, verification bars, and stopping points for a project or subsystem |
| [`empirical-research`](decide/empirical-research/SKILL.md) | Testing new asks, assumptions, or performance claims with primary sources, falsifying prototypes, and interleaved ABBA measurements |

**Deliver** — execution, landing, and mechanical state

| Skill | Use when |
|---|---|
| [`ship`](delivery/ship/SKILL.md) | Implementing, verifying, and opening a reviewed PR up to your authorized endpoint |
| [`land`](delivery/land/SKILL.md) | Driving open PRs or stacks to merge-ready and merging bottom-up once you ask to land them |
| [`ship-record`](delivery/ship-record/SKILL.md) | Checking local delivery records, running fail-closed verification guards, comparing review verdicts, and exporting/importing handoffs |

**Lifecycle, framing, calibration & setup**

| Skill | Use when |
|---|---|
| [`snapshot`](standalone/snapshot/SKILL.md) | Pausing unfinished work locally with state, decisions, and one concrete next action (no push authority) |
| [`resume-work`](standalone/resume-work/SKILL.md) | Continuing paused or interrupted work by re-checking prior claims against the live worktree |
| [`catchup`](standalone/catchup/SKILL.md) | Getting a read-only recap of an old conversation before deciding whether to continue |
| [`vframe`](standalone/vframe/SKILL.md) | Turning a rough idea or voice note into a precise engineering brief (quick, standard, or deep) |
| [`calibrate`](standalone/calibrate/SKILL.md) | Improving your workflow and model-tier guidance (*lean* vs *guided*) from recurring friction, preferring mechanical checks and pruning zero-lift rules |
| [`setup-vskills`](standalone/setup-vskills/SKILL.md) | Installing or updating vskills and companion packs, running doctor checks, and personalizing preferences |

## Skills from elsewhere

Optional companion packs are fetched directly from their upstream repos by
[install-packs.mjs](standalone/setup-vskills/scripts/install-packs.mjs) into
`~/.agents/packs/<pack>` (never vendored into this repo):

| Pack | What `/ship` can borrow from it | Source |
|---|---|---|
| pstack | `/recall`, `/how`, `/why`, `/teach`, `/architect`, `/interrogate`, `/poteto-mode`, verification skills, `/setup-pstack`, `/reframe`, `/ketchup` | [cursor/plugins](https://github.com/cursor/plugins/tree/main/pstack) |
| Addy Osmani | Production safeguards: security, accessibility, performance, launch checks | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) |
| Matt Pocock | Domain modeling, TDD, codebase architecture | [mattpocock/skills](https://github.com/mattpocock/skills) |
| caldoai | `/untangle-codebase` for scoped cleanup when structure blocks a fix | [caldoai/skills](https://github.com/caldoai/skills) |

Priority order when names collide: `vskills` → `pstack` → `addyosmani` →
`mattpocock` → `caldoai`. Existing foreign paths are left untouched unless
`--force` is passed (which backs up real directories first).

## CLI reference

Node 18+. From a clone, `node bin/vskills.js` runs the local checkout directly.

```bash
npx @vskills/cli init                        # install the recommended set (all 12 skills via deps)
npx @vskills/cli init --only ship,land       # install specific skills + their dependencies
npx @vskills/cli add <skill>                 # add one skill + its dependencies
npx @vskills/cli update [skill...]           # refresh managed skills, preserving local edits
npx @vskills/cli list                        # show install status, drift, and tier
vskills doctor [--offline] [--full]          # check links, drift, source freshness, and packs
vskills doctor --project                     # find this repository's verify-* skill
vskills profile workflow [SETTINGS [HOST]]   # inspect or save delivery preferences
vskills profile guidance [set JSON | resolve MODEL]  # inspect, save, or resolve lean vs guided tier
vskills profile plan TASK [HOST]             # classify a task and preview feasible team options
vskills record verify -- <command...>        # fail-closed checkout-stability & zero-work verification gate
vskills record checkpoint <slug>             # attest, observe, and check a local ship record
vskills record reconcile [slug] [--dry-run]  # close land records whose PRs have merged
```

Skills are copied into `~/.agents/skills/<name>` (`%USERPROFILE%\.agents\skills\<name>` on Windows)
and linked into each configured target directory. Local edits are preserved by
`update` unless `--force` is passed, and replaced copies are backed up to
`~/.agents/skills/.vskills-backup/`.

<details>
<summary><b>Windows notes</b></summary>

The commands are identical in PowerShell (replace `<skill>` with a real name).

On Windows, vskills asks for a directory junction, which needs neither
Developer Mode nor an elevated shell, so a stock corporate laptop can install
without a privilege request.

Junctions do have one limit. They are NTFS reparse points and cannot point at a
network location, so a `%USERPROFILE%` redirected to a UNC path or living on a
non-NTFS volume will fail. vskills then retries as a real directory symlink,
which supports remote targets but needs Developer Mode or an elevated shell. If
both fail, the skill still installs into the install root and the run reports
which targets were left unlinked. Re-run `init` once the condition is fixed.

</details>

## Contributing & verification

Prove every change before opening a PR:

```bash
node scripts/validate-skills.mjs && npm test
```

```
bin/              the vskills CLI entrypoint
src/              installer, doctor, and profile/guidance CLI
decide/           elemental judgment skills (principles, goals, empirical research)
delivery/         ship, land, and ship-record (records, verdicts, verify gate)
standalone/       recovery, framing, calibration, and setup skills
evals/            structural, routing, behavioral, and matched-comparison evals
scripts/          validators, test runner, and coexistence checks
test/             zero-dependency Node test suite
assets/           README diagrams
.cursor/skills/   project-local verify-skills & critique-vskills (not installed)
```

## Credits

- [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan
  (`@poteto`, MIT): inspiration for the short-judgment-files / mechanical-checks
  split, the Decide layer, and the inner loop `/ship` can borrow. Standalone
  `/vframe` adapts pstack's `/reframe` with attribution and license in
  [VENDORED.md](VENDORED.md).
- [mattpocock/skills](https://github.com/mattpocock/skills) and
  [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills):
  optional companion packs fetched directly via `install-packs.mjs`.
- [OpenAI skills catalog](https://github.com/openai/skills): reviewed as
  inspiration; see [VENDORED.md](VENDORED.md).

## License

MIT, see [LICENSE](LICENSE).
