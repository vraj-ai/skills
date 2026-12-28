# Vendored skills and provenance

This file records why a standalone skill exists here and the exact external
source snapshot or local baseline used to maintain it. A source commit is a
pin, not a claim that the upstream branch is immutable. Re-vendor only after
reviewing the upstream diff, its license, and the focused tests in test/.

## Ponytail

`standalone/ponytail/SKILL.md` is a complete copy of DietrichGebert/ponytail
v4.9.0, released from commit
0a4dd63ad4541f4f655c4108a295916f3c1d8fda, under the MIT license. The local
copy adds only vskills frontmatter metadata (source and source-commit) so
discovery and provenance remain explicit; no synthetic version is injected.
The five ponytail-* satellite skills (ponytail-review, ponytail-audit,
ponytail-debt, ponytail-gain, ponytail-help) were also vendored from the same
upstream release but have been removed from this repository; only the main
skill remains.

Attribution: Copyright DietrichGebert and contributors; MIT license text is
provided by the upstream project at
https://github.com/DietrichGebert/ponytail/blob/main/LICENSE.

## Vframe

`standalone/vframe` adapts the terminology and cross-field research method from
[pstack's reframe](https://github.com/cursor/plugins/tree/3f7f415a493a0d5d42c8a178469f0146e8e7f6a1/pstack/skills/reframe)
at cursor/plugins commit 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1. The local
skill adds adaptive depth, a testable rewrite and a read-only boundary.
It runs without pstack and leaves the pack's `reframe` name available.
Copyright (c) 2026 Lauren Tan. The [MIT notice](standalone/vframe/LICENSE)
ships with the skill.

## Inspiration without vendored text

The OpenAI curated skill collection at the
[skills catalog](https://github.com/openai/skills), commit
49f948faa9258a0c61caceaf225e179651397431, was reviewed as inspiration while
authoring local manual-only workflows. No external source text is a dependency
of any kept skill: the catalog's wording, structure, and host assumptions were
never copied in, and every kept skill stands alone without it.

## Third-party packs

These trees retain the full file inventory of the pinned snapshots with the
local corrections listed below. Discovery skips `third-party/`, so these
edits affect the bundled references only. The pack installer fetches its own
upstream checkouts. On refresh, compare each correction with the new source
and keep only those still needed. Review the license and run
`node --test test/third-party-packs.test.js`.

### Matt Pocock

third-party/mattpocock/skills is mattpocock/skills at commit
49dd158d1076134a641b33efb035946536778336, MIT. The license file is
third-party/mattpocock/LICENSE. Copyright Matt Pocock.

The following corrections are local to `skills/`.

- `engineering/wizard/template.sh` stops before overwriting the environment
  file if filtering fails.
- `in-progress/setup-ts-deep-modules/SKILL.md` distinguishes four principles
  from the five active dependency-cruiser checks.

### Addy Osmani

third-party/addyosmani/skills and third-party/addyosmani/references are
addyosmani/agent-skills at commit
aeac41d4d005999432bb7312f7ff06383a91d59d, MIT. The license file is
third-party/addyosmani/LICENSE. Copyright Addy Osmani. Skill files refer to
the references directory one level above skills, so that directory is part of
the copy.

The following examples have local corrections.

- `skills/constraint-driven-development/references/floor-guard.md` reports
  rule and path only, normalizes Git diff paths and exempts the guard's own
  pattern declarations.
- `references/performance-checklist.md` registers INP once.
- Under `skills/`, the `SKILL.md` examples in `frontend-ui-engineering`
  pass task handlers, `code-simplification` preserves the result shape,
  `observability-and-instrumentation` names the escalation destination,
  `shipping-and-launch` covers threshold equality and `documentation-and-adrs`
  describes the fixed window correctly.

### Frontend design

third-party/frontend-design is the frontend-design skill from
anthropics/skills at commit
dbd4588f9e1033efb41dad4bef2f7947c8993d44, Apache-2.0. The license file is
third-party/frontend-design/LICENSE.txt. This is the design skill the fleet
roster audit measured and did not prune. design-an-interface is not in
this tree.

Local correction in `SKILL.md` identifies the two example class selectors
as having equal specificity.
