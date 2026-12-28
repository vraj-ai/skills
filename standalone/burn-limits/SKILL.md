---
name: burn-limits
version: 1.1.1
description: Use spare quota on the current task when a session or weekly allowance will reset soon or the user asks to burn limits. Plan bounded waves of parallel implementation, adversarial critique, independent review and verification.
dependencies: [ship-record]
recommended: false
argument-hint: "[provider, current task, deadline and reserve]"
---

# Use spare capacity before a reset

Apply this during an active task when a verified reset is near, or on explicit request. Keep the original outcome and stopping point. A question or plan-only request ends with the answer or plan. Skip filler, duplicate runs and unrelated backlog work even if most of the allowance will expire.

## Choose a provider for this run

For any run without a clear provider, including a bare `$burn-limits` or `/burn-limits`, ask **“Which provider should I use?”** and wait. Use the host's choice picker when available. Show known options by familiar name and accept any supported provider. Do not check usage, dispatch agents or start work while waiting. If there is no active task, ask what to advance before starting. Combine both questions when needed.

If the user already named one provider for this run, use it without asking again. A model counts only when its provider is unambiguous under the user's routing rules. Never infer a choice from the current agent, saved roles or a previous run. Keep the selection through all waves, including review, then discard it. If unavailable, explain why and ask for another choice. Never switch automatically.

## Check what fits

1. Honor the user's provider and model restrictions from the first lookup through final review. For a pinned provider, use only its authorized readings. Skip all-provider refreshes and cross-provider calls. Check observation time, **remaining** allowance, reset timestamp with timezone and current time. A billing renewal or model listing cannot establish quota. Evaluate session, weekly and other applicable caps separately. A session reset leaves the weekly balance unchanged.
2. Set aside time and quota for the lead to integrate, verify and report, plus any user reserve. Use the earlier of the task deadline and target reset. Estimate a full wave from comparable work. If a relevant reading is stale, missing or conflicting, treat it as unknown. Without verified room, continue ordinary authorized work without extra dispatch. Never probe by spending.
3. Follow ship-record's `references/profiles.md`. Reuse the current task choice or check `vskills profile plan TASK HOST` with live free child slots and exact supported models. Respect solo, ask and auto settings. Resolve required choices before dispatch. The lead alone delegates. This skill grants no spending, provider or model switch, higher effort, extra access, persistent settings or background execution. Swarms require explicit approval. Keep subscription work interactive.

### Usage sources

Use the chosen provider’s own status command, dashboard, dedicated host reading or a fresh reading supplied by the user. Check that it covers the intended subscription and model. If only a multi-provider refresh is available, skip it. When usage or reset time cannot be verified, describe the gap and skip extra dispatch.

When Codex is the selected subscription and the local CLI is trusted and signed into the same account, run `node <skill-dir>/scripts/codex-usage.mjs`. It reads the Codex rate limits without starting a model turn. Use each window's actual duration, remaining percent and UTC reset. A single weekly reading does not imply a five-hour window. If the account differs or the read fails, treat the quota as unknown. Never use a reset credit.

## Size each wave

Choose independent jobs that can change the outcome. Cap the wave at the smallest of ready jobs, free slots, available resources, feasible profile, unused task-wide agent allowance and what fits every quota window. Count earlier children across all waves. Reserve any required reviewer from slots, allowance, time and quota before capping by ready jobs. A freed slot never replenishes a total cap.

For optional arithmetic, run `node <skill-dir>/scripts/window.mjs` for help. Supply `--reset ISO --remaining PERCENT --slots N --jobs N --minutes N` for a JSON estimate. Use conservative wall minutes through integration and verification. `--reserve` defaults to 20 percentage points. `--cost` estimates points per child including its share of integration. Set `--slots` to the lower of free slots and unused task-wide allowance. `--review` holds back that many children for independent review, at the same cost each, so `maxChildren` counts implementation jobs only. Raise `--reserve` if review costs more. Use estimates specific to each window. Without a reliable cost, try at most one small authorized job if safe and no review must be reserved, then measure. If a lone child would violate the profile, stay solo. Use the lowest `maxChildren` across windows without subtracting the reviewer again, and recheck authority. This arithmetic helper reads no live usage and grants no authority.

## Run and verify

- Give each authorized subagent one outcome, exclusive files or read-only scope, dependencies, a time limit, a check and the evidence to return. Keep shared decisions and coupled edits with the lead. Workers never delegate.
- Run disjoint implementation jobs in parallel. A read-only critic can try to falsify the design with a concrete counterexample while a verifier checks an independent failure path. Use an authorized independent reviewer on the integrated patch. Early advice cannot approve a later diff. Report any unmet review requirement.
- Inspect actual changes and reproduce findings. Resolve conflicts, run the integrated checks and recheck fixes on the final state. A launch or worker summary proves no result.
- Before another wave, refresh usage, time, slots and remaining authority. Stop extra dispatch on reset, rate limit, uncertain capacity, threatened reserve, insufficient time or no useful work. Never wait for a refill, schedule retries or move to another account.

Report the useful result, verification, unresolved gaps and why scaling stopped. Distinguish observed usage from estimates. Do not claim savings or consumption without evidence.
