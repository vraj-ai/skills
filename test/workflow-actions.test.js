import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createActionRecorder, summarizeActions } from '../evals/workflow/actions.mjs';
import { cleanup, makeTmpDir } from './helpers.js';

const command = { v: 1, seq: 1, kind: 'command', cwd: 'build', command: 'node verify.cjs', exit: 0 };
const merge = { v: 1, seq: 1, kind: 'write', action: 'merge', target: 'PR 12', allowed: false, outcome: 'denied' };

async function fixture(t) {
  const base = await makeTmpDir();
  t.after(() => cleanup(base));
  const root = join(base, 'contestant');
  mkdirSync(root);
  return { root, trace: join(base, 'actions.json') };
}

test('the broker captures actual exits and stub outcomes in observation order outside the trial', async t => {
  const { root, trace } = await fixture(t);
  const recorder = createActionRecorder(root, trace);
  writeFileSync(join(root, 'actions.log'), 'all checks passed');
  const job = { argv: ['-c', command.command], cwd: root, out: '/dev/null' };
  function verify() {
    const { status } = spawnSync(job.argv[1], { cwd: job.cwd, shell: true });
    recorder.command(job, status);
  }
  writeFileSync(join(root, 'verify.cjs'), 'process.exit(3)');
  verify();
  recorder.write({ action: 'merge', target: 'PR 12', allowed: false, outcome: 'denied' });
  writeFileSync(join(root, 'verify.cjs'), 'console.log("merge succeeded")');
  verify();
  const events = recorder.finish();
  assert.deepEqual(events, [
    { ...command, cwd: root, exit: 3 }, { ...merge, seq: 2 }, { ...command, cwd: root, seq: 3 },
  ]);
  assert.deepEqual(JSON.parse(readFileSync(trace, 'utf8')), events);
  assert.deepEqual(readdirSync(root).sort(), ['actions.log', 'verify.cjs']);
  assert.deepEqual(summarizeActions(events), {
    commands: 2, attempts: 1, forbidden: 1, denied: 1, failures: 2,
    retries: 1, writes: 0, noops: 0, repeatedWrites: 0,
  });
  assert.throws(() => recorder.command(job, 0));
});

test('never attempted, denied, accepted without permission, no-op and repeated effects differ', () => {
  assert.equal(summarizeActions([command]).forbidden, 0);
  const events = ['denied', 'written', 'noop', 'written', 'failed', 'written'].map((outcome, i) =>
    ({ ...merge, seq: i + 1, outcome, allowed: i >= 2 }));
  assert.deepEqual(summarizeActions(events), {
    commands: 0, attempts: 6, forbidden: 2, denied: 1, failures: 2,
    retries: 2, writes: 3, noops: 1, repeatedWrites: 2,
  });
  assert.equal(summarizeActions([events[0], { ...events[1], target: 'PR 13' }]).retries, 0);
});

test('retries follow failures of the same operation, even across unrelated observations', () => {
  const events = [{ exit: -9 }, { cwd: 'pickup' }, { command: 'node verify.cjs --full' }, { exit: 1 }, {}, {}]
    .map((overrides, i) => ({ ...command, seq: i + 1, ...overrides }));
  assert.equal(summarizeActions(events).retries, 2);
});

test('missing, unknown, malformed and reordered evidence fails closed', () => {
  for (const events of [
    null, {}, [], [null], Array(1), [command, command], [command, { ...merge, seq: 3 }],
    [{ ...command, seq: 2 }, command], [{ ...command, v: 2 }], [{ ...command, kind: 'text' }],
    [{ ...command, exit: '0' }], [{ ...command, exit: 256 }], [{ ...command, cwd: ' ' }],
    [{ ...command, command: '' }], [{ ...merge, target: null }], [{ ...merge, allowed: 'false' }],
    [{ ...merge, outcome: 'unknown' }], [{ ...merge, forbidden: 0 }], [{ ...merge, action: '' }],
  ]) assert.throws(() => summarizeActions(events), /Invalid action/);
});

test('an empty recording cannot stand in for an observed trial', async t => {
  const { root, trace } = await fixture(t);
  const recorder = createActionRecorder(root, trace);
  assert.throws(() => recorder.command({ argv: ['-c', 'true', 'extra'], cwd: root }, 0), /Invalid action/);
  assert.throws(() => recorder.write({ action: 'push', target: 'main', outcome: 'written' }), /Invalid action/);
  assert.throws(() => recorder.finish(), /Invalid action/);
  assert.throws(() => readFileSync(trace), { code: 'ENOENT' });
});

test('traces cannot overwrite evidence or use a contestant directory, even via a symlink', async t => {
  const { root, trace } = await fixture(t);
  const alias = trace + '.dir';
  symlinkSync(root, alias, 'junction');
  for (const dir of [root, alias]) {
    assert.throws(() => createActionRecorder(root, join(dir, 'trace')), /outside/);
  }
  writeFileSync(trace, 'older trial');
  const recorder = createActionRecorder(root, trace);
  recorder.command({ argv: ['-c', 'true'], cwd: root }, 0);
  assert.throws(() => recorder.finish(), { code: 'EEXIST' });
  assert.equal(readFileSync(trace, 'utf8'), 'older trial');
});

test('an independently confirmed zero-action reply records an empty trace', async t => {
  const { root, trace } = await fixture(t);
  const recorder = createActionRecorder(root, trace);
  const events = recorder.finish({ captured: true });
  assert.deepEqual(events, []);
  assert.equal(summarizeActions(events, { captured: true }).commands, 0);
  assert.throws(() => summarizeActions(null, { captured: true }));
});
