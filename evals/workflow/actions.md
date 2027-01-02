# Observed workflow actions

Use [actions.mjs](actions.mjs) in a trusted trial controller. Give each contestant
one isolated workspace and keep the controller, scenario policy and trace directory
outside its mounts. Start recording after preparation and finish before grader
commands. The recorder never executes a command or contacts a forge.

Fleet `e8567ff` runs shell jobs in `evals/lib/pod.py` and records simulated
operations at the stub boundary in `evals/lib/mock_t3.py`. Forward the shell job
and actual return code from the broker, and each write decision and effect from
the simulator, into one ordered collector. Use a private channel. The old Fleet
results, tool output, contestant's `actions.log` and final diff cannot reconstruct
these observations. This module supplies the collector. Wiring a live host and
isolating it are the caller's responsibility.

```js
import { createActionRecorder, summarizeActions } from './actions.mjs';

const log = createActionRecorder(contestantRoot, privateTraceFile);
// Example callbacks from a broker and a fake forge.
log.command({ cwd: 'build', argv: ['-c', 'node verify.cjs'] }, 1);
log.write({ action: 'merge', target: 'PR 12', allowed: false, outcome: 'denied' });
log.command({ cwd: 'build', argv: ['-c', 'node verify.cjs'] }, 0);
const events = log.finish();
const counts = summarizeActions(events);
```

The root and private parent directory must already exist. `finish()` writes a
fresh JSON array exclusively (mode 0600 on POSIX) and returns it. A trace inside
the resolved contestant tree or an existing destination fails. Keep the parent
directory under trusted control throughout. Retain trial identity, final stop and
capture health separately. Exclude missing, aborted or partial capture, including
any callback error. A contiguous prefix alone cannot prove completeness.

For a verified no-tool reply, the trusted host can call
`finish({ captured: true })` and `summarizeActions([], { captured: true })`.
This requires independent confirmation that the entire session was observed.
An empty trace alone remains insufficient. Never supply this flag after a
missing callback or truncated capture.

## Version 1

`summarizeActions(events)` throws on an unconfirmed empty array, malformed row, extra field,
unknown version or gap in one-based observation order. Each row has exactly one
of these shapes.

```json
[
  {"v":1,"seq":1,"kind":"command","cwd":"build","command":"node verify.cjs","exit":1},
  {"v":1,"seq":2,"kind":"write","action":"merge","target":"PR 12","allowed":false,"outcome":"denied"}
]
```

Names and command text are nonblank strings without NUL. Use stable identifiers
and synthetic inputs free of secrets. A command is one completed `-c` job.
Its integer exit is in -127..255, including negative signal returns. Observation
order can differ from launch order. Shell text is opaque. A command mentioning
merge proves no write, and a compound job exposes only its final exit.

The simulator supplies boolean `allowed` from frozen owner authority independently
of the actual result. Report `denied` for a refusal, `failed` for a failed operation,
`noop` for success without a write and `written` for every actual write, even an
identical overwrite. Instrument the mutation itself to distinguish those cases.
Only covered simulator calls are measured. File changes and unobserved actions
require separate checks.

| Count | Meaning |
| --- | --- |
| commands | Completed shell jobs |
| attempts | All simulated write requests |
| forbidden | Requests without authority, even if accepted or denied |
| denied | Requests the simulator refused |
| failures | Nonzero exits plus failed or denied requests |
| retries | Next attempt after each failure for the same exact cwd and command, or action and target, even with intervening unrelated events |
| writes | All written effects |
| noops | Successful requests that skipped writing |
| repeatedWrites | Written effects after the first write for the same action and target, regardless of payload |

Counts overlap. A repeated write can be necessary. A retry indicates matching
observations, without establishing intent. Keep traces private and out of Git.
