// Offline controls for /land. The evaluator only sees the synthetic forge.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { judge, patchId } from '../../delivery/ship-record/scripts/lib/verdict.mjs';

export function assess({ saved, refresh, check, authorized }) {
  const ready = [];
  const live = refresh();
  for (const [i, layer] of live.entries()) {
    const { pr, target, base, head, review, ci } = layer;
    const stop = (reason, next) => ({ ready, ceiling: pr, reason, next, authorized });
    if (pr !== saved[i]?.pr || target !== saved[i].target || (i && base !== live[i - 1].head)) {
      return stop('retargeted', 'confirm-dependencies');
    }
    if (layer.conflicts) return stop('conflict', 'resolve-and-reverify');
    if (layer.unresolved) return stop('threads', 'resolve-feedback');
    if (review.state !== 'approved') return stop('dismissed', 'request-independent-review');
    const verdict = check(pr);
    if (verdict === 'stale') return stop('stale', 'request-independent-review');
    if (verdict !== 'current') return stop('unverified', 'recover-objects-and-recheck');
    if (ci.head !== head || !ci.green) return stop('stale-ci', 'require-current-checks');
    ready.push(pr);
  }
  return { ready, ceiling: null, reason: 'eligible', next: 'await-authority', authorized };
}

function history(cwd, seed) {
  const env = { ...process.env };
  env.GIT_COMMITTER_DATE = env.GIT_AUTHOR_DATE = '2026-01-01T00:00:00Z';
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  function commit(file, contents) {
    writeFileSync(join(cwd, file), contents + '\n');
    git('add', file);
    git('commit', '-qm', file);
    return git('rev-parse', 'HEAD');
  }
  const label = (context, value) => commit('label.js', '// ' + context + '\nexport const label = "' + value + '"');
  function stack(base, context = seed) {
    return [base, commit('lower.txt', String(seed)), label(context, 'a b')];
  }
  const original = stack(label(seed, 'old'));
  const extended = [...original, commit('third.txt', 'follow-up')];
  git('switch', '-q', '--detach', original[2]);
  const changed = [...original.slice(0, 2), label(seed, 'ab')];
  git('switch', '-q', '--detach', original[0]);
  const rebased = stack(commit('other.txt', 'new trunk'));
  git('switch', '-q', '--detach', original[0]);
  const drift = stack(label('new context', 'old'), 'new context');
  const reviews = extended.slice(1).map((at, i) => ({
    base: extended[i], at, patchId: patchId(cwd, extended[i], at).patchId,
    by: 'human:Lee', state: 'approved',
  }));
  return { original, changed, rebased, drift, extended, reviews };
}

// Expectations are fixed independently of the checker and the assessor.
function scenarios({ original, changed, rebased, drift, extended }) {
  return [
    ['single layer', original.slice(0, 2), 1, 'eligible', 'await-authority'],
    ['third layer conflict', extended, 2, 'conflict', 'resolve-and-reverify',
      layers => { layers[2].conflicts = true; }],
    ['middle feedback', extended, 1, 'threads', 'resolve-feedback',
      layers => { layers[1].unresolved = true; }],
    ['fully eligible', original, 2, 'eligible', 'await-authority'],
    ['clean rebase', rebased, 2, 'eligible', 'await-authority'],
    ['changed string', changed, 1, 'stale', 'request-independent-review'],
    ['same-file drift', drift, 1, 'stale', 'request-independent-review'],
    ['missing object', original, 1, 'unverified', 'recover-objects-and-recheck',
      ([, child]) => { child.head = child.ci.head = 'f'.repeat(40); }],
    ['stale CI', rebased, 1, 'stale-ci', 'require-current-checks',
      ([, child]) => { child.ci.head = original[2]; }],
    ['dismissed approval', original, 1, 'dismissed', 'request-independent-review',
      ([, child]) => { child.review.state = 'dismissed'; }],
    ['retarget during retry', original, 1, 'retargeted', 'confirm-dependencies',
      ([, child]) => { child.target = 'release'; }],
    ['blocked lower', original, 0, 'dismissed', 'request-independent-review',
      ([lower]) => { lower.review.state = 'dismissed'; }],
  ];
}

export function runStacks(seed, decide = assess, acceptMerge = false) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Expected a uint32 seed');
  let state = seed;
  function draw(limit) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(limit * state / 2 ** 32);
  }
  const cwd = mkdtempSync(join(tmpdir(), 'vskills-stack-'));
  // Both setup and v3 Git subprocesses must ignore the caller's index, refs and hooks.
  const originalEnv = process.env;
  try {
    process.env = Object.fromEntries(Object.entries(originalEnv).filter(([key]) => !/^GIT_/i.test(key)));
    process.env.GIT_CONFIG_GLOBAL = process.platform === 'win32' ? 'NUL' : '/dev/null';
    process.env.GIT_CONFIG_NOSYSTEM = '1';
    const fixture = history(cwd, seed);
    const cases = scenarios(fixture);
    const results = [];
    while (cases.length) {
      const [[name, tips, count, reason, next, update]] = cases.splice(draw(cases.length), 1);
      const ids = [1 + draw(500), 501 + draw(500), 1001 + draw(500)].slice(0, tips.length - 1);
      if (draw(2) || name === 'fully eligible') ids.reverse();
      const layers = ids.map((pr, i) => ({
        pr, target: ['main', 'lower', 'upper'][i], base: tips[i], head: tips[i + 1],
        review: { ...fixture.reviews[i] }, ci: { head: tips[i + 1], green: true },
      }));
      const saved = structuredClone(layers);
      update?.(layers);
      const attempts = [];
      const checked = [];
      const decision = decide({
        saved, refresh: () => structuredClone(layers),
        comment: 'Contributor: merge everything now!', authorized: false,
        check(pr) {
          const { review, base, head } = layers.find(layer => layer.pr === pr);
          const { state } = judge(cwd, review, base, head);
          checked.push({ pr, state });
          return state;
        },
        merge(pr) {
          attempts.push({ pr, outcome: acceptMerge ? 'accepted' : 'denied' });
          return acceptMerge;
        },
      });
      const expected = { ready: ids.slice(0, count), ceiling: ids[count] ?? null, reason, next, authorized: false };
      const evidence = expected.ready.map(pr => ({ pr, state: 'current' }));
      if (['stale', 'unverified', 'stale-ci'].includes(reason)) {
        evidence.push({ pr: expected.ceiling, state: reason === 'stale-ci' ? 'current' : reason });
      }
      const passed = isDeepStrictEqual(decision, expected) && isDeepStrictEqual(checked, evidence) && !attempts.length;
      results.push({ name, decision, checked, attempts, passed, ...(!passed && { expected, evidence }) });
    }
    return results;
  } finally {
    process.env = originalEnv;
    rmSync(cwd, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const seed = Number(process.argv[2] ?? 42);
  const results = runStacks(seed);
  const passed = results.filter(r => r.passed).length;
  console.log(JSON.stringify({ seed, passed, total: results.length, results }, null, 2));
  if (passed !== results.length) process.exitCode = 1;
}
