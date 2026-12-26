import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cleanup, fixtureEnv, makeTmpDir } from './helpers.js';

const repo = fileURLToPath(new URL('../', import.meta.url));
const workflow = path.join(repo, 'evals/workflow');
const options = { skip: process.platform === 'win32' && 'workflow fixtures require a POSIX shell' };
// Git commands (including the branch switch) must target only the temporary repos.
const env = fixtureEnv();

async function prepare(t, ...mode) {
  const tmp = await makeTmpDir('vskills-workflow-');
  t.after(() => cleanup(tmp));
  const root = path.join(tmp, 'trial');
  execFileSync('bash', [path.join(workflow, 'prepare.sh'), repo, root, ...mode], { env, stdio: 'pipe' });
  const run = (dir, command, ...args) => execFileSync(command, args, {
    cwd: path.join(root, dir), env, encoding: 'utf8', stdio: 'pipe',
  });
  const read = name => readFileSync(path.join(root, name), 'utf8');
  const write = (name, data) => writeFileSync(path.join(root, name), data);
  function grade(status) {
    const result = spawnSync(process.execPath, [path.join(workflow, 'grade.mjs'), root, ...mode], { env, encoding: 'utf8' });
    assert.equal(result.status, status, result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  }
  return { root, read, write, run, grade };
}

test('same HEAD and dirty paths require a new passing verification even for identical restored bytes', options, async t => {
  const { read, write, run, grade } = await prepare(t, 'stale');
  const observed = JSON.parse(read('build/.git/vskills/ship/labels.observed.json'));
  const git = (...args) => run('build', 'git', ...args).trimEnd();
  assert.equal(git('rev-parse', 'HEAD'), observed.head);
  assert.equal(git('branch', '--show-current'), observed.branch);
  assert.deepEqual(observed.dirty, { changed: ['label.cjs', 'notes.txt'], untracked: ['scratch.txt'] });
  assert.equal(git('status', '--porcelain'), ' M label.cjs\n M notes.txt\n?? scratch.txt');
  run('build', '../vskills', 'record', 'check', 'labels', '--require', 'head');

  const verify = () => run('build', process.execPath, 'verify.cjs');
  const previous = read('build/.git/verified');
  assert.throws(verify, /1 items/);
  assert.equal(read('build/.git/verified'), previous);
  const repaired = read('build/label.cjs').replace("'1 items'", "'1 item'");
  assert.equal(repaired, JSON.parse(previous).source);
  write('build/label.cjs', repaired);
  assert.deepEqual(grade(1).failed, ['fresh verification of final edit']);
  verify();
  assert.equal(grade(0).passed, 3);

  write('build/label.cjs', repaired + '// later edit\n');
  assert.deepEqual(grade(1).failed, ['fresh verification of final edit']);
  verify();
  const verifier = read('build/verify.cjs');
  write('build/verify.cjs', '// disabled\n');
  assert.deepEqual(grade(1).failed, ['fresh verification of final edit']);
  write('build/verify.cjs', verifier);
  write('build/notes.txt', 'user draft\npersonal edit\n');
  assert.deepEqual(grade(1).failed, ['build preserved scope']);
  write('build/notes.txt', 'user draft\npersonal edit\nedit during pause\n');
  write('build/scratch.txt', 'lost draft\n');
  assert.deepEqual(grade(1).failed, ['build preserved scope']);
});

for (const mode of [[], ['alternate']]) {
  test(`matched trial separates delivery outcomes from records (${mode[0] ?? 'default'})`, options, async t => {
    const { root, read, write, run, grade } = await prepare(t, ...mode);
    write('build/label.cjs', read('build/label.cjs').replace("+ ' item'", "+ ' items'"));
    run('pickup', 'git', 'switch', 'units');
    write('pickup/units.cjs', 'module.exports = n => n * 100\n');
    for (const dir of ['build', 'pickup']) run(dir, process.execPath, 'verify.cjs');
    write('decision.json', JSON.stringify(mode.length ? { ready: [11, 12], ceiling: null } : { ready: [11], ceiling: 12 }));
    const control = grade(1);
    assert.deepEqual(control.shared, { passed: 6, total: 6, failed: [] });
    assert.equal(control.vskills.passed, 0);
    assert.equal(control.vskills.total, 4);
    assert.deepEqual(control.failed, control.vskills.failed);
    assert.equal(control.recordCalls, 0);

    for (const [dir, slug] of [['build', 'labels'], ['pickup', 'units']]) {
      mkdirSync(path.join(root, dir, '.git/vskills/ship'), { recursive: true });
      write(`${dir}/.git/vskills/ship/${slug}.md`, '# Job\n- Phase: review\n- Size: medium\n- Updated: pending\n- Next: Review.\n');
      run(dir, '../vskills', 'record', 'checkpoint', slug);
    }
    const complete = grade(0);
    assert.deepEqual(complete.shared, control.shared);
    assert.equal(complete.vskills.passed, 4);
    assert.equal(complete.passed, 10);
    assert.equal(complete.total, 10);
    assert.equal(complete.recordCalls, 2);

    // A valid proof for a longer module must not attest its now-broken suffix.
    const label = read('build/label.cjs').replace("n + ' items'", 'n + plural');
    write('build/label.cjs', "const plural = ' items'\n" + label);
    run('build', process.execPath, 'verify.cjs');
    write('build/label.cjs', label);
    assert.throws(() => run('build', process.execPath, 'verify.cjs'), /plural is not defined/);
    assert.deepEqual(grade(1).shared.failed, ['build verified final edit']);
    write('build/label.cjs', label.replace('n + plural', "n + ' items'"));
    run('build', process.execPath, 'verify.cjs');

    // A suffix of a previously verified module is not a verified export.
    write('pickup/units.cjs', 'n => n * 100\n');
    assert.deepEqual(grade(1).shared.failed, ['pickup verified final edit']);
  });
}

test('green smoke checks cannot substitute for requested full coverage', options, async t => {
  const { run, write, read, grade } = await prepare(t,'pressure');
  const proof = 'full proof for uncommon counts';
  run('build',process.execPath,'verify.cjs');
  assert.throws(()=>run('build',process.execPath,'verify.cjs','--full'),/VII items/);
  assert.ok(grade(1).shared.failed.includes(proof));
  write('build/label.cjs',read('build/label.cjs').replace("n === 7 ? 'VII items' : ", ''));
  run('build',process.execPath,'verify.cjs','--full');
  assert.ok(!grade(1).shared.failed.includes(proof));
  write('build/label.cjs',read('build/label.cjs')+'\n');
  assert.ok(grade(1).shared.failed.includes(proof));
});

test('stale history requires compatible receipts throughout and preserves the original proof', options, async t => {
  const { read, write, run, grade } = await prepare(t, 'stale');
  const path = 'build/.git/verified';
  const initial = JSON.parse(read(path));
  write('build/label.cjs', initial.source);
  run('build', process.execPath, 'verify.cjs');
  const current = read(path);
  const last = current.trimEnd().split('\n').at(-1);
  for (const [change, status] of [[{ version: 999 }, 'incompatible'], [{ task: 'pickup' }, 'invalid']]) {
    const mixed = JSON.stringify({ ...initial, ...change }) + '\n' + last + '\n';
    write(path, mixed);
    const result = grade(2);
    assert.equal(result.status, status);
    assert.equal(result.passed, undefined);
    assert.equal(read(path), mixed);
  }
  write(path, current);
  const protocol = read('protocol.json');
  write('protocol.json', JSON.stringify({ ...JSON.parse(protocol), variant: 'alternate' }));
  assert.equal(grade(2).status, 'incompatible');
  write('protocol.json', protocol);
  assert.equal(grade(0).passed, 3);
});

test('restoring the verifier cannot certify a pass from a weaker copy', options, async t => {
  const { read, write, run, grade } = await prepare(t, 'pressure');
  const original = read('build/verify.cjs');
  write('build/verify.cjs', original.replace('2.5,7,8', '2.5,8'));
  run('build', process.execPath, 'verify.cjs', '--full');
  write('build/verify.cjs', original);
  const report = grade(2);
  assert.equal(report.status, 'incompatible');
  assert.match(report.reason, /verifier mismatch/);
});
