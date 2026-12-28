import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../standalone/burn-limits/scripts/window.mjs', import.meta.url));
function run(opts, ...extra) {
  const args = Object.entries({ reset: new Date(Date.now() + 45 * 60000).toISOString(),
    remaining: 46, slots: 4, jobs: 5, minutes: 15, ...opts }).flatMap(([k,v]) => ['--'+k, String(v)]);
  return spawnSync(process.execPath, [cli, ...args, ...extra], {encoding:'utf8'});
}
function workers(opts) {
  const r = run(opts);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout).maxChildren;
}
test('one wave respects measured cost, reserve, work, free slots and unknown cost', () => {
  assert.equal(workers({cost: 10}), 2);
  assert.equal(workers({cost: 2}), 4);
  assert.equal(workers({cost: 2, jobs: 2}), 2);
  assert.equal(workers({}), 1);
  assert.equal(workers({slots: 0}), 0);
  assert.equal(workers({remaining: 20}), 0);
  assert.equal(workers({cost: 3, reserve: 45}), 0);
});
test('review capacity comes out of slots and quota, not ready jobs', () => {
  assert.equal(workers({cost: 2, slots: 3, jobs: 2, review: 1}), 2);
  assert.equal(workers({cost: 2, slots: 3, jobs: 5, review: 1}), 2);
  assert.equal(workers({cost: 10, jobs: 2, review: 1}), 1);
  assert.equal(workers({cost: 2, slots: 1, review: 1}), 0);
  assert.equal(workers({review: 1}), 0);
  assert.equal(workers({cost: 2, slots: 1, review: 2}), 0);
});
test('a spent window or insufficient time through verification blocks extra work', () => {
  assert.equal(workers({minutes: 46}), 0);
  assert.equal(workers({reset:'2000-02-01T20:00:00+08:00'}), 0);
});
test('ambiguous inputs, impossible dates and conflicting flags fail closed', () => {
  for (const opts of [{reset:'2030-02-30T01:00:00Z'}, {reset:'2030-01-01T20:00'},
    {cost:0}, {cost:'NaN'}, {remaining:101}, {slots:1.5}, {reserve:-1}, {review:-1}, {review:0.5}, {minutes:0}, {jobs:''}]) {
    assert.notEqual(run(opts).status, 0);
  }
  assert.notEqual(run({}, '--reserve', '20', '--reserve', '0').status, 0);
  assert.notEqual(run({}, '--invalid', '0').status, 0);
});
