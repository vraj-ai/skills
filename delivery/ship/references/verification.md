# Choose the check that can catch the failure

Start with the behavior the user will rely on. Find the matching feature in the project's `verify-<app>` map and read its instructions. Use the smallest set of checks that covers the claim alongside all required project and issue checks. For FirstFang, [distinguish build, launch and play](firstfang.md).

Name the feature, surface and exact command with flags. State the expected observation before running it. Record the tested revision or artifact, actual result, evidence location and what remains unverified. If the verifier checks the wrong copy or stops too early, repair it within scope or withhold that claim.

## Paired controls

When testing a verifier, keep the command fixed. Pass the clean case and reject a single deliberate fault for the expected reason. Use disposable fixtures. A browser startup failure proves neither case.

| Claim | Clean observation | Change only this condition |
|---|---|---|
| Internal links work on the served site | Fetch the served page and follow its internal destinations. The expected pages respond successfully. | Add a broken link only to the served HTML. Require the failing URL and 404 even though local files still pass. |
| Mobile capture is error-free | Attach console and uncaught error listeners before loading. Resize from desktop, await the final screenshot and inspect errors. | Throw on resize below 500 px. A completed 390 px screenshot must still fail with the injected error. |
| A review retry still applies | After a transient failure, refresh the PR, base, head and eligibility before retrying. Recheck them when the result arrives. | If ineligible, make no retry. If retargeted during review, retain the evidence against its original target and discard the decision. Follow the project's review currency checks. |

Run only relevant cases in the project. To rehearse these examples in the vskills catalogue checkout, use `node --test test/workflow-surface.test.js` for loopback HTTP, browser event replay and simulated review. With local `playwright-core` and matching Chromium, `node --test evals/workflow/surface-browser.mjs` exercises the resize in a real headless browser.
