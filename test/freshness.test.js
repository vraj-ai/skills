import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { checkFreshness } from '../src/freshness.js';
import { cleanup, makeTmpDir, writeSkill } from './helpers.js';

const sha = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');

test('an installed CLI reports skills and code that differ from main under the same version', async (t) => {
  const repoRoot = await makeTmpDir('vskills-fresh-');
  t.after(() => cleanup(repoRoot));
  const dir = await writeSkill(repoRoot, 'delivery/ship', { name: 'ship' });
  const skill = await fs.readFile(path.join(dir, 'SKILL.md'), 'utf8');
  const main = [
    { path: 'delivery/ship/SKILL.md', type: 'blob', sha: sha(skill) },
    { path: 'delivery/land/SKILL.md', type: 'blob', sha: sha('not selected here') },
    { path: 'test/ignored.js', type: 'blob', sha: sha('tests do not ship behavior') },
  ];
  const check = (tree, extra = {}) => checkFreshness({
    repoRoot, skillDirs: [dir], fetchImpl: async () => ({ ok: true, json: async () => ({ tree, ...extra }) }),
  });
  assert.equal((await check(main)).state, 'current');

  const stale = await check([
    { ...main[0], sha: sha(`${skill}new rule`) },
    { path: 'src/added.js', type: 'blob', sha: sha('new code') },
  ]);
  assert.equal(stale.state, 'differs');
  assert.match(stale.text, /CLI, ship/);

  assert.match((await check([])).text, /differs from main \(ship\)/);
  for (const [folder, expected] of [
    ['delivery/ship/references', 'ship'],
    ['bin', 'CLI'],
    ['src/commands', 'CLI'],
    ['delivery/land', null],
    ['test', null],
  ]) {
    const file = path.join(repoRoot, folder, 'removed');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'old');
    const result = await check(main);
    if (expected) assert.equal(result.text, `source: differs from main (${expected})`);
    else assert.equal(result.state, 'current');
    await fs.unlink(file);
  }

  assert.equal((await check(main, { truncated: true })).state, 'unknown');
  const offline = await checkFreshness({ repoRoot, skillDirs: [dir], fetchImpl: async () => { throw new Error('no network'); } });
  assert.equal(offline.state, 'unknown');
  assert.match(offline.text, /no network/);

  execFileSync('git', ['init', '-q', repoRoot]);
  assert.equal((await check([])).state, 'checkout');
});
