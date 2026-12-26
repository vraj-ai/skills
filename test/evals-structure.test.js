import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { validateSkills } from '../scripts/validate-skills.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Evals tier 1 (evals/README.md): every SKILL.md is structurally sound —
// frontmatter, naming, description budget, closed dependency graph, no
// retired-name invocations.
test('every skill passes structural validation', async () => {
  const { violations, skillCount } = await validateSkills(repo);
  assert.ok(skillCount >= 25, `expected the kept skill set, found ${skillCount}`);
  assert.deepEqual(violations, [], violations.map((v) => `${v.file}: ${v.detail}`).join('\n'));
});

for (const parent of ['standalone', '.cursor/skills']) {
  test(`${parent} validates descriptions, invocation lines and relative links`, async (t) => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'vskills-validate-'));
    t.after(() => rm(tmp, { recursive: true, force: true }));
    const dir = path.join(tmp, parent, 'sample');
    await mkdir(dir, { recursive: true });
    const retired = JSON.parse(await readFile(path.join(repo, 'evals', 'retired-names.json'), 'utf8'));
    const slash = `/${retired[0]}`;
    const tick = `\`${retired.at(-1)}\``;
    const description = 'Save the current task: preserve enough evidence to resume later.';
    for (const quote of ['', '"', "'"]) {
      await writeFile(path.join(dir, 'SKILL.md'), [
        '---', 'name: sample', 'version: 1.0.0', `description: ${quote}${description}${quote}`, '---',
        '',
        `Run ${slash}`,
        `Use ${tick}`,
        `Run ${slash} then ${tick}`,
        '[missing](missing.md) and [titled](other.md "title") and [valid](SKILL.md "title")',
      ].join('\n'));
      const { violations } = await validateSkills(tmp);
      const details = rule => violations.filter(v => v.rule === rule).map(v => v.detail);
      assert.equal(details('description').length, quote ? 0 : 1);
      assert.deepEqual(details('retired-name'), [7, 8, 9].map(n => `line ${n}: invokes a retired skill`));
      assert.deepEqual(details('cross-reference'), [
        'relative link "missing.md" does not resolve',
        'relative link "other.md" does not resolve',
      ]);
    }
  });
}

test('a route table target outside the catalogue is a cross-reference violation', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'vskills-route-'));
  const dir = path.join(tmp, 'standalone', 'route');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'SKILL.md'), [
    '---',
    'name: route',
    'version: 1.0.0',
    'description: A fixture router whose intent table names a skill this catalogue does not contain.',
    'recommended: false',
    '---',
    '',
    '| Intent | Skill |',
    '|---|---|',
    '| Do a thing | `not-a-skill` |',
  ].join('\n'), 'utf8');

  const { violations } = await validateSkills(tmp);
  const links = violations.filter((v) => v.rule === 'cross-reference' && v.detail.includes('not-a-skill'));
  assert.equal(links.length, 1, JSON.stringify(violations));
});
