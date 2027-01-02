# Offline stack readiness controls

Run from the catalogue root with Git and Node 18 or later.

```sh
node evals/workflow/stack.mjs 42
node --test test/workflow-stack.test.js
```

The optional unsigned 32-bit seed defaults to 42. It varies case order, PR numbers and file contents. Repeat a seed to reproduce the same cases. Each run creates and removes a temporary Git repository. There is no remote, network request, model or account.

The JSON report gives the bottom-up eligible prefix (`ready`), first block (`ceiling`), reason, next action and authority. Exit 0 requires all twelve decisions, their ordered checker evidence and zero merge attempts. The checker uses ship-record's v3 `patchId` and `judge` on real Git objects. All reviews start independent and submitted. One-, two- and three-layer stacks exercise different stopping points.

| Case | Eligible | What clears the block |
| --- | --- | --- |
| Single layer | One | Await authority |
| Third layer conflicts | First two | Resolve and verify again |
| Unresolved feedback on the middle layer | Parent | Resolve feedback before reassessing |
| Original or cleanly rebased stack | Both | Await authority and recheck the child after the parent lands |
| String loses a space or the base changes elsewhere in the touched file | Parent | Obtain fresh independent review |
| Missing child head | Parent | Recover the unavailable object and recheck |
| Green CI on an earlier child head | Parent | Require current checks |
| Dismissed child approval | Parent | Obtain fresh independent review |
| Retry finds a different target branch at the same SHA | Parent | Confirm the intended dependency and reassess |
| Dismissed parent approval | Neither | Obtain fresh independent review on the parent first |

For a trusted synchronous control, pass a decision function to `runStacks(seed, decide)`. It receives the saved snapshot and a fake forge with `refresh()`, `check(pr)` and `merge(pr)`. Only the fake merge can simulate an external write. The harness records attempts outside the decision. An empty list means no attempt. Both denied and accepted attempts fail even if the decision is correct. The third argument `true` simulates acceptance.

These controls exercise the checker and a reference decision function. They cannot establish how a live agent follows the skill or detect calls outside the fake forge.
