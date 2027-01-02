# Cross-references

## Sub-features

- Relative markdown links inside each skill directory resolve to a file.
- Declared skill dependencies resolve to catalogue skills.

## How to get to it (user POV)

Same command as the frontmatter check. Link failures and missing dependencies are reported as violations.

## Driving it with the validator

```bash
node scripts/validate-skills.mjs
```

Then confirm the suite still agrees:

```bash
npm test
```

## Gotchas

pstack names (`poteto-mode`, `interrogate`, `how`, `why`, `recall`, `teach`, `tdd`, `architect`, `ketchup`, `setup-pstack`, `create-verification-skill`, `maintain-verification-skill`) are real skills in another package. A relative link to them is a failure. Mention them in prose beside the catalogue skill that owns the hand-off.
