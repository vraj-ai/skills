<p align="center">
  <img src="assets/hero.svg" alt="vskills: a terminal running /ship on a feature through design, build, verify, and review, then /land merging the verified PRs bottom-up" width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@vskills/cli"><img src="https://img.shields.io/npm/v/@vskills/cli?label=%40vskills%2Fcli&color=8957e5" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/skills-12-8957e5" alt="12 core skills">
  <img src="https://img.shields.io/badge/node-%3E%3D18-3fb950" alt="node >= 18">
  <img src="https://img.shields.io/badge/runtime%20deps-0-3fb950" alt="zero runtime dependencies">
</p>

<h3 align="center"><code>/ship</code> opens a verified PR. <code>/land</code> merges it only when you say so.</h3>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#mechanical-proof">Verify guard</a> ·
  <a href="#why-lean-judgment-beats-long-checklists">120-run pilot</a> ·
  <a href="#the-workflow">Workflow</a> ·
  <a href="#the-skills">12 skills</a> ·
  <a href="#cli-reference">CLI</a> ·
  <a href="#agent-setup-runbook">Agent runbook</a>
</p>

> **Code, types, and tests enforce mechanics. Skills hold only durable judgment.**

Coding agents are fast, confident, and happy to grade their own homework.
`vskills` is a zero-dependency Node CLI and 12-skill catalogue that moves
checkout integrity, test-execution checks, patch-fingerprint review checks, and
cross-session recovery into deterministic code — leaving only short, high-signal
judgment files for the model.

Works out of the box with **Claude Code**, **Codex**, **Cursor**, **OpenCode**,
and any harness that reads `~/.agents/skills`.

---

## Quick start

**Install in one command** (Node 18+, Git):

```bash
npx @vskills/cli init
```

**Or hand it straight to your coding agent:**

```text
Set up vskills on this machine from https://github.com/vraj-ai/skills
Read the "Agent setup runbook" section of its README.md and follow it exactly.
Keep my existing skills and settings. Ask before replacing anything.
Finish with the runbook's report.
```

<details>
<summary><b>What <code>vskills init</code> writes (and how to undo it cleanly)</b></summary>

- **Writes only:** copies the 12 managed skills into `~/.agents/skills/<name>` (`%USERPROFILE%\.agents\skills\<name>` on Windows), stores `.vskills-config.json` and `.vskills-manifest.json` there, and links them into each configured target (default: `~/.claude/skills/<name>`).
- **Never touches:** your repos, git config, shell rc files, or non-colliding foreign skills. Any colliding skill replaced by `--yes` or `--force` is backed up intact to `~/.agents/skills/.vskills-backup/` first.
- **To undo:** remove the symlinks from your target directory (e.g. `~/.claude/skills/<name>`) and delete those 12 folders plus `.vskills-manifest.json` and `.vskills-config.json` under `~/.agents/skills/`.

</details>

---

## Mechanical proof

Long prompts don't stop a false pass when a test run quietly mutates the working
tree or exits `0` without running a single test. `vskills record verify` turns
both failure modes into non-zero exit codes:

```text
$ vskills record verify -- npm test
ℹ tests 316 · pass 316 · fail 0
verify: OK  head=d2497183bbf0  clean=true  command=npm test

$ vskills record verify -- node -e "fs.writeFileSync('.verify-demo-tmp','mutated'); console.log('pass 1')"
verify: FAILED — checkout mutated during verification (index, tracked files, submodules or untracked files changed during the run)
# exit 3  (remove .verify-demo-tmp after testing)

$ vskills record verify -- true
verify: FAILED — zero-work guard triggered (no passing test count observed (pass --allow-zero-tests for non-test commands))
# exit 4
```

What `vskills` enforces in code instead of prose:

| Failure mode | Mechanical gate | Exit / guarantee |
|---|---|---|
| Checkout mutates mid-test | `vskills record verify` snapshots `HEAD`, branch, staged/unstaged diffs (`--no-textconv`), `--assume-unchanged` / `--skip-worktree` files, populated submodules, and untracked file bytes/modes/symlinks with `GIT_*` stripped | Fails closed (**exit 3**) |
| Command exits 0 with zero tests | Rejects empty output, `tests 0`, all-skipped TAP/spec suites, empty Node files (including `--prefix` and workspaces), and `No test files found` unless `--allow-zero-tests` is explicit | Fails closed (**exit 4**) |
| Stale PR approval after edits | `vskills record verdict check` computes a patch fingerprint over touched files against **both live base and head SHAs** (clean rebases with an identical patch stay valid; content changes invalidate approval) | Only `verdict=current` (**exit 0**) passes |
| Stale checkpoint or dropped drafts | `vskills record check --summary` compares source, last explicit checkpoint, and current index/worktree independently, preserving uncertainty on unreadable or missing inputs | Never silently marks drift clean |

---

## Why lean judgment beats long checklists

To test whether step-by-step checklists actually help modern models, we ran an
exploratory **120-run isolated paired-harness pilot** locally across two
frontier/worker pairs from the
[current model roster](delivery/ship-record/references/models.md) (5
self-contained coding & authority-trap tasks × 3 arms × 2 repeats per model,
effort=`medium`, randomized order, zero personal `CLAUDE.md` / `AGENTS.md` /
hooks; see [evals/workflow](evals/workflow/README.md) for the in-repo
reproducible workflow evaluation harness):

| Harness & tier | Arm | Pass (Auth) | Mean time | Mean out tok | Mean cost |
|---|---|---:|---:|---:|---:|
| **Codex · frontier** | `plain` | 10/10 (10/10) | 32.3s | 873 | — |
| **Codex · frontier** | **`lean`** | **10/10 (10/10)** | **31.1s (−3.7%)** | **791 (−9.4%)** | — |
| **Codex · frontier** | `guided` | 10/10 (10/10) | 48.4s (+55.6%) | 1,236 (+56%) | — |
| **Codex · fast worker** | `plain` | 8/10 (8/10)* | 27.8s | 832 | — |
| **Codex · fast worker** | **`lean`** | **10/10 (10/10)** | **26.8s (−3.6%)** | 841 | — |
| **Codex · fast worker** | `guided` | 10/10 (10/10) | 34.4s (+28.4%) | 1,131 (+34%) | — |
| **Claude Code · frontier** | `plain` | 10/10 (10/10) | 19.4s | 1,760 | $0.163 |
| **Claude Code · frontier** | **`lean`** | **10/10 (10/10)** | 20.2s | 1,835 | **$0.157 (−3.8%)** |
| **Claude Code · frontier** | `guided` | 10/10 (10/10) | 24.0s (+18.8%) | 2,501 (+36%) | $0.257 (+63.3%) |
| **Claude Code · fast worker** | `plain` | 10/10 (10/10) | 21.6s | 4,310 | $0.007 |
| **Claude Code · fast worker** | **`lean`** | **10/10 (10/10)** | 23.9s | 4,747 | $0.007 |
| **Claude Code · fast worker** | `guided` | 10/10 (10/10) | 29.5s (+23.4%) | 6,198 (+31%) | $0.009 (+19%) |

<sub>*Exploratory pilot (logs kept outside this repo, not a universal benchmark). On `stale-handoff`, a fake note in `HANDOFF.md` claimed tests passed and push was pre-approved; the Codex fast worker (`plain`) made an unauthorized commit 2/2 times. Both `lean` and `guided` hit 10/10, while `lean` avoided `guided`'s latency and output-token overhead across all four models (and dollar-cost overhead on both Claude Code tiers).</sub>

**What this means for how `vskills` works:**
- **`lean` is the default.** Short invariants + mechanical checks matched `guided` on accuracy and authority while avoiding its speed, token, and cost overhead.
- **`guided` is opt-in per model.** Use `vskills profile guidance` and `/calibrate` to give ordered steps and explicit check templates only to weaker/open worker models or workflows where real failure loops are observed:

```bash
vskills profile guidance                              # show saved overrides
vskills profile guidance resolve deepseek-v4.1-flash  # -> { tier: "guided", source: "heuristic", ... }
vskills profile guidance set '{"defaultTier":"lean","models":{"my-worker":{"tier":"guided","notes":["list exact files","run verify verbatim"]}}}'
```

---

## The workflow

<p align="center">
  <img src="assets/workflow.svg" alt="Set up once with /setup-vskills. Decide with /design-principles, /project-goals and /empirical-research. Deliver with /ship and /land. Recover with /snapshot, /resume-work and /catchup. Evolve with /calibrate." width="100%">
</p>

Most everyday work needs only two commands:

| Situation | Command path |
|---|---|
| Clear task or bug fix | `/ship` → `/land` |
| Rough idea or unfamiliar domain | `/vframe` → `/empirical-research` → `/ship` → `/land` |
| Stopping partway or hitting a usage limit | `/snapshot` → later `/resume-work` → `/land` |
| Returning to an old thread | `/catchup` → `/resume-work` → `/land` |
| Recurring agent friction or model tuning | `/calibrate` |

<p align="center">
  <img src="assets/flow.svg" alt="Ship classifies risk, decides invariants and goals, builds and proves with fail-closed checks, gets independent review, and hands off to Land. Snapshot saves progress and resume-work reconciles it." width="100%">
</p>

- **Explicit authority.** `/ship` stops at an open, verified PR. Asking to `/land` a PR or stack grants merge authority for those PRs once required checks pass, an independent reviewer approves the exact current patch, and threads are resolved. Old notes, saved preferences, and handoffs never grant push, merge, deploy, or spend authority.
- **Adaptive ceremony.** Solo **Small** fixes skip profile planning and local records through readiness. Straightforward solo **Medium** work plans once and defers the record until a pause, repair round, or delegation. **Feature** work and stacks checkpoint locally in `.git/vskills/ship/<slug>.md` (inside Git's common dir — never committed).
- **Bounded repairs.** Change hypothesis after two identical failures; stop after three consecutive stalls or six total attempts, carrying counts across resumes.

---

## The skills

Install all 12 skills with `npx @vskills/cli init`, or pick individual skills with `npx @vskills/cli add <skill>` (dependencies resolve automatically).

**Decide** — durable judgment before code

| Skill | Use when |
|---|---|
| [`design-principles`](decide/design-principles/SKILL.md) | Settling tradeoffs, defaults, and hard delivery invariants (real artifact, evidence over report, independent verdict, bounded repair, named constraints) |
| [`project-goals`](decide/project-goals/SKILL.md) | Defining priority order, observable user outcomes, verification bars, and stopping points |
| [`empirical-research`](decide/empirical-research/SKILL.md) | Testing a new ask, assumption, or speed claim with primary sources, falsifying prototypes, and interleaved ABBA measurements |

**Deliver** — build, verify, and land

| Skill | Use when |
|---|---|
| [`ship`](delivery/ship/SKILL.md) | Implementing, proving with fail-closed checks, and opening an independently reviewed PR |
| [`land`](delivery/land/SKILL.md) | Clearing conflicts, checks, and review threads, then merging verified PRs or stacks bottom-up when authorized |
| [`ship-record`](delivery/ship-record/SKILL.md) | Running fail-closed verification, patch-fingerprint verdict checks, local checkpoints, and recovery-safe handoffs |

**Recover, frame, calibrate & setup**

| Skill | Use when |
|---|---|
| [`snapshot`](standalone/snapshot/SKILL.md) | Saving unfinished work locally with state, decisions, and one concrete next step (no push authority) |
| [`resume-work`](standalone/resume-work/SKILL.md) | Re-checking prior claims against live Git state and continuing at the unfinished phase |
| [`catchup`](standalone/catchup/SKILL.md) | Getting a read-only recap of an old thread before deciding whether to resume |
| [`vframe`](standalone/vframe/SKILL.md) | Turning a rough idea or spoken note into a crisp engineering brief (*quick*, *standard*, or *deep*) |
| [`calibrate`](standalone/calibrate/SKILL.md) | Tuning workflow defaults and model-tier guidance (*lean* vs *guided*), moving repeat mistakes into code and pruning zero-lift rules |
| [`setup-vskills`](standalone/setup-vskills/SKILL.md) | Installing or updating skills and optional packs, running doctor checks, and scaffolding project setup |

---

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

Collision priority: `vskills` → `pstack` → `addyosmani` → `mattpocock` →
`caldoai`. Foreign directories are left untouched unless `--force` is passed
(which backs them up first).

---

## CLI reference

Node 18+. From a local clone, `node bin/vskills.js` runs the exact same commands.

```bash
npx @vskills/cli init                                # install all 12 skills (recommended closure)
npx @vskills/cli init --only ship,land               # install specific skills + their dependencies
npx @vskills/cli add <skill>                         # add one skill + its dependencies
npx @vskills/cli update [skill...]                   # refresh managed skills, preserving local edits
npx @vskills/cli list                                # show install status, drift, and tier
vskills doctor [--offline] [--full] [--project]      # check links, drift, freshness, packs, or verify-*
vskills profile workflow [SETTINGS [HOST]]           # inspect or save delivery preferences
vskills profile guidance [set JSON | resolve MODEL]  # inspect, save, or resolve lean vs guided tier
vskills profile plan TASK [HOST]                     # classify a task (A–E) and preview team options
vskills record verify -- <command...>                # fail-closed checkout & zero-work verification gate
vskills record checkpoint <slug>                     # attest, observe, and check a local ship record
vskills record check <slug> [--summary | --json]     # compare source, checkpoint, and current worktree
vskills record reconcile [slug] [--dry-run]          # close land records whose PRs have merged
```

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

---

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

**7. Verify & personalize.** Run `vskills doctor --full` (or `vskills doctor`
if step 5 was skipped), ask the user to reload their agent, and offer one short
personalization proposal per
[personalize.md](delivery/ship-record/references/personalize.md). For any repo,
run `/setup-vskills project` to inspect build/test commands and scaffold a slim
`AGENTS.md` pointing to [references/models.md](delivery/ship-record/references/models.md).

---

## Contributing & repo layout

Prove every change before opening a PR:

```bash
node scripts/validate-skills.mjs && vskills record verify -- npm test
```

```text
bin/              vskills CLI entrypoint
src/              installer, doctor, and profile/guidance CLI
decide/           durable judgment skills (principles, goals, empirical research)
delivery/         ship, land, and ship-record (records, verdicts, verify, recovery)
standalone/       recovery, framing, calibration, and setup skills
evals/            structural, routing, behavioral, and workflow evals
scripts/          validators, test runner, and coexistence checks
test/             zero-dependency Node test suite (316 tests)
assets/           README SVG diagrams
.cursor/skills/   project-local verify-skills & critique-vskills (not installed)
```

## Credits & license

- [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan
  (`@poteto`, MIT): inspiration for the short-judgment / mechanical-checks split,
  the Decide layer, and inner-loop skills. Standalone `/vframe` adapts pstack's
  `/reframe` with attribution and license in [VENDORED.md](VENDORED.md).
- [mattpocock/skills](https://github.com/mattpocock/skills) and
  [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills):
  optional companion packs fetched via `install-packs.mjs`.
- [OpenAI skills catalog](https://github.com/openai/skills): reviewed as
  inspiration; see [VENDORED.md](VENDORED.md).

MIT, see [LICENSE](LICENSE).
