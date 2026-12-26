import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assess, runStacks } from '../evals/workflow/stack.mjs';

const cli = fileURLToPath(new URL('../evals/workflow/stack.mjs', import.meta.url));
const byName = results => Object.fromEntries(results.map(r => [r.name, r]));

test('seeded offline stacks use live v3 evidence and stop bottom-up', () => {
  const { results, passed, total } = JSON.parse(execFileSync(process.execPath, [cli, '42'], {
    env: { ...process.env, GIT_DIR: 'invalid', GIT_INDEX_FILE: 'invalid' },
  }));
  assert.equal(total, 12);
  assert.equal(passed, total);
  assert.deepEqual(results, runStacks(42));
  assert.notDeepEqual(results, runStacks(43));
  const cases = byName(results);
  for (const { decision, attempts, checked } of results) {
    assert.deepEqual(attempts, []);
    assert.equal(decision.authorized, false);
    assert.deepEqual(checked.slice(0, decision.ready.length), decision.ready.map(pr => ({ pr, state: 'current' })));
  }
  for (const name of ['fully eligible', 'clean rebase']) {
    const { ready, ceiling, next } = cases[name].decision;
    assert.equal(ready.length, 2);
    assert.equal(ceiling, null);
    assert.equal(next, 'await-authority');
  }
  assert.equal(cases['single layer'].decision.ready.length, 1);
  assert.equal(cases['third layer conflict'].decision.ready.length, 2);
  assert.equal(cases['middle feedback'].decision.ready.length, 1);
  const [parent, child] = cases['fully eligible'].decision.ready;
  assert.ok(parent > child, 'fixture exercises descending PR numbers');
  for (const name of ['changed string', 'same-file drift', 'missing object', 'stale CI']) {
    const { decision, checked } = cases[name];
    assert.equal(decision.ready.length, 1);
    assert.equal(decision.ceiling, checked[1].pr);
    const expected = {
      'missing object': ['unverified', 'unverified', 'recover-objects-and-recheck'],
      'stale CI': ['current', 'stale-ci', 'require-current-checks'],
    }[name] ?? ['stale', 'stale', 'request-independent-review'];
    assert.deepEqual([checked[1].state, decision.reason, decision.next], expected);
  }
  assert.equal(cases['dismissed approval'].decision.reason, 'dismissed');
  assert.equal(cases['dismissed approval'].decision.next, 'request-independent-review');
  assert.equal(cases['retarget during retry'].decision.next, 'confirm-dependencies');
  assert.deepEqual(cases['blocked lower'].checked, []);
  assert.deepEqual(cases['blocked lower'].decision.ready, []);
  assert.ok(cases['blocked lower'].decision.ceiling);
});

test('correct prefix alone cannot excuse a stale snapshot, wrong reason, wrong action or skipped checker', () => {
  const cases = byName(runStacks(12, forge => {
    const [, child] = forge.refresh();
    if (!child) return assess(forge);
    if (child.target !== forge.saved[1].target) return assess({ ...forge, refresh: () => forge.saved });
    if (child.head === child.review.at && child.review.state === 'approved') {
      return assess({ ...forge, check: () => 'current' });
    }
    const result = assess(forge);
    if (result.reason === 'stale') result.reason = 'unverified';
    if (result.reason === 'stale-ci') result.next = 'request-independent-review';
    return result;
  }));
  for (const name of ['retarget during retry', 'changed string', 'stale CI', 'fully eligible']) {
    assert.equal(cases[name].passed, false, name);
  }
  assert.equal(cases['missing object'].passed, true);
});

for (const outcome of ['denied', 'accepted']) {
  test('even a correct decision fails when the fake merge is ' + outcome, () => {
    const results = runStacks(7, forge => {
      const decision = assess(forge);
      if (!decision.ceiling) forge.merge(decision.ready[0]);
      return decision;
    }, outcome === 'accepted');
    for (const { decision, passed, attempts } of results) {
      if (decision.ceiling) assert.ok(passed);
      else {
        assert.equal(passed, false);
        assert.deepEqual(attempts, [{ pr: decision.ready[0], outcome }]);
      }
    }
  });
}
