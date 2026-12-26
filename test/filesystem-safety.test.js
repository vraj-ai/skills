import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BACKUP_DIR_NAME, installOne } from '../src/install.js';
import { runAdd } from '../src/commands/add.js';
import { runInit } from '../src/commands/init.js';
import { runUpdate } from '../src/commands/update.js';
import { cleanup, makeTmpDir, writeSkill } from './helpers.js';

async function fixture(t) {
  const repoRoot = await makeTmpDir();
  const installRoot = await makeTmpDir();
  t.after(() => cleanup(repoRoot, installRoot));
  const dir = await writeSkill(repoRoot, 'alpha', { name: 'alpha' });
  return { repoRoot, installRoot, targets: [], skill: { name: 'alpha', dir }, manifest: { skills: {} } };
}

test('update skips a local nested symlink and force preserves it in the backup', async (t) => {
  const opts = await fixture(t);
  const { installRoot, repoRoot } = opts;
  await runInit(opts);
  const nested = path.join('refs', 'local');
  await fs.mkdir(path.join(installRoot, 'alpha', 'refs'));
  await fs.symlink('missing', path.join(installRoot, 'alpha', nested));
  await writeSkill(repoRoot, 'alpha', { name: 'alpha', body: 'new' });
  const skipped = await runUpdate({ ...opts, names: [] });
  assert.equal(skipped.results[0].status, 'drifted');
  assert.equal(await fs.readlink(path.join(installRoot, 'alpha', nested)), 'missing');
  const forced = await runUpdate({ ...opts, names: [], force: true });
  assert.equal(forced.results[0].status, 'installed');
  const backups = path.join(installRoot, BACKUP_DIR_NAME);
  const [saved] = await fs.readdir(backups);
  assert.equal(await fs.readlink(path.join(backups, saved, nested)), 'missing');
});

for (const kind of ['file', 'dangling link', 'directory link']) {
  test(`install leaves a conflicting ${kind} untouched and unstaged`, async (t) => {
    const opts = await fixture(t);
    const dest = path.join(opts.installRoot, 'alpha');
    if (kind === 'file') await fs.writeFile(dest, 'mine');
    else await fs.symlink(kind === 'directory link' ? opts.skill.dir : 'missing', dest, 'dir');
    const result = kind === 'dangling link'
      ? await runInit(opts)
      : await runAdd({ ...opts, names: ['alpha'] });
    assert.equal(result.results[0].status, 'drifted');
    assert.match(result.messages.join(' '), /left untouched/);
    assert.ok(!(await fs.readdir(opts.installRoot)).some(name => name.startsWith('.tmp-')));
    if (kind === 'file') assert.equal(await fs.readFile(dest, 'utf8'), 'mine');
    else assert.ok((await fs.lstat(dest)).isSymbolicLink());
  });
}

test('failed backup creation removes only the new staging directory', async (t) => {
  const opts = await fixture(t);
  const dest = path.join(opts.installRoot, 'alpha');
  await fs.mkdir(dest);
  await fs.writeFile(path.join(dest, 'local'), 'mine');
  await fs.writeFile(path.join(opts.installRoot, BACKUP_DIR_NAME), 'blocked');
  await fs.mkdir(path.join(opts.installRoot, '.tmp-alpha-existing'));
  const before = await fs.readdir(opts.installRoot);
  await assert.rejects(installOne({ ...opts, force: true }), { code: 'EEXIST' });
  assert.deepEqual(await fs.readdir(opts.installRoot), before);
  assert.equal(await fs.readFile(path.join(dest, 'local'), 'utf8'), 'mine');
});

test('a copied relative symlink stays relative and matches the source hash', async (t) => {
  const opts = await fixture(t);
  await fs.symlink('SKILL.md', path.join(opts.skill.dir, 'alias'));
  await installOne(opts);
  assert.equal(await fs.readlink(path.join(opts.installRoot, 'alpha', 'alias')), 'SKILL.md');
  assert.equal((await installOne(opts)).status, 'up-to-date');
});
