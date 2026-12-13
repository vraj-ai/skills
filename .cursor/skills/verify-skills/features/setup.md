# Setup and updates

Run `node --test test/doctor.test.js test/install-packs.test.js test/setup-context.test.js`.
The fixtures use temporary homes, local pack sources and disposable projects.

- `doctor` leaves an empty home untouched. A fresh install followed by an update passes twice.
- A saved selection limits the check to applicable skills and dependencies. Missing links, a conflicting directory, source changes and local edits are reported. An ordinary update repairs only the absent link in the mixed fixture.
- Pack `--check` works offline. `--repair-links` restores absent targets, preserves foreign files and leaves the lockfile alone.
- The project scaffold preserves existing files.

For a manual check, run `node bin/vskills.js doctor` against the intended user installation. A source mismatch is expected before updating a changed skill. Do not repair a real installation as part of the test.
