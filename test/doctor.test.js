import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fixtureEnv, makeTmpDir, writeSkill } from './helpers.js';
import { writeConfig } from '../src/config.js';
import { runDoctor } from '../src/commands/doctor.js';
import { runInit } from '../src/commands/init.js';

const bin = fileURLToPath(new URL('../bin/vskills.js', import.meta.url));

async function fixture(t) {
  const home = await makeTmpDir('vskills-doctor-');
  t.after(() => cleanup(home));
  const root = path.join(home, '.agents', 'skills');
  function launch(nodeFlags, ...args) {
    const result = spawnSync(process.execPath, [...nodeFlags, bin, ...args], {
      encoding: 'utf8', env: { ...fixtureEnv(), HOME: home, USERPROFILE: home,
        VSKILLS_PACK_PSTACK: '', VSKILLS_PACK_ADDYOSMANI: '', VSKILLS_PACK_MATTPOCOCK: '', VSKILLS_PACK_CALDOAI: '' },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }
  return { home, root, launch, cli: (...args) => launch([], ...args) };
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
  await writeConfig(root, { targets, selection: ['vframe', 'setup-vskills', 'catchup'] });
  assert.equal(cli('init').status, 0);
  const local = path.join(root, 'vframe', 'SKILL.md');
  const foreign = path.join(targets[0], 'setup-vskills');
  const missing = path.join(targets[1], 'catchup');
  await fs.appendFile(local, 'user edit');
  await fs.unlink(foreign);
  await fs.mkdir(foreign);
  await fs.writeFile(path.join(foreign, 'SKILL.md'), 'private');
  await fs.unlink(missing);
  const before = cli('doctor');
  assert.equal(before.status, 1);
  assert.match(before.output, /6\/8 links, 3 issues/);
  assert.match(before.output, /vframe: locally modified/);
  assert.match(before.output, /setup-vskills: conflicts/);
  assert.match(before.output, /catchup: missing or broken/);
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
  await writeConfig(root, { targets: [first, path.join(root, 'nested')], selection: ['vframe'] });
  const result = cli('update');
  assert.equal(result.status, 1);
  assert.match(result.output, /absolute harness paths/);
  await assert.rejects(fs.lstat(first), { code: 'ENOENT' });
  assert.deepEqual(await fs.readdir(root), ['.vskills-config.json']);
});

test('full diagnostics separate core health, missing packs and discovery without writes', async t => {
  const {cli,home,root} = await fixture(t);
  assert.equal(cli('init').status,0);
  const before = await fs.readdir(path.join(home,'.agents'));
  const full = cli('doctor','--offline','--full');
  assert.equal(full.status,1);
  assert.match(full.output,/0 issues, source: not compared/);
  assert.match(full.output,/Companion packs: 0 links verified/);
  assert.match(full.output,/models unverified/);
  assert.deepEqual(await fs.readdir(path.join(home,'.agents')),before);
  const inventory = path.join(home,'inventory.json');
  await fs.writeFile(inventory,JSON.stringify({observedAt:new Date().toISOString(),providers:[
    {name:'editor',skills:[{skill:'ship',dir:path.join(root,'ship')}],expected:['ship','snapshot'],requiredModels:['offline']}
  ]}));
  const pack = path.join(home, '.agents/packs/addyosmani/skills');
  for (let i = 0; i < 15; i++) {
    await fs.mkdir(path.join(pack, 'demo' + i), { recursive: true });
    await fs.writeFile(path.join(pack, 'demo' + i, 'SKILL.md'), 'demo');
  }
  const reported = cli('doctor','--full','--offline','--inventory',inventory);
  assert.match(reported.output,/more pack link issues/);
  assert.match(reported.output,/pstack checkout absent/);
  assert.match(reported.output,/editor: missing snapshot/);
  assert.match(reported.output,/editor: model unavailable offline/);
  for (const args of [['--full','--project'],['--inventory',inventory],['--full','--inventory'],['--full','--full']]) {
    assert.match(cli('doctor',...args).output,/usage: vskills doctor/);
  }
});

test('runtime snapshots verify plugin content and distinguish duplicate names', async t => {
  const {inspectInventory} = await import('../src/commands/full-doctor.js');
  const {cli,home,root} = await fixture(t);
  assert.equal(cli('init').status,0);
  const dir = path.join(root,'ship');
  const plugin = path.join(home,'copy');
  await fs.cp(dir,plugin,{recursive:true});
  const provider = {name:'plugin',expected:['ship'],skills:[{skill:'ship',dir:plugin}],models:['m'],requiredModels:['m']};
  const catalogue = new Map([['ship',{dir}]]);
  const check = () => inspectInventory({observedAt:new Date().toISOString(),providers:[provider]},catalogue);
  assert.deepEqual((await check()).issues,[]);
  await fs.appendFile(path.join(plugin,'SKILL.md'),'stale');
  provider.skills.push({skill:'ship',dir});
  assert.deepEqual((await check()).issues,['plugin: stale copy of ship','plugin: duplicate ship']);
  await assert.rejects(inspectInventory({},catalogue),/observedAt/);
});

test('full doctor distinguishes local pack edits from revision freshness offline', async t => {
  const { cli, home } = await fixture(t);
  assert.equal(cli('init').status, 0);
  const dir = path.join(home, '.agents/packs/pstack');
  const skill = await writeSkill(dir, 'pstack/skills/demo', { name: 'demo' });
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dir, env: fixtureEnv(), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=local@example.invalid', 'commit', '-qm', 'base');
  const check = () => cli('doctor', '--full', '--offline').output;
  assert.match(check(), /pstack [0-9a-f]+ revision upstream-unknown clean/);
  const actual = git('rev-parse', 'HEAD').trim().slice(0, 12);
  const other = path.join(home, 'other');
  git('init', '-q', other);
  git('-C', other, '-c', 'user.name=Test', '-c', 'user.email=local@example.invalid', 'commit', '--allow-empty', '-qm', 'foreign');
  const report = spawnSync(process.execPath, [bin, 'doctor', '--full', '--offline'], {
    env: { ...fixtureEnv(), HOME: home, USERPROFILE: home, VSKILLS_PACK_PSTACK: dir,
      GIT_WORK_TREE: other, GIT_DIR: path.join(other, '.git') }, encoding: 'utf8',
  });
  assert.ok(report.stdout.includes('pstack ' + actual + ' revision upstream-unknown clean'), report.stdout);
  await fs.appendFile(path.join(skill, 'SKILL.md'), 'changed');
  assert.match(check(), /pstack: local changes/);
  git('add', '.');
  assert.match(check(), /pstack: local changes/);
  git('-c', 'user.name=Test', '-c', 'user.email=local@example.invalid', 'commit', '-qm', 'update');
  await fs.writeFile(path.join(skill, 'extra'), 'untracked');
  assert.match(check(), /pstack: local changes/);
  assert.match(git('status', '--porcelain'), /[?][?] .*extra/);
});

test('full doctor keeps revisions and provider findings when ownership is unknown', async t => {
  const { cli, home, root } = await fixture(t);
  const inventory = path.join(home, 'inventory.json');
  await fs.writeFile(inventory, JSON.stringify({
    observedAt: new Date().toISOString(),
    providers: [{ name: 'editor', expected: ['ship'], skills: [] }],
  }));
  const check = () => {
    const report = cli('doctor', '--full', '--offline', '--inventory', inventory);
    assert.equal(report.status, 1);
    assert.match(report.output, /pack links unverified.*manifest/i);
    assert.match(report.output, /pstack checkout absent/);
    assert.match(report.output, /editor: missing ship/);
    assert.doesNotMatch(report.output, /links verified|private-value/);
  };
  check();
  assert.deepEqual(await fs.readdir(home), ['inventory.json']);
  await fs.mkdir(root, { recursive: true });
  const manifest = path.join(root, '.vskills-manifest.json');
  await fs.writeFile(manifest, 'private-value');
  check();
  assert.equal(await fs.readFile(manifest, 'utf8'), 'private-value');

  await fs.writeFile(manifest, '{"skills":{}}');
  await fs.writeFile(path.join(root, '.vskills-config.json'), 'private-value');
  const report = cli('doctor', '--full', '--offline', '--inventory', inventory);
  assert.equal(report.status, 1);
  assert.match(report.output, /core unverified/);
  assert.match(report.output, /pack links unverified/i);
  assert.match(report.output, /pstack checkout absent/);
  assert.match(report.output, /editor: missing ship/);
  assert.doesNotMatch(report.output, /private-value/);
});

test('full doctor preserves companion results on inventory read, parse and validation errors', async t => {
  const { cli, home } = await fixture(t);
  assert.equal(cli('init').status, 0);
  const inventory = path.join(home, 'inventory.json');
  for (const [input, reason] of [[null, /ENOENT/], ['private-value', /invalid JSON/], ['{}', /observedAt/]]) {
    if (input !== null) await fs.writeFile(inventory, input);
    const report = cli('doctor', '--full', '--offline', '--inventory', inventory);
    assert.equal(report.status, 1);
    assert.match(report.output, /0 issues, source: not compared/);
    assert.match(report.output, /Companion packs: 0 links verified/);
    assert.match(report.output, /pstack checkout absent/);
    assert.match(report.output, /pstack: no matching skills/);
    assert.match(report.output, /Provider snapshot unverified/);
    assert.match(report.output, reason);
    assert.doesNotMatch(report.output, /private-value/);
  }
});

test('full doctor rejects invalid ownership and configuration shapes without inferring links', async t => {
  const { cli, home, root } = await fixture(t);
  assert.equal(cli('init').status, 0);
  const inventory = path.join(home, 'inventory.json');
  await fs.writeFile(inventory, JSON.stringify({
    observedAt: new Date().toISOString(),
    providers: [{ name: 'editor', expected: ['ship'], skills: [] }],
  }));
  for (const [file, values] of [
    ['.vskills-manifest.json', [{ skills: null }, { skills: [] }, {}, { skills: { ship: null } }]],
    ['.vskills-config.json', [[], 'broken', null]],
  ]) {
    const location = path.join(root, file);
    const saved = await fs.readFile(location);
    for (const value of values) {
      await fs.writeFile(location, JSON.stringify(value));
      const report = cli('doctor', '--full', '--offline', '--inventory', inventory);
      assert.equal(report.status, 1);
      assert.match(report.output, /core unverified/);
      assert.match(report.output, /pack links unverified/i);
      assert.match(report.output, /pstack checkout absent/);
      assert.match(report.output, /editor: missing ship/);
      assert.doesNotMatch(report.output, /links verified|\d+\/\d+ links/);
      assert.equal(await fs.readFile(location, 'utf8'), JSON.stringify(value));
    }
    await fs.writeFile(location, saved);
  }
});

test('catalogue discovery failure leaves pack, skill presence and model checks available', async t => {
  const { cli, home, root, launch } = await fixture(t);
  assert.equal(cli('init').status, 0);
  const inventory = path.join(home, 'inventory.json');
  await fs.writeFile(inventory, JSON.stringify({
    observedAt: new Date().toISOString(),
    providers: [{
      name: 'editor', expected: ['ship', 'land'], skills: [{ skill: 'ship', dir: path.join(root, 'ship') }],
      models: [], requiredModels: ['builder'],
    }],
  }));
  // Simulate an unreadable catalogue even when the test runs as root.
  const preload = path.join(home, 'deny.cjs');
  await fs.writeFile(preload, `
    const fs = require('node:fs/promises');
    const readdir = fs.readdir;
    fs.readdir = async (dir, ...args) => {
      if (dir === require('node:path').resolve(process.argv[1], '../..')) {
        throw Object.assign(new Error('denied'), { code: 'EACCES' });
      }
      return readdir(dir, ...args);
    };
    require('node:module').syncBuiltinESMExports();
  `);
  const { status, output } = launch(['--require', preload], 'doctor', '--full', '--offline', '--inventory', inventory);
  assert.equal(status, 1);
  assert.match(output, /core unverified/);
  assert.match(output, /EACCES/);
  assert.match(output, /pstack checkout absent/);
  assert.match(output, /editor: .*unverified.*ship/);
  assert.match(output, /editor: missing land/);
  assert.match(output, /editor: model unavailable builder/);
  assert.doesNotMatch(output, /at async |stale copy|missing ship/);
});
