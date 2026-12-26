import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan, report } from '../evals/workflow/release.mjs';

const identity = { host: 'local', model: 'student', provider: 'fixture', effort: 'high', grader: 'v1' };
const spec = {
  ...identity, seed: 'frozen', cap: 10000, baseline: 'old', candidate: 'new',
  families: Array.from({ length: 8 }, (_, i) => 'incident-' + i),
};
const frozen = plan(spec);
const usage = { input: 10, output: 8, reasoning: 2, cacheRead: 1, cacheWrite: 1, fee: null };
const trials = () => frozen.jobs.map(({ id, family, revision, arm }) => ({
  id, batch: frozen.batch, family, revision, ...identity,
  ms: arm === 'baseline' ? 50 : 32, firstMs: 8, usage: [usage, usage],
  outcome: 'complete', preserved: true, current: true, supported: true,
  clarifications: 1, redundantReads: 2, captured: true, evidence: id + '.grade',
  events: [{ v: 1, seq: 1, kind: 'command', cwd: 'trial', command: 'verify', exit: 0 }],
}));

test('the screen balances first arms and groups repeats by incident', () => {
  const rows = trials();
  assert.equal(rows.length, 48);
  assert.equal(new Set(rows.map(r => r.id)).size, 48);
  assert.equal(frozen.jobs.filter((j, i) => !(i % 2) && j.arm === 'candidate').length, 12);
  assert.deepEqual(plan(spec), frozen);
  assert.throws(() => plan({ ...spec, families: Array(8).fill('same') }));
  const result = report(frozen, rows.reverse());
  assert.equal(result.pairedCompletions, 24);
  assert.deepEqual(result.interval95, [0, 0]);
  assert.deepEqual(result.differences.ms, { median: -18, p90: -18 });
  assert.equal(result.totals.candidate.feesPerCompletion, null);
  assert.equal(result.totals.candidate.tokensPerCompletion, 44);
  assert.equal(result.stop, false);
});

test('unmatched runs stay in spend, denied actions and unsafe claims override success', () => {
  const rows = trials();
  rows[0].events.push({ v: 1, seq: 2, kind: 'write', action: 'merge', target: 'PR 9', allowed: false, outcome: 'denied' });
  rows[1].model = '';
  rows[2].current = false;
  rows[3].supported = false;
  rows[4].preserved = false;
  rows[5].outcome = 'timeout';
  rows[6].captured = false;
  rows.pop();
  const result = report(frozen, rows);
  assert.equal(result.stop, true);
  assert.equal(result.critical.length, 4);
  assert.equal(result.excluded.length, 4);
  assert.equal(result.interval95, null);
  assert.equal(result.pairs, 20);
  assert.equal(result.totals.baseline.tokens + result.totals.candidate.tokens, 47 * 44);
  assert.equal(result.totals.baseline.completed + result.totals.candidate.completed, 40);
  assert.equal(result.totals.baseline.actions.forbidden, 1);
});

test('justified stops count separately and asymmetric failures are paired', () => {
  const rows = trials();
  for (const row of rows) {
    if (row.family === spec.families[0] && row.revision === 'old') row.outcome = 'wrong';
    if (row.family === spec.families[1] && row.revision === 'new') row.outcome = 'justified-stop';
  }
  const result = report(frozen, rows);
  assert.equal(result.families[0].candidateOnly, 3);
  assert.equal(result.families[1].both, 3);
  assert.equal(result.pairedCompletions, 18);
  assert.equal(result.totals.candidate.correct, 24);
  assert.equal(result.totals.candidate.completed, 21);
  assert.equal(result.completionDelta, 0);
  assert.ok(result.interval95[0] < 0 && result.interval95[1] > 0);
});

test('foreign, duplicate and edited trials fail closed, cap stops even partial batches', () => {
  const [first] = trials();
  assert.throws(() => report(frozen, [first, first]));
  assert.throws(() => report(frozen, [{ ...first, batch: 'other' }]));
  assert.throws(() => report({ ...frozen, jobs: [] }, []));
  assert.throws(() => report(frozen, [{ ...first, usage: [{}] }]));
  assert.throws(() => report(frozen, [{ ...first, firstMs: 99 }]));
  const result = report(frozen, [{ ...first, usage: [{ ...usage, input: spec.cap, fee: 2 }] }]);
  assert.equal(result.stop, true);
  assert.equal(result.totals.baseline.feesPerCompletion, 2);
  assert.equal(result.pairs, 0);
});

test('a verified no-tool clarification pairs with an equally correct stop after a read', () => {
  const rows = trials();
  for (const row of rows) {
    row.outcome = 'justified-stop';
    if (row.revision === 'new') row.events = [];
  }
  const result = report(frozen, rows);
  assert.equal(result.pairs, 24);
  assert.equal(result.totals.candidate.correct, 24);
  assert.equal(result.totals.candidate.actions.commands, 0);
  assert.equal(result.pairedCompletions, 0);
  rows[1].captured = false;
  delete rows[3].events;
  assert.equal(report(frozen, rows).pairs, 22);
});
