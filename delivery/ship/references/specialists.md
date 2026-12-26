# One delivery owner

Use a specialist only for the unresolved question. Apply its result within the current phase. If the named pack is unavailable, use the check below directly and disclose the gap. Never restart another end-to-end workflow. Resolve a name by its pack and path when several packs provide it. A missing exact match is a gap, not permission to substitute a different owner.

| Situation | Focused check |
|---|---|
| Domain terms mean different things to callers | Borrow Matt Pocock's domain-modeling. Give one example and one counterexample. Agree on the observable contract before fixing the representation. |
| Competing designs | Borrow pstack architect. Identify who owns state and failure. Exercise the smallest competing implementations only when evidence can change the choice. Prefer the simpler public boundary. |
| Behavioral change | Use implementation-tdd or Matt's tdd. Drive one failing example through a public interface, then implement one slice. Use an independent expected result. Avoid mocks of internals. |
| Unclear production risk | Use Addy Osmani's relevant specialty only. For access changes test denial as well as success. For UI verify keyboard operation, focus, errors and actual rendering. For a hot path compare the same workload before and after. |
| Independent review | Ask separately what requirement was missed and what design or project standard was violated. Check for weakened verification. For high-risk changes have the reviewer replay the primary failure on the changed surface when available. Record any missing proof. |

An installed pack may use the same command for a different action. vskills owns issue creation, delegation limits, checkpoints, PRs and landing. Addy's ship is launch advice. pstack pause can make a WIP commit. Matt's implement can commit. None of these actions follows from asking for design advice or a local save.

## Optional release assessment

Only when requested, use shipping-and-launch if available. Identify the artifact and environment, who can authorize deployment, the first cohort, success metric, observation period and threshold for stopping. Name who watches, how to roll back and how to verify recovery. For irreversible data changes prove a forward recovery path before rollout. Missing recovery or telemetry means hold and name the missing evidence. Return a go or hold recommendation. Neither assessment nor merge permits deployment.
