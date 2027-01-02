# Vendored skills and provenance

This file records external attribution and provenance for adapted skills in
this repository. Companion packs (pstack, Addy Osmani, Matt Pocock, caldoai)
are fetched directly from their upstream repositories by
`standalone/setup-vskills/scripts/install-packs.mjs` and are not vendored into
this repository.

## Vframe

`standalone/vframe` adapts the terminology and cross-field research method from
[pstack's reframe](https://github.com/cursor/plugins/tree/3f7f415a493a0d5d42c8a178469f0146e8e7f6a1/pstack/skills/reframe)
at cursor/plugins commit `3f7f415a493a0d5d42c8a178469f0146e8e7f6a1`. The local
skill adds adaptive depth, a testable rewrite and a read-only boundary.
It runs without pstack and leaves the pack's `reframe` name available.
Copyright (c) 2026 Lauren Tan. The [MIT notice](standalone/vframe/LICENSE)
ships with the skill.

## Inspiration without vendored text

The OpenAI curated skill collection at the
[skills catalog](https://github.com/openai/skills), commit
`49f948faa9258a0c61caceaf225e179651397431`, was reviewed as inspiration while
authoring local manual-only workflows. No external source text is a dependency
of any kept skill: the catalog's wording, structure, and host assumptions were
never copied in, and every kept skill stands alone without it.
