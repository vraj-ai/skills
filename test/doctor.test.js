import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, makeTmpDir, writeSkill } from './helpers.js';
import { writeConfig } from '../src/config.js';
import { runDoctor } from '../src/commands/doctor.js';
import { runInit } from '../src/commands/init.js';

const bin = fileURLToPath(new URL('../bin/vskills.js', import.meta.url));

async function fixture(t) {
  const home = await makeTmpDir('vskills-doctor-');
  t.after(() => cleanup(home));
  const root = path.join(home, '.agents', 'skills');
  function cli(...args) {
    const result = spawnSync(process.execPath, [bin, ...args], {
      encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }
  return { home, root, cli };
}

test('doctor is read-only on an empty home and verifies a repeat install', async t => {
  const { home, cli } = await fixture(t);
  assert.equal(cli('doctor').status, 1);
  assert.equal(cli('doctor', '--force').status, 1);
  assert.deepEqual(await fs.readdir(home), []);
  assert.equal(cli('init').status, 0);
  const first = cli('doctor');
  assert.equal(first.status, 0, first.output);
  assert.match(first.output, /1 target, (\d+)\/\1 links, 0 issues/);
  const offline = cli('doctor', '--offline');
  assert.equal(offline.status, 0);
  assert.match(offline.output, /not compared with main \(offline\)/);
  assert.equal(cli('update').status, 0);
  assert.deepEqual(cli('doctor'), first);
});

test('doctor finds broken links and drift that updating must leave alone', async t => {
  const { home, root, cli } = await fixture(t);
  const targets = ['one', 'two'].map(dir => path.join(home, dir));
  await writeConfig(root, { targets, selection: ['grill', 'setup-vskills', 'test-tps'] });
  assert.equal(cli('init').status, 0);
  const local = path.join(root, 'grill', 'SKILL.md');
  const foreign = path.join(targets[0], 'setup-vskills');
  const missing = path.join(targets[1], 'test-tps');
  await fs.appendFile(local, 'user edit');
  await fs.unlink(foreign);
  await fs.mkdir(foreign);
  await fs.writeFile(path.join(foreign, 'SKILL.md'), 'private');
  await fs.unlink(missing);
  const before = cli('doctor');
  assert.equal(before.status, 1);
  assert.match(before.output, /6\/8 links, 3 issues/);
  assert.match(before.output, /grill: locally modified/);
  assert.match(before.output, /setup-vskills: conflicts/);
  assert.match(before.output, /test-tps: missing or broken/);
  await assert.rejects(fs.lstat(missing), { code: 'ENOENT' });
  assert.equal(cli('update').status, 0);
  const after = cli('doctor');
  assert.equal(after.status, 1);
  assert.match(after.output, /7\/8 links, 2 issues/);
  assert.match(await fs.readFile(local, 'utf8'), /user edit$/);
  assert.equal(await fs.readFile(path.join(foreign, 'SKILL.md'), 'utf8'), 'private');
});

test('doctor compares the actual source and follows newly required dependencies', async t => {
  const { home, root } = await fixture(t);
  const repoRoot = path.join(home, 'catalogue');
  const options = { repoRoot, installRoot: root, targets: [path.join(home, 'target')] };
  await writeSkill(repoRoot, 'primary', { name: 'primary' });
  await runInit(options);
  await writeSkill(repoRoot, 'primary', { name: 'primary', dependencies: ['extra'] });
  await writeSkill(repoRoot, 'extra', { name: 'extra' });
  const { issues } = await runDoctor(options);
  assert.ok(issues.some(line => line.includes('primary: differs from this CLI')));
  assert.ok(issues.some(line => line.includes('extra: missing or unreadable')));
});

test('invalid harness paths stop the catalogue before any partial update', async t => {
  const { home, root, cli } = await fixture(t);
  const first = path.join(home, 'agent');
  await writeConfig(root, { targets: [first, path.join(root, 'nested')], selection: ['grill'] });
  const result = cli('update');
  assert.equal(result.status, 1);
  assert.match(result.output, /absolute harness paths/);
  await assert.rejects(fs.lstat(first), { code: 'ENOENT' });
  assert.deepEqual(await fs.readdir(root), ['.vskills-config.json']);
});
