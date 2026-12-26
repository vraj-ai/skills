---
name: pr-review
version: 1.0.0
description: Install or configure the GitHub Actions review bot, confidence and risk checks, annotations and collaborator fix loop.
---

# PR Review

Run `node standalone/pr-review/scripts/copy.mjs ./target-repo` from the checkout, or `node ~/.agents/skills/pr-review/scripts/copy.mjs ./target-repo` after installing the skill. The copier preserves existing review settings.

## What it installs

- `.github/workflows/pr-review.yml` — trusted-base review, status checks, one upserted summary
- `.github/workflows/pr-fix.yml` — collaborator fix-on-comment, one commit, max 3 loops then `needs-human`
- `.vskills/review.yml` — when to review, file-change limit, strictness, status-check thresholds, auto-approve
- `.vskills/pr-review/` — prompts plus the JSON/config parsers the workflows actually run

## Triggers

- Trusted `pull_request_target: [opened, synchronize, reopened, ready_for_review]`; checks out the PR head as data and executes no PR-controlled code. Collaborators can rerun with `@vskills review`.
- `issue_comment: created` when the comment line begins with the fix command. Same-repo collaborators only. Forks cannot push.
- After a verified fix-on-comment push, the fix job dispatches this workflow because `GITHUB_TOKEN` commits do not fire `pull_request_target`.

## BYOK model

Both jobs read the trusted base configuration. The template sets `model.provider` to `none`, which disables requests even with keys present. A disabled or missing key leaves review in deterministic mode and prevents automated fixes.

For model calls, set `auth` to `apikey`, choose a model ID and store the matching repository secret. Use `openrouter` with `OPENROUTER_API_KEY`, or `openai` with `OPENAI_API_KEY`. A compatible service uses `compat`, `OPENAI_API_KEY` and an explicit HTTPS `baseUrl`. Set `secretName` to the matching name. Repository variables `REVIEW_MODEL` and `REVIEW_API_BASE` override the model and endpoint. Only use endpoints you trust to receive the configured key.

The current workflows support section visibility through `enabled`. Older presentation options (collapse, fix buttons and context budgets) had no effect and are omitted from new configs. Remove nonempty filters and custom approval instructions before upgrading. The workflows reject them because they cannot enforce them.

## Context

The workflow passes a bounded excerpt of repository context, changed symbols and the diff. It does not run PR-controlled npm scripts.

## Verification

```
node --test test/pr-review-*.test.js
```

Templates carry `<!-- vskills-pr-review -->` for idempotent upserts.
