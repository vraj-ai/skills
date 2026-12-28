# Setup and updates

Run `node --test test/doctor.test.js test/project-verifiers.test.js test/install-packs.test.js test/setup-context.test.js test/task-profiles.test.js`.
The fixtures use temporary homes, local pack sources and disposable projects.

- `doctor` leaves an empty home untouched. A fresh install followed by an update passes twice.
- A saved selection limits the check to applicable skills and dependencies. Missing links, a conflicting directory, source changes and local edits are reported. An ordinary update repairs only the absent link in the mixed fixture.
- Pack `--check` works offline. `--repair-links` restores absent targets, preserves foreign files and leaves the lockfile alone.
- In a fresh home, `profile workflow` reports unset preferences without writing. Save a delivery workflow, inspect it from a second project and verify earlier routing and other settings survive. Invalid combined saves leave the original bytes intact.
- The project scaffold preserves existing files. `doctor --project` finds local and remote verifiers even when the personal install configuration is malformed.

For a manual check, run `node bin/vskills.js doctor` against the intended user installation. A source mismatch is expected before updating a changed skill. Do not repair a real installation as part of the test.

For full diagnostics exercise `doctor --full --offline` in a temporary home. Check that missing checkouts fail, link failures cannot hide provider problems, duplicate and stale copies are identified, and absent discovery remains unverified. Include a snapshot with a missing required model. Confirm no check repairs files or launches a provider.

Repeat full diagnostics with unreadable catalogue directories, invalid ownership or configuration shapes, and a missing or malformed inventory. Each failed section must remain unverified and cause a nonzero exit. The other sections must still report their findings. Keep invalid JSON contents out of the output.
