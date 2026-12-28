<p align="center">
  <img src="assets/hero.svg" alt="vskills: a terminal running /ship on a feature through context, design, issues, build, prove, and review, then /land merging the verified PRs bottom-up" width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@vskills/cli"><img src="https://img.shields.io/npm/v/@vskills/cli?label=%40vskills%2Fcli&color=8957e5" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D18-3fb950" alt="node >= 18">
  <img src="https://img.shields.io/badge/runtime%20deps-0-3fb950" alt="zero runtime dependencies">
</p>

<h3 align="center">A complete workflow for coding agents, from rough idea to merged PR.</h3>

<p align="center">
  <a href="#the-workflow">Workflow</a> ·
  <a href="#set-it-up">Set it up</a> ·
  <a href="#agent-setup-runbook">Agent runbook</a> ·
  <a href="#set-up-a-project">Projects</a> ·
  <a href="#the-skills">All skills</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

Coding agents are fast. They are also confident, forgetful and happy to grade
their own homework. vskills gives them the process a senior engineer would
follow anyway: understand the problem, build the smallest change, prove it on
the real thing, get an independent review, and merge only when you say so.

A skill is a `SKILL.md` file that an agent loads on demand and that says how to
do one job properly. These work with any model, in any harness that can load
skills. `vskills` is the installer. It has no runtime dependencies.

**Setting this up with an agent?** Give it this repo and the
[prompt below](#set-it-up). It needs no other context.

## The workflow

<p align="center">
  <img src="assets/workflow.svg" alt="Set up once with /setup-vskills. For each task: /catchup if the thread is old, /vframe if the idea is rough, /ship to build and open a verified PR, then /land to merge it. /snapshot pauses the work and /resume-work continues it. /calibrate improves how you work over time." width="100%">
</p>

| Command | When to use it | What you get |
|---|---|---|
| `/setup-vskills` | Once per machine, then once per project | Skills installed, checked and fitted to how you work |
| `/catchup` | You're back in an old thread | A short recap of the goal, decisions and next step. Read-only |
| `/vframe` | The idea is still rough | A brief you can paste, with as much terminology and research as you need |
| `/ship` | You want something built or fixed | A verified, ready-to-review PR |
| `/snapshot` | You're stopping before it's done | The task's state saved locally, with one next action |
| `/resume-work` | You're continuing saved or interrupted work | Old claims checked against the repo, then work continues |
| `/land` | A PR or stack is ready to go in | Conflicts, checks and review threads cleared, then merged |
| `/calibrate` | The same friction keeps coming back | Up to three evidence-based changes for you to approve |

Most tasks need two of these. Pick the path that fits:

| Situation | Path |
|---|---|
| Clear task | `/ship` → `/land` |
| Rough idea | `/vframe` → `/ship` → `/land` |
| Stopping partway, or near a usage limit | `/snapshot` → later `/resume-work` → `/land` |
| Old thread you've forgotten | `/catchup` → `/resume-work` → `/land` |

Three of them sound alike. `/catchup` restores *your* memory, `/snapshot` saves
the *agent's*, and `/resume-work` restarts the *work*.

Examples:

```
/vframe I want the app to stop hammering the server when it goes offline
/ship add per-key rate limits to the public API
/ship #123
/snapshot rate-limits
/resume-work rate-limits
/land 42
```

**What needs your say-so.** `/ship` stops at an open PR. Asking to land a
specific PR or stack is your approval to merge it once its checks pass and an
independent reviewer has approved the current patch. A saved preference, an old
session or a handoff never grants permission to merge, deploy or spend.

**How much detail?** `/vframe` chooses a depth automatically. Use
`/vframe quick` for the term and a rewrite, `/vframe standard` to explore
causes, tradeoffs and blind spots, or `/vframe deep` for verified sources
and lessons from other fields. A rewrite ends with the brief. The original
`/reframe` stays available through [pstack](#skills-from-elsewhere).

## Set it up

**With an agent (recommended).** Paste this into any coding agent that can run
shell commands:

```text
Set up vskills on this machine from https://github.com/vraj-ai/skills
Read the "Agent setup runbook" section of its README.md and follow it exactly.
Keep my existing skills and settings. Ask before replacing anything.
Finish with the runbook's report.
```

**By hand.** You need Node 18 or newer and Git.

```bash
git clone https://github.com/vraj-ai/skills.git ~/.agents/vskills
cd ~/.agents/vskills
node bin/vskills.js init
node ~/.agents/skills/setup-vskills/scripts/install-packs.mjs
npm install -g .
vskills doctor --full
```

Then reload your agent and run `/setup-vskills` to choose how it should work
with you. Keep the clone, because the global `vskills` command links to it.

**From npm.** `npx @vskills/cli init` installs the core skills without a clone.
The npm release can trail this repo: `/catchup` and `/calibrate` need 0.6.0 or
newer, which you can check with `npm view @vskills/cli version`. Use the clone
if your installed catalogue does not yet include `/vframe`.

## Agent setup runbook

This section is written for the agent doing the setup. It assumes no earlier
context. Work through the steps in order and check each result before moving on.

**Rules**

- Writing to `~/.agents` and the skill folders named below is in scope. Hooks,
  global instruction files, model routing and project files need the user's
  approval first.
- Never use `--force`, `sudo` or delete a skill to get past a conflict. Report it.
- If a command fails, show its output. Don't report a step as done without
  having seen its check pass.

**1. Check the machine.** Run `node --version` (18 or newer) and `git --version`.
Then list `~/.agents/skills`. On Windows that is `%USERPROFILE%\.agents\skills`.

| What you find | What to do |
|---|---|
| Missing or empty | Fresh install. Continue. |
| Contains `.vskills-manifest.json` | Already managed. In step 4 run `update` in place of `init`. |
| Skills but no manifest | Compare the folder names with [the skills](#the-skills). If any match, ask the user before step 4. Non-interactive `init` replaces same-named skills after backing them up, and `list` does not warn about them. |

**2. Get the source.** Clone to a permanent location, or fast-forward an
existing clone. If you already have this repo checked out, use that checkout.

```bash
git clone https://github.com/vraj-ai/skills.git ~/.agents/vskills
cd ~/.agents/vskills
```

**3. Choose where skills are linked.** Skills are copied to `~/.agents/skills`
and linked into each folder in `targets`. The default is Claude Code only.

| Harness | What it needs |
|---|---|
| Claude Code | Nothing. `~/.claude/skills` is the default target. |
| Codex, OpenCode | Nothing. Both [read](https://developers.openai.com/codex/skills) `~/.agents/skills` [directly](https://opencode.ai/docs/skills). |
| Cursor | Nothing if `~/.claude/skills` is a target, because Cursor [loads it too](https://cursor.com/docs/skills). |
| Anything else | Find its user-level skills folder in its own docs and add it as a target. Don't guess the path. |

To add a target, merge a `targets` list into
`~/.agents/skills/.vskills-config.json`. Keep every key already there. Use
absolute paths, and keep `~/.claude/skills` in the list if you still want it.

```json
{ "targets": ["/home/you/.claude/skills", "/home/you/.other-agent/skills"] }
```

**4. Install the catalogue.** From the clone:

```bash
node bin/vskills.js init --yes        # or: node bin/vskills.js update
node bin/vskills.js doctor --offline
```

`--yes` skips the menu, installs the recommended set and replaces same-named
skills after a backup. If step 1 found a conflict the user wants to keep, stop
and report it before running this.

Pass: doctor exits 0 and its summary says `0 issues`.

**5. Install the companion packs.** Several steps inside `/ship` use these
packs. `/vframe` works without them. This clones four public repos into `~/.agents/packs`. Tell the
user first, and skip it if they only want the core.

```bash
node ~/.agents/skills/setup-vskills/scripts/install-packs.mjs
node ~/.agents/skills/setup-vskills/scripts/install-packs.mjs --check
```

Pass: `--check` ends with `0 issues`. A line such as `skipped, pstack owns /tdd`
is normal. If Claude Code already has the pstack plugin, ask which copy to keep.

**6. Put `vskills` on the PATH.** `/ship`, `/snapshot`, `/resume-work` and
`/land` call it to save and check their records.

```bash
npm install -g .
vskills --version
```

This links to the clone, so leave the clone in place. If the global folder isn't
writable, report that rather than using `sudo`. `node <clone>/bin/vskills.js`
accepts the same arguments.

**7. Verify.** Run `vskills doctor --full`. If step 5 was skipped, run
`vskills doctor` instead. Then have the user reload the agent
and confirm these appear: `setup-vskills`, `catchup`, `vframe`, `ship`,
`snapshot`, `resume-work`, `land`, `calibrate`. Doctor checks files and links.
Only the reloaded agent can show that the skills were discovered. If the harness
has no skill loader, tell it to read `~/.agents/skills/<name>/SKILL.md` and
follow it.

**8. Agree on defaults.** Follow
[personalize.md](delivery/ship-record/references/personalize.md): offer one short
proposal covering planning, updates, delivery and other agents. Save it only if
the user accepts. Skipping is fine.

**9. Report.** Keep it short:

- Source commit, `vskills --version`, and the doctor summary line
- Folders linked, and any conflicts left alone
- Anything skipped or unverified, including discovery after the reload
- The four paths from [the workflow](#the-workflow), so the user knows what to type

## Set up a project

Skills are installed once per machine. Each project then needs its own facts:
how to build it, test it and prove that it works. This applies to a new or an
existing repo in any language. Open the project and run:

```
/setup-vskills project
```

The agent finds your build, test and lint commands and your tracker. It then
proposes the following and waits for approval before writing:

| Piece | Purpose |
|---|---|
| `AGENTS.md` | Commands and rules that every agent reads first |
| `CONTEXT/architecture.md` | Purpose, decisions, invariants and non-goals. You own this file |
| A `verify-<app>` skill | How to run the app and check it as a user would, made with pstack's `/create-verification-skill` |

Existing files are preserved. An agent without the skill loaded can follow
[project.md](standalone/setup-vskills/references/project.md) directly. Check the
result with `vskills doctor --project`, which reports whether the repo has a
`verify-*` skill.

## How `/ship` works

<p align="center">
  <img src="assets/flow.svg" alt="Ship uses context, design and issues where needed, then builds, verifies and reviews the change. Land checks PRs in order. Snapshot saves progress and resume-work continues from it." width="100%">
</p>

`/ship <idea or #issue>` reuses existing work. A **small** fix goes straight to
build. A **medium** change has a clear design and one verifiable unit. A
**feature** involves design decisions, multiple units or material risk to
contracts, permissions, data, concurrency or integrations. Risk determines
which behavior needs proof. An internal import alone adds no extra steps.

| When | What happens |
|---|---|
| Context is missing | Trace affected code with `/how`, investigate history with `/recall` or `/why`, and use `/teach` for a walkthrough when useful. |
| A decision remains | Prototype testable alternatives. Use `/architect` for shared contracts or design alternatives and `/grill` for product choices. |
| Work splits into separate deliveries | `/issues` records each unit with its Verification-command and `verify-<app>` feature. |
| Building | Use `/poteto-mode` guidance for complex work. Keep coupled changes together. Leave unrelated cleanup alone. |
| Proving and reviewing | Run the repo checks and verify the real behavior after the final edit. An independent reviewer must cover the patch before landing. |
| An open PR needs readiness checks | `/land` checks the stack from the bottom up. Each layer needs current evidence. Asking to land it is the approval to merge. |

### The ship record

For one PR or local work, a solo **small** fix can skip profile planning and
a new record. A straightforward solo **medium** change still gets a plan and
can defer the record through readiness. Both keep verification and review.

Create and checkpoint the record before pausing, handing off, reporting a
blocker, involving another agent or taking on more complexity. Features,
stacks, PR repairs, monitoring and merges always need one. If you leave a PR
open after any repair attempts, save the counts and evidence even when local
checks passed. Before the first checkpoint, an interruption may leave only
Git and the tracker for recovery.
The record lives at

```
$(git rev-parse --git-common-dir)/vskills/ship/<slug>.md
```

It lives inside `.git`, so it is never committed, never shows up in a diff,
and is shared by every worktree of the repo. It holds the phase, the next
action, the context and design the session learned (with `file:line` anchors,
rejected alternatives, and your grill answers), and a Work table with each
issue's branch, PR, head SHA, and verification state. Run
`vskills record checkpoint <slug>` on creation and when the phase or next
action changes. This records the live branch and head, captures dirty paths
and checks the result. On resume, compare the prior claim with the current
checkout before attesting again.

### Personal defaults

The first full setup and the first new `/ship` share
[one short proposal](delivery/ship-record/references/personalize.md): when to
plan, how much to report, whether to stop locally or at a PR, and whether to use
other agents. Accept, adjust or skip it. Choices stay in the install config on
your machine, outside project files, and your current instructions always win.
See them with `vskills profile workflow` and change them with
`/setup-vskills profiles`.

### Stopping and picking up

| You want to | Run | What it does |
|---|---|---|
| Stop before done | `/snapshot` | Completes the record from live Git and tracker state, then hands back `/resume-work <slug>`. It never commits or pushes |
| Continue | `/resume-work` | Reads the record, checks it against live edits, and verifies again before calling anything ready |
| Remember an old thread | `/catchup` | Summarizes the whole conversation, then stops |
| See what changed since your last message | `/ketchup` | pstack's in-chat update. It writes no record |
| Use spare quota before a reset | `/burn-limits` | Asks which provider to use, then plans bounded extra work with room left for review |

Where the record and the repo disagree, the repo wins. Permission the old
session held to push, merge or comment expired with it.

### Choosing how much help to use

Run `/setup-vskills profiles` to change the choice later. **Ask each time**
is the default if you skip setup. The agent explains its classification and
offers options once per new task. **Solo** keeps work with one agent.
**Automatic** selects within the models, roles, high-effort settings and
child limit you approve. Existing independent review requirements still apply.

| Profile | Example | Approach |
|---|---|---|
| A | Explain a snippet | Answer directly |
| B | Fix and verify a bug | One implementer, with a record when needed |
| C | Change access rules or settle a disputed design | Independent patch review, one specialist advisor, or a council of two advisors |
| D | Implement separate, independently testable changes | Up to five workers and a lead who verifies the result |
| E | Migrate many independent components | Up to fifteen workers and a separate reviewer of the combined patch |

The [matched pilot](evals/workflow/README.md) found the same shared outcomes
for solo and two-worker runs on two small edits. Larger teams, councils and
model choices are heuristics, and the current
[frontier models](delivery/ship-record/references/models.md) are listed in one place. Even a large change can need just one owner
when the edits depend on each other. Profiles D and E are authorized swarms:
the user grants them, each worker gets a bounded assignment, and the lead
verifies the combined result.

Setup can add a rule to your always-loaded instructions with approval so
ordinary requests get classified too. Without that rule, use the commands
above. `vskills profile` shows machine preferences. `vskills profile plan`
checks the task against the host capabilities supplied by the agent. The
agent handles questions and dispatch through the host. The CLI never calls
a model or grants permission to spend.

### Just one part

You can also run one piece of the process by itself:

| Skill | Use it for |
|---|---|
| `/grill` | Product questions only. Settle intent without building anything |
| `/issues` | Queue agreed work without building it |
| `/land` | Drive existing PRs to merged: checks, threads, stacks, overnight runs |
| `/ship-record` | Read or check the shared ship record, and say whether it still matches the branch |
| `/investigate` | A read-only answer about the codebase, with file pointers |
| `/debug` | A bug whose cause is unknown. Reproduce first, fix at the cause |
| `/route` | Not sure which one fits? It maps your intent to an invocation |

## Why these exist

Each rule below fixes a failure you hit the moment an agent runs unsupervised.
Most are small principle skills that `/ship` and `/land` invoke, so you can
pull any of them into your own workflow.

### "Done." It isn't.

**Check the real artifact.** Run the feature, read the actual value, and
inspect the diff. A build pass, an HTTP 200, or a summary that says "all tests
pass" is only a proxy. Every issue carries a Verification-command, and the
project's `verify-<app>` skill drives the change the way a user would.
*(`principle-real-artifact`)*

### The agent reviewed its own code and loved it.

**Only an independent verdict counts.** The author checks what it meant to
build, not what it actually built. A verdict covers one patch, so after a push
`/land` compares the full patch against the live PR base and head.
`vskills record verdict check <slug> --pr <number> --base <live-base> --head <live-head>`
requires both revisions. Update ship-record and land together. The v3 fingerprint covers paths, modes and
full before/after object IDs. Older verdicts need fresh review. *(`principle-independent-verdict`)*

### The tracker says done. Nothing landed.

**The repo beats the report.** When a worker claims success with no commit, or
a ticket says done while the gate is red, the repo is right and the report is
just a story. `/resume-work` re-proves every claim a prior session left before
it builds on it. *(`principle-evidence-over-report`)*

### It retried the same fix eleven times.

**Bound every repair loop.** Change approach after two identical failures.
Stop after three consecutive attempts without new evidence or six attempts
total per issue, whichever comes first. Reducing ten failures to two on the
same checks resets the stall count. The total carries across handoffs.
*(`principle-bounded-repair`)*

### It pushed to a branch it wasn't allowed to touch.

**Name every constraint up front.** That means budget, spend authority, git
authority, tracker access, time, and how far the current state can be trusted.
An unnamed constraint gets violated; a named one picks the path.
*(`principle-named-constraints`)*

### An 800-line diff for a 20-line problem.

**The ladder.** Stop at the first rung that solves it: does it need to exist,
is it already in the codebase, the standard library, the native platform, an
existing dependency, one line, and only then the minimal implementation. Input
validation, error handling, security, and accessibility are never on the
chopping block. *(`ponytail`)*

### "I pushed it." Did you?

**Handoff is not delivery.** `push-handoff` is the explicit delivery step: it
verifies, commits, pushes, and reads the fetched remote SHA back as proof, and
only when delivery is authorized. `/snapshot` checkpoints but grants no push
authority. `/ship` opens the PR and hands it to `/land`, and nothing merges
without your say-so.

## The skills

Install any one with its dependencies: `npx @vskills/cli add <skill>`.

**Delivery**

| Skill | Use when |
|---|---|
| [`ship`](delivery/ship/SKILL.md) | You want a change implemented, verified and reviewed, with a checkpoint when needed. |
| [`land`](delivery/land/SKILL.md) | PRs need driving to merged. Merges only the contiguous verified run, bottom-up, once you ask to land them |
| [`ship-record`](delivery/ship-record/SKILL.md) | You need the shared ship record read or checked: format, fields, and whether it still matches the branch |

**Standalone**

| Skill | Use when |
|---|---|
| [`catchup`](standalone/catchup/SKILL.md) | You want a read-only summary of a conversation before deciding whether to continue |
| [`burn-limits`](standalone/burn-limits/SKILL.md) | Use spare capacity on a current task before a verified reset. Bound parallel work, critique and independent review by time, quota and approved slots |
| [`vframe`](standalone/vframe/SKILL.md) | Turn a rough idea into a testable request with the right terms, tradeoffs or a researched explanation |
| [`calibrate`](standalone/calibrate/SKILL.md) | Review how you work and propose changes grounded in recurring corrections and results |
| [`snapshot`](standalone/snapshot/SKILL.md) | You're stopping before done. Completes the ship record so a later session needs no fresh recall |
| [`resume-work`](standalone/resume-work/SKILL.md) | A usage limit reset, a paused task, or work another agent claims it finished. Re-proves the record, then continues at its phase |
| [`grill`](standalone/grill/SKILL.md) | You want product questions answered without building yet |
| [`issues`](standalone/issues/SKILL.md) | You want agreed work queued as issues with verification, without building yet |
| [`route`](standalone/route/SKILL.md) | You want a skill recommendation or confirmation that a direct answer in ordinary chat is enough |
| [`investigate`](standalone/investigate/SKILL.md) | You want a read-only answer about the codebase, with file pointers and confidence |
| [`debug`](standalone/debug/SKILL.md) | A bug or regression has an unknown cause. Reproduce, isolate, fix at the cause |
| [`push-handoff`](standalone/push-handoff/SKILL.md) | You need a commit and push under explicit authority, proven by the remote SHA |
| [`ponytail`](standalone/ponytail/SKILL.md) | You want the laziest solution that actually works |
| [`setup-vskills`](standalone/setup-vskills/SKILL.md) | You're installing or updating vskills and the skill packs, routing models, or setting up a project. Re-running it is the update |
| [`setup-obsidian`](standalone/setup-obsidian/SKILL.md) | A docs folder should become a retrieval graph and Obsidian vault |
| [`pr-review`](standalone/pr-review/SKILL.md) | You want a GitHub Actions PR review bot: summary, confidence, checks, fix-on-comment |
| [`test-tps`](standalone/test-tps/SKILL.md) | You're benchmarking a Pi model: TTFT, decode and average TPS, usage, cost, percentiles |
| [`game-dev-workflow`](standalone/game-dev-workflow/SKILL.md) | A game idea should become a playable Three.js game. Needs fal, Blender with an MCP server, and GPT Image access. Generation costs money |

**Pipeline**: disciplines you can pull in on their own.

| Skill | Use when |
|---|---|
| [`audit`](pipeline/audit/SKILL.md) | A whole codebase, not a diff, needs a ranked backlog of tickets |
| [`implementation-tdd`](pipeline/implementation-tdd/SKILL.md) | One ticket, test-first, at the seam production actually uses |
| [`subagent-delegation`](pipeline/subagent-delegation/SKILL.md) | You're fanning work out with disjoint lanes and the parent as sole gatekeeper |
| [`delivery-constraints`](pipeline/delivery-constraints/SKILL.md) | Budget, live data, git authority, or a lying tracker decides how work ships |
| [`ai-subscription-unit-economics`](pipeline/ai-subscription-unit-economics/SKILL.md) | You're setting prices and usage caps for a product whose cost of goods is inference |

**Principles**: invoked by the delivery skills, not entry points.

| Skill | The rule |
|---|---|
| [`principle-real-artifact`](principles/principle-real-artifact/SKILL.md) | Verify against the real thing, never a proxy |
| [`principle-independent-verdict`](principles/principle-independent-verdict/SKILL.md) | Only a context that didn't write the code can pass it |
| [`principle-evidence-over-report`](principles/principle-evidence-over-report/SKILL.md) | When the repo and the report disagree, the repo wins |
| [`principle-bounded-repair`](principles/principle-bounded-repair/SKILL.md) | Budget the fix loop; escalate instead of retrying blind |
| [`principle-named-constraints`](principles/principle-named-constraints/SKILL.md) | Name every constraint before starting |

`ponytail` is vendored from DietrichGebert/ponytail (MIT, pinned to v4.9.0).
See [VENDORED.md](VENDORED.md) for provenance.

### Evals

`npm test` runs structural validation and prompt-to-skill routing checks.
The [comparison protocol](evals/workflow/README.md#compare-the-four-workflows) holds the model and task fixed while changing the workflow. CI also checks [companion routing](evals/README.md#companion-routing).
The [behavioral evals](evals/README.md) run on demand to check whether
an agent following the skill does what it promises.

```bash
node scripts/validate-skills.mjs   # tier 1: frontmatter and cross-references
node scripts/run-evals.mjs         # tier 2: does the right skill trigger?
```

## Skills from elsewhere

`/setup-vskills` installs four packs from their upstream repos with
[install-packs.mjs](standalone/setup-vskills/scripts/install-packs.mjs). It clones each one into `~/.agents/packs/<pack>`
and pulls them on later runs, recording every pack's resolved HEAD in
`~/.agents/skills/.vskills-packs.lock.json` — `--status` compares that record
against upstream:

| Pack | What `/ship` uses it for | Source |
|---|---|---|
| pstack | `/recall`, `/how`, `/why`, `/teach`, `/architect`, `/interrogate`, `/poteto-mode`, verification skills, `/setup-pstack`. Also provides `/reframe` and `/ketchup` | [cursor/plugins](https://github.com/cursor/plugins/tree/main/pstack) |
| Addy Osmani | Lifecycle skills: spec, TDD, security, performance, and more | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) |
| Matt Pocock | Engineering and productivity skills | [mattpocock/skills](https://github.com/mattpocock/skills) |
| caldoai | `/untangle-codebase` only, for scoped cleanup when needed | [caldoai/skills](https://github.com/caldoai/skills) |

In setup-vskills 3.0+, `install-packs.mjs --check` verifies local pack links
offline. `--repair-links` restores missing harness links from already linked
pack skills without fetching, changing the lockfile or replacing conflicts.
Older scripts can treat unknown flags as an installation.

When two skills share a name, the vskills catalogue wins, then pstack, then
Addy Osmani, then Matt Pocock, then caldoai. The losing skill is skipped and
reported, so pstack's `/teach` and `/tdd` stay pstack's. Anything already at a pack skill's
path is left alone and reported; `--force` replaces it, backing up a real
directory first. In Claude Code you can use the pstack plugin instead
(`/plugin install pstack@cursor-plugins`), but not both.

Separately, pinned reference copies of Matt Pocock, Addy Osmani, and Anthropic's
`frontend-design` live under [`third-party/`](third-party/). `vskills init` and
`vskills add` do not install those. Provenance is in [VENDORED.md](VENDORED.md).

## CLI reference

Node 18 or newer. From a clone, `node bin/vskills.js` replaces `npx @vskills/cli`
and installs exactly what is checked out.

```bash
npx @vskills/cli init                    # install the recommended set (default)
npx @vskills/cli init --recommended      # exactly the recommended set, dropping anything else
npx @vskills/cli init --all              # install every skill
npx @vskills/cli init --only ship,land   # install exactly these skills
npx @vskills/cli list                    # what is installed, what has drifted
vskills doctor                           # check skills and links, and compare this CLI with main
vskills doctor --project                 # find this repo's verify-* skill, even if unmerged
vskills record reconcile                 # close records whose PRs have merged
npx @vskills/cli add <skill>             # one skill plus its dependencies
npx @vskills/cli update [skill...]       # refresh, skipping your local edits
```

`vskills doctor` checks selected skills and their dependencies against the
manifest and the running CLI's files. It resolves every configured target
link and exits nonzero for issues. It never installs or repairs. An installed
CLI also compares its files with `main` on GitHub and ends its summary with
`source: matches main` or the names that differ. That result does not change
the exit code. Use `--offline` to skip it.
Use `node bin/vskills.js doctor` from this checkout to check against local
source. A clean result covers the configured catalogue paths.

For a full setup use `vskills doctor --full` to include companion links, collisions and upstream revisions. Add `--offline` for local inspection. Full mode also fails on pack issues, local pack edits, known source drift or failed online comparisons. For active plugin copies and visible models pass `--inventory FILE` using the [provider snapshot format](standalone/setup-vskills/references/packs.md). Unreported providers remain unverified.

The recommended set is `ship`, `grill`, `issues`, `snapshot`, `resume-work`,
`setup-vskills`, `catchup`, `calibrate`, `vframe` and `ponytail`. Their dependencies bring in `land`,
`ship-record`, `push-handoff` and four principles. On a TTY, `init` shows that set and
offers to accept it (plain Enter), install everything, or pick names. `--yes`
and non-TTY runs take the recommended set without asking.

**Use `update` to preserve local edits.** It skips drifted skills unless
you pass `--force`. Noninteractive `init` can replace conflicting copies.
Replaced local edits are backed up under `~/.agents/skills/.vskills-backup/`. Copies
stage in a temp dir and swap in with `rename`, so an interrupted install can't
leave half a skill behind. Every guarantee here is pinned by a test in
[`test/`](test/), which ships in the package.

Content is copied to an install root and linked into each agent's skills
directory:

| | install root | Claude Code target |
|---|---|---|
| macOS / Linux | `~/.agents/skills/<name>` | `~/.claude/skills/<name>` |
| Windows | `%USERPROFILE%\.agents\skills\<name>` | `%USERPROFILE%\.claude\skills\<name>` |

Editing either path edits the same file, and `list` reports it as drifted from
then on. That's the intended way to customise a skill: your version wins until
you ask for it to be overwritten.

<details>
<summary><b>How your selection persists</b></summary>

The choice persists in `.vskills-config.json` under a `selection` key and is
honoured by later `init` and `update` runs without re-prompting. A plain
`update` refreshes only the selection (through its dependency closure) and
retires what dropped out, while `update <name>` stays an explicit, unfiltered
refresh of that name. An explicit flag overrides and rewrites the selection,
and explicit `--recommended` opts back into exactly the tier, dropping anything
else. An install made before selection existed keeps everything already on
disk plus the recommended tier.

The stored value is the `recommended` sentinel, not a frozen list: if the tier
changes, a skill that drops out retires into `.vskills-backup/` on the next run
instead of lingering. `list` marks each row's tier, and `add <skill>` installs
any skill regardless of tier. Discovery only looks at skill directories in the
repo itself and skips `CONTEXT/`, so worktree copies never collide with the
real skills.

</details>

<details>
<summary><b>Windows notes</b></summary>

The commands are the same in PowerShell, but `<` and `>` are reserved, so
replace `<skill>` with a real name.

On Windows, vskills asks for a directory junction, which needs
neither Developer Mode nor an elevated shell, so a stock corporate laptop can
install without a privilege request.

Junctions do have one limit. They are NTFS reparse points and cannot point at a
network location, so a `%USERPROFILE%` redirected to a UNC path or living on a
non-NTFS volume will fail. vskills then retries as a real directory symlink,
which supports remote targets but needs Developer Mode or an elevated shell. If
both fail, the skill still installs into the install root and the run reports
which targets were left unlinked. Re-run `init` once the condition is fixed.

</details>

<details>
<summary><b>npm blocks the install</b></summary>

If npm 12 blocks a GitHub spec with `EALLOWGIT` or `EALLOWREMOTE`, use
`npx --allow-git=all github:vraj-ai/skills init`, or clone the repo and run
`node bin/vskills.js init` with no npm involved.

</details>

### Keeping it current

`/setup-vskills update` refreshes the catalogue and the packs. By hand:

```bash
cd ~/.agents/vskills && git pull --ff-only
node bin/vskills.js update
node ~/.agents/skills/setup-vskills/scripts/install-packs.mjs
vskills doctor --full
```

`update` skips any skill you edited and tells you. To take the new version of
one, run `node bin/vskills.js update --force <skill>`. Your copy is backed up first.

## Troubleshooting

| Symptom | Fix |
|---|---|
| A command doesn't appear in the agent | Reload the session, then run `vskills doctor`. If links are healthy, check that the harness reads one of your `targets`. |
| `/reframe` is missing | The packs aren't installed. Run [step 5](#agent-setup-runbook). |
| `/vframe`, `/catchup` or `/calibrate` is missing | An older npm release was installed. Install from a clone. |
| `vskills: command not found` | Run `npm install -g .` in the clone, or use `node bin/vskills.js`. |
| Doctor says `source: differs from main` | Your copy and `main` differ. Update if you didn't intend that. |
| A skill is reported as drifted | You edited it. Nothing is wrong, and `update` will leave it alone. |
| Pack links are missing | `node ~/.agents/skills/setup-vskills/scripts/install-packs.mjs --repair-links` |

Inside T3 Code, `/ship` uses native child tasks, PR links and watches, and
browser evidence. Other hosts use their own native capabilities and say so
when one is missing.

## Contributing

Prove a change before calling it done. This is what the project-local
`.cursor/skills/verify-skills` skill runs, and a model's verdict is not a pass.
Open a ready-to-review PR. Merging waits until the owner asks to land it.

```bash
node scripts/validate-skills.mjs && npm test
```

```
bin/              the vskills CLI entrypoint
src/              vskills implementation
test/             vskills test suite (node --test)
evals/            structural, routing, and behavioral skill evals
assets/           README images

delivery/         implementation, PR readiness, and durable work records
standalone/       independently invoked skills and setup tools
pipeline/         constraints, testing, delegation, and audits
principles/       reusable rules shared across skills
third-party/      pinned Matt Pocock, Addy Osmani, frontend-design packs
.cursor/skills/   project-local verify-skills (not installed by vskills)
```

## Credits

- [pstack](https://github.com/cursor/plugins/tree/main/pstack) by poteto (MIT):
  the inner loop `/ship` runs on. It contributes recall, how, why, teach,
  architect, interrogate, poteto-mode, and the verification skills. It is
  installed separately. Our standalone `/vframe` adapts its `/reframe` method
  with [attribution and license](VENDORED.md#vframe).
- [mattpocock/skills](https://github.com/mattpocock/skills) by Matt Pocock:
  `/grill-with-docs`, `/to-spec`, `/handoff`, `/to-tickets`, and the shape of
  the workflow. `/grill`, `/issues`, and `/snapshot` are this repo's versions.
- [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) by Addy
  Osmani: installed as a pack, with a pinned copy under `third-party/`.
- [ponytail](https://github.com/DietrichGebert/ponytail) by DietrichGebert (MIT,
  v4.9.0, commit `0a4dd63ad4541f4f655c4108a295916f3c1d8fda`): the vendored
  decision ladder and the `delete / stdlib / native / yagni / shrink` rubric.
- [OpenAI skills catalog](https://github.com/openai/skills) (reference commit
  `49f948faa9258a0c61caceaf225e179651397431`): reviewed as inspiration for the
  manual-only workflows. No external source text is a dependency of any kept
  skill; see [VENDORED.md](VENDORED.md).

<details>
<summary>The review rubric's lenses came from reading these anti-slop skills</summary>

- [stop-slop](https://skills.sh/hardikpandya/stop-slop) by @hvpandya
- [no-ai-slop](https://skills.sh/petergyang/no-ai-slop/no-ai-slop) by @petergyang
- [humanizer](https://skills.sh/blader/humanizer) by @blader
- [unslop](https://skills.sh/cursor/plugins/unslop) by @poteto, plus Cursor's `deslop` and `thermo-nuclear-code-quality-review`
- [slopbeth](https://skills.sh/ehmo/slopkit/slopbeth) by @synopsi
- [humanizer](https://skills.sh/Aboudjem/humanizer-skill/humanizer) by @AdamBoudj
- [deslop](https://skills.sh/stephenturner/skills/deslop) by @strnr
- [anti-slop](https://skills.sh/elithrar/dotfiles/anti-slop) by @elithrar, plus their `simplify`
- [humanize](https://skills.sh/aashaexo/soundshuman/humanize) by @aashatwt
- [anti-ai-slop-writing](https://skills.sh/jalaalrd/anti-ai-slop-writing/anti-ai-slop-writing) by @jalaal_tweets

</details>

## License

MIT, see [LICENSE](LICENSE).
