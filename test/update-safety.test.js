import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { runInit } from '../src/commands/init.js';
import { runUpdate } from '../src/commands/update.js';
import { writeConfig } from '../src/config.js';
import { readManifest } from '../src/manifest.js';
import { makeTmpDir, writeSkill, cleanup } from './helpers.js';

async function setup(t) {
  const repoRoot = await makeTmpDir();
  const installRoot = await makeTmpDir();
  const target = await makeTmpDir();
  t.after(() => cleanup(repoRoot, installRoot, target));
  const options = { repoRoot, installRoot, targets: [target] };
  const source = (name, dependencies = [], body = 'old') =>
    writeSkill(repoRoot, name, { name, dependencies, body });
  const installed = (name) => path.join(target, name, 'SKILL.md');
  await source('root', ['dep']);
  await source('dep');
  await runInit({ ...options, selection: ['root'] });
  return { options, source, installed };
}

for (const problem of ['malformed', 'cycle']) {
  test(`a new ${problem} source preserves the managed dependency, links and manifest`, async (t) => {
    const { options, source, installed } = await setup(t);
    const { repoRoot, installRoot } = options;
    const before = await readManifest(installRoot);
    const files = await Promise.all(['root', 'dep'].map((name) => fs.readFile(installed(name))));
    await source('root', ['dep'], 'new');
    if (problem === 'cycle') await source('dep', ['root']);
    else await fs.writeFile(path.join(repoRoot, 'dep', 'SKILL.md'), '---\nname: dep\n');

    for (const run of [
      () => runInit({ ...options, selection: ['root'] }),
      () => runUpdate({ ...options, names: [] }),
      () => runUpdate({ ...options, names: ['dep'] }),
      async () => {
        await writeConfig(installRoot, { selection: 'all' });
        return runUpdate({ ...options, names: [] });
      },
    ]) {
      const result = await run();
      assert.equal(result.ok, false);
      assert.deepEqual(result.results, []);
      assert.match(result.messages.join('\n'), new RegExp(problem));
      assert.deepEqual(await readManifest(installRoot), before);
      assert.deepEqual(await Promise.all(['root', 'dep'].map((name) => fs.readFile(installed(name)))), files);
    }
  });
}

test('unknown and uninstalled roots fail without pulling in private dependencies', async (t) => {
  const { options, source } = await setup(t);
  await source('private');
  await source('shared');
  await source('uninstalled', ['private', 'shared']);
  await source('root', ['shared']);
  const result = await runUpdate({ ...options, names: ['typo', 'uninstalled', 'root'] });
  assert.equal(result.ok, false);
  assert.match(result.messages.join('\n'), /unknown skill: typo/);
  assert.match(result.messages.join('\n'), /vskills add uninstalled/);
  assert.deepEqual(result.results.map((r) => r.name), ['shared', 'root']);
  for (const name of ['uninstalled', 'private']) {
    await assert.rejects(fs.lstat(path.join(options.installRoot, name)), { code: 'ENOENT' });
  }
});

test('a missing dependency skips the same branch alone and beside a valid request', async (t) => {
  const { options, source, installed } = await setup(t);
  await source('root', ['ghost'], 'new');
  await source('dep', [], 'new');
  for (const names of [['root'], ['root', 'dep']]) {
    const result = await runUpdate({ ...options, names });
    assert.equal(result.ok, false);
    assert.match(result.messages.join('\n'), /root: skipped/);
    assert.deepEqual(result.results.map((r) => r.name), names.slice(1));
    assert.match(await fs.readFile(installed('root'), 'utf8'), /old/);
  }
  assert.match(await fs.readFile(installed('dep'), 'utf8'), /new/);
});

test('named force overwrites only requested drifted skills', async (t) => {
  const { options, installed } = await setup(t);
  for (const name of ['root', 'dep']) await fs.writeFile(installed(name), 'local');
  const result = await runUpdate({ ...options, names: ['root'], force: true });
  assert.equal(result.ok, true);
  assert.equal(await fs.readFile(installed('dep'), 'utf8'), 'local');
  assert.match(await fs.readFile(installed('root'), 'utf8'), /old/);
});

test('a named managed skill removed upstream still retires', async (t) => {
  const { options } = await setup(t);
  await fs.rm(path.join(options.repoRoot, 'root'), { recursive: true });
  const result = await runUpdate({ ...options, names: ['root'] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.results, [{ name: 'root', status: 'retired' }]);
  assert.deepEqual(Object.keys((await readManifest(options.installRoot)).skills), ['dep']);
});

test('a drifted root retains the dependency declared by its installed copy', async t => {
  const { options, installed, source } = await setup(t);
  await writeConfig(options.installRoot, { selection: ['root'] });
  await fs.appendFile(installed('root'), 'local edit');
  await source('root', [], 'new');
  await runUpdate({ ...options, names: [] });
  assert.match(await fs.readFile(installed('dep'), 'utf8'), /old/);
  await fs.rm(path.join(options.repoRoot, 'dep'), { recursive: true });
  await runUpdate({ ...options, names: ['dep'] });
  assert.match(await fs.readFile(installed('dep'), 'utf8'), /old/);
});

test('a malformed recommended flag cannot shrink the managed install', async t => {
  const { options, installed } = await setup(t);
  await writeConfig(options.installRoot, { selection: 'recommended' });
  await writeSkill(options.repoRoot, 'root', { name: 'root', recommended: 'invalid', dependencies: ['dep'] });
  await writeSkill(options.repoRoot, 'other', { name: 'other', recommended: true });
  const result = await runUpdate({ ...options, names: [] });
  assert.equal(result.ok, false);
  await fs.access(installed('dep'));
  await fs.access(installed('root'));
});

test('a file blocking a dependency prevents installing the new root', async t => {
  const { options, source } = await setup(t);
  await source('new', ['blocked']);
  await source('blocked');
  await fs.writeFile(path.join(options.installRoot, 'blocked'), 'mine');
  const result = await runInit({ ...options, selection: ['new'] });
  assert.equal(result.ok, false);
  await assert.rejects(fs.stat(path.join(options.installRoot, 'new')), { code: 'ENOENT' });
});
