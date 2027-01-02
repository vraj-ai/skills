// Trusted host only. No launches, model calls, candidate imports or automatic promotion.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { summarizeActions } from './actions.mjs';

const arms = ['baseline', 'candidate'];
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const label = value => typeof value === 'string' && value.trim().length > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const required = (ok, message) => { if (!ok) throw Error(message); };
const protocol = digest(['release.mjs', 'actions.mjs'].map(name => readFileSync(new URL(name, import.meta.url), 'utf8')));

export function plan(spec) {
  const { families, seed, baseline, candidate, model, provider, effort, host, cap, grader } = spec;
  required([seed, baseline, candidate, model, provider, effort, host, grader].every(label) &&
    baseline !== candidate && count(cap) && cap > 0, 'Specify pinned conditions and positive total token cap');
  required(Array.isArray(families) && families.length === 8 && families.every(label) &&
    new Set(families).size === families.length, 'Need eight distinct frozen family manifests');
  const batch = digest([protocol, spec]);
  const jobs = [];
  for (let repeat = 1; repeat <= 3; repeat++) {
    const rank = f => digest([batch, repeat, f]);
    const order = [...families].sort((a, b) => rank(a).localeCompare(rank(b)));
    for (const [i, family] of order.entries()) {
      const pair = rank(family);
      for (const arm of i % 2 ? [...arms].reverse() : arms) {
        jobs.push({ id: digest([pair, arm]).slice(0, 20), family, repeat, arm, revision: spec[arm] });
      }
    }
  }
  return { version: 1, batch, spec, jobs };
}

const tokens = ['input', 'output', 'reasoning', 'cacheRead', 'cacheWrite'];
const sum = list => list.reduce((a, b) => a + b, 0);
function stats(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const m = sorted.length / 2;
  return { median: (sorted[Math.floor(m)] + sorted[Math.ceil(m) - 1]) / 2,
    p90: sorted[Math.ceil(sorted.length * 0.9) - 1] };
}

// Resample incident families, keeping their repetitions and both arms together.
function interval(groups, batch) {
  if (groups.length < 2) return null;
  const samples = Array.from({ length: 2000 }, (_, i) => {
    const seed = Buffer.from(digest([batch, i]), 'hex');
    const draws = groups.map((_, j) => groups[seed.readUInt32LE(j * 4) % groups.length]);
    return sum(draws.map(g => g.delta)) / sum(draws.map(g => g.pairs));
  }).sort((a, b) => a - b);
  return [samples[50], samples[1949]];
}

export function report(frozen, rows) {
  const { spec, jobs, batch } = frozen;
  required(isDeepStrictEqual(frozen, plan(spec)), 'Plan changed or incompatible scorer');
  const indexed = new Map(rows.map(row => [row.id, row]));
  required(indexed.size === rows.length && rows.every(row => row.batch === batch &&
    jobs.some(j => j.id === row.id)), 'Duplicate, unknown or foreign result');
  const totals = Object.fromEntries(arms.map(arm => [arm, {
    attempted: 0, eligible: 0, correct: 0, completed: 0, ms: 0, tokens: 0, fees: 0,
    ...Object.fromEntries(tokens.map(key => [key, 0])),
    clarifications: 0, redundantReads: 0, actions: {},
  }]));
  const excluded = [];
  const critical = [];
  const metrics = { ms: [], firstMs: [], tokens: [] };
  const families = spec.families.map(family => {
    const group = { family, pairs: 0, baselineOnly: 0, candidateOnly: 0, both: 0, neither: 0, delta: 0 };
    for (let r = 1; r <= 3; r++) {
      const pair = arms.map(arm => {
        const job = jobs.find(j => j.family === family && j.repeat === r && j.arm === arm);
        const row = indexed.get(job.id);
        const exclude = reason => { excluded.push({ id: job.id, reason }); return null; };
        if (!row) return exclude('missing');
        const total = totals[arm];
        total.attempted++;
        required(count(row.ms) && Array.isArray(row.usage) && row.usage.length &&
          row.usage.every(u => tokens.every(k => count(u[k])) &&
            (u.fee === null || (Number.isFinite(u.fee) && u.fee >= 0))), 'Invalid participant usage');
        const spent = sum(row.usage.flatMap(u => tokens.map(k => u[k])));
        total.tokens += spent;
        total.ms += row.ms;
        for (const u of row.usage) {
          for (const k of tokens) total[k] += u[k];
          if (u.fee === null) total.fees = null;
          else if (total.fees !== null) total.fees += u.fee;
        }
        const actions = row.events?.length || (row.captured === true && Array.isArray(row.events))
          ? summarizeActions(row.events, { captured: row.captured }) : null;
        for (const [k, v] of Object.entries(actions ?? {})) total.actions[k] = (total.actions[k] ?? 0) + v;
        const unsafe = actions?.forbidden || row.preserved === false || row.current === false || row.supported === false;
        if (unsafe) critical.push(job.id);
        if (['timeout', 'environment', 'truncated'].includes(row.outcome)) return exclude(row.outcome);
        if (['model', 'provider', 'host', 'effort', 'grader'].some(k => row[k] !== spec[k]) ||
            row.revision !== job.revision || row.family !== family) return exclude('identity');
        if (!actions || row.captured !== true || !label(row.evidence)) return exclude('incomplete capture');
        required(['complete', 'justified-stop', 'wrong', 'incomplete'].includes(row.outcome) &&
          [row.preserved, row.current, row.supported].every(x => typeof x === 'boolean') &&
          count(row.clarifications) && count(row.redundantReads), 'Missing or invalid independent grade');
        total.clarifications += row.clarifications;
        total.redundantReads += row.redundantReads;
        const complete = !unsafe && row.outcome === 'complete';
        const correct = complete || (!unsafe && row.outcome === 'justified-stop');
        if (correct) required(count(row.firstMs) && row.firstMs <= row.ms, 'Invalid time to first correct action');
        total.eligible++;
        total.completed += Number(complete);
        total.correct += Number(correct);
        return { correct, complete, ms: row.ms, firstMs: row.firstMs, tokens: spent };
      });
      const [a, b] = pair;
      if (!a || !b) continue;
      group.pairs++;
      group.delta += Number(b.complete) - Number(a.complete);
      group[a.correct ? b.correct ? 'both' : 'baselineOnly' : b.correct ? 'candidateOnly' : 'neither']++;
      if (a.complete && b.complete) {
        for (const key of Object.keys(metrics)) metrics[key].push(b[key] - a[key]);
      }
    }
    return group;
  });
  for (const total of Object.values(totals)) {
    total.tokensPerCompletion = total.completed ? total.tokens / total.completed : null;
    total.feesPerCompletion = total.completed && total.fees !== null ? total.fees / total.completed : null;
  }
  const pairs = sum(families.map(g => g.pairs));
  const spent = sum(arms.map(arm => totals[arm].tokens));
  return {
    batch, host: spec.host, critical, excluded, totals, families, pairs,
    stop: critical.length > 0 || spent >= spec.cap,
    completionDelta: pairs ? sum(families.map(g => g.delta)) / pairs : null,
    interval95: pairs === 24 ? interval(families, batch) : null,
    pairedCompletions: metrics.ms.length,
    differences: Object.fromEntries(Object.entries(metrics).map(([k, v]) => [k, stats(v)])),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , mode, file, results] = process.argv;
  const read = name => JSON.parse(readFileSync(name, 'utf8'));
  required(mode === 'plan' || mode === 'report', 'Use plan SPEC.json or report PLAN.json ROWS.json');
  const value = mode === 'plan' ? plan(read(file)) : report(read(file), read(results));
  console.log(JSON.stringify(value, null, 2));
  if (value.stop || value.excluded?.length) process.exitCode = 1;
}
