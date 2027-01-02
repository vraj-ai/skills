# The ship record

One markdown file per recorded task at `$(git rev-parse --git-common-dir)/vskills/ship/<slug>.md`. It sits inside git's own directory, so it is never committed, never shows in a diff, and every worktree of the repo sees it. `<slug>` is the issue number or a short kebab-case name for the objective.

The delivery skills share this file. For a single PR or local work, a solo Small fix or straightforward solo Medium task can defer a new record through readiness. Medium still requires profile planning. Create and checkpoint a record before a pause, handoff to another owner, blocker report, agent dispatch, meaningful increase in complexity, PR repair, watch, stack or merge. Preserve any existing record.

An open PR with any repair rounds needs a checkpoint before delivery ends, even after a pass. Save total rounds, consecutive stalls and last evidence in Work. With no repairs the deferral can continue through readiness.

The record is the only local resume state. Tracker issues remain the durable plan that other machines and people see.

## Shape

```markdown
# <objective, one line>

- Phase: context | design | issues | build | review | land | done | blocked
- Size: small | medium | feature
- Peak: small | medium | feature   (optional; the high-water mark of Size)
- Updated: <ISO time>, <branch> at <head SHA>, <worktree path>
- Next: <one concrete action>

## Context
What exists today and how it works, with file:line anchors.
Constraints: Preserve / Change / Avoid / Risk, from `why`.
Prior attempts that failed or were reverted, and why.

## Design
Data shape. The chosen design, and where its sketch and rationale live.
Rejected alternatives, one line each with the reason.
Settled product decisions made with the user.

## Work
| Issue | Branch | PR | Head | Verification | State |

## Verdicts
| PR | By | At | Base | Patch-id |

## Open
Unresolved decisions, blockers, and assumptions a fresh agent could get wrong.
```

The tool maintains Updated, Peak and each Verdicts row. `verdict add` writes one row per PR and preserves surrounding prose. Use one value per field. Small work starts at build or later. Raise Size before context, design or issues. Preserve original stack base/head pairs and outstanding review requirements in Work, including across compaction.

## Rules

- **The bar.** A fresh agent that reads only this file and the files it anchors can continue at `Next` without re-running `recall`, `how`, `why`, or `teach`. Context and Design carry what this session learned that the code, issues, and PRs do not already say.
- **Rewrite sections, don't append.** The record is the current state, not a diary. A finished phase's section shrinks to what later phases still need.
- **Link, don't copy.** Issue URLs, PR URLs, the architect rationale, verification evidence paths.
- **Size only rises.** `Peak` records the largest size the work has needed. Lowering `Size` below `Peak` is a check failure, because the phases already spent were required.
- **Update at every phase boundary.** A usage limit can end the session without warning. The record should be at most one phase stale.
- **Checkpoint after changes.** Start with `- Updated: pending`. Run `vskills record checkpoint <slug>` from the owning checkout. It attests the header, captures live Git state and checks the record. Require exit 0. Reconcile any drift before updating an existing record. Set done only after the last open checkpoint.
- Never put a secret in it.

## Recovery

For complex work, add optional one-line `- Owner:`, `- Artifact:`, `- Attempts:`, `- Proof:` and `- Limits:` fields in Work. Identify the tested revision, failures, remaining attempts, missing receipts and stop conditions. The view treats each as historical and shows up to 180 characters.

`vskills record check <slug> --summary` shows the recorded task and Next, position differences and up to five paths per category. Use `--json` for the full comparison. Both are read-only. The version 1 JSON view separates `recorded`, `current`, `source.attested`, `source.captured` and `local.captured`. Import keeps the original claim and export observation in `<slug>.source.json`. A checkpoint only refreshes the Markdown and `<slug>.observed.json`. After a later hook observation or narrative edit, `checkpoint` retains the last explicit capture for that objective separately from `local`. Changing Next or adding a verdict cannot certify new bytes. A local observation must match the slug and record digest. A legacy transfer retains available path claims with unknown content.

Each `comparison` lists `missingDirty` (no longer dirty here), `newDirty` (inspect relevance), `indexChanged`, `worktreeChanged`, `requirementsChanged`, `verifierChanged` and `unknown`. Check missing changes against history before reconstructing anything. Preserve overlapping receiver drafts. `--require head` checks only branch and tip. Matching inputs still need fresh verification after recovery. No grants transfer.

Keep the objective heading stable. A different heading leaves the previous source unlinked. If an export disagrees with prior evidence, the forwarded capture is incomplete. Retrieve the original checkpoint to resolve the warning. Checks disable lazy Git fetches.

Capture selects dirty paths and tracked AGENTS.md, CLAUDE.md, package.json, requirement(s).* and verify files or directories including verify-* skills. It compares staged object IDs and modes separately from working file digests and executable bits. Limits are 512 inputs, 4 MiB per file and 32 MiB total. Excluded names such as .env files, unsupported links, unreadable files and partial scans leave uncertainty. Ignored files, external assets and dependencies outside this selection need independent inspection. Review paths and prose before sharing.
