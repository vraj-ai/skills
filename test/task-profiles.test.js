import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planProfile, runProfile } from '../src/commands/profile.js';
import { cleanup, makeTmpDir } from './helpers.js';

const bin = fileURLToPath(new URL('../bin/vskills.js', import.meta.url));
const host = { slots: 16, models: ['builder', 'critic'], highEffort: ['builder', 'critic'] };
const auto = { mode: 'auto', maxAgents: 16, worker: 'builder', reviewer: 'critic', advisor: 'critic', highEffort: true };
const delivery = { kind: 'delivery' };

test('an unset profile asks for each task, with a direct save and no implied choice of model', () => {
  for (const [kind, route] of [['answer', 'A'], ['delivery', 'B'], ['land', 'B'], ['snapshot', 'A']]) {
    const plan = planProfile({ kind }, undefined, host);
    assert.equal(plan.ask, kind !== 'snapshot');
    assert.equal(plan.options[0].profile, route);
    assert.deepEqual(plan.options[0].agents, []);
    if (plan.ask) assert.equal(plan.options.length, 2);
  }
  const plan = planProfile({ ...delivery, lanes: 3 }, undefined, host);
  assert.deepEqual(plan.options.map(o => o.profile), ['D', 'B', 'C']);
  assert.deepEqual(plan.options[0].agents[0].chooseFrom, host.models);
  assert.equal(plan.options[0].agents[0].model, undefined);
});

test('risk, specialist advice and contested decisions get distinct roles before parallel work', () => {
  for (const [facts, role, count] of [
    [{ risk: 'high', lanes: 1 }, 'reviewer', 1],
    [{ decision: 'specialist' }, 'advisor', 1],
    [{ decision: 'contested', lanes: 10 }, 'advisor', 2],
  ]) {
    const plan = planProfile({ ...delivery, ...facts }, auto, host);
    assert.equal(plan.ask, false);
    assert.deepEqual(plan.options[0], { profile: 'C', agents: [{ role, count, model: 'critic', effort: 'high' }] });
  }
  assert.equal(planProfile({ kind: 'land', lanes: 9 }, auto, host).recommended, 'B');
});

test('ask prefers supported effort for a bound advisor and respects an explicit high requirement', () => {
  const task = { kind: 'answer', decision: 'specialist' };
  const prefs = { mode: 'ask', advisor: 'default-only', maxAgents: 2 };
  const live = { slots: 2, models: ['default-only', 'other'], highEffort: ['other'] };
  const plan = planProfile(task, prefs, live);
  assert.equal(plan.ask, true);
  assert.deepEqual(plan.options[0].agents, [{ role: 'advisor', count: 1, model: 'default-only', effort: 'default' }]);
  const unavailable = planProfile(task, { ...prefs, highEffort: true }, live);
  assert.match(unavailable.unavailable, /High effort unavailable/);
  assert.deepEqual(unavailable.options, [{ profile: 'A', agents: [] }]);
});

test('worker and reviewer counts respect independent tasks, live slots and the approved total', () => {
  for (const [lanes, risk, cap, slots, profile, workers] of [
    [2, 'routine', 16, 16, 'D', 2],
    [5, 'routine', 3, 16, 'D', 3],
    [3, 'high', 16, 3, 'E', 2],
    [6, 'routine', 5, 16, 'E', 4],
    [30, 'routine', 16, 16, 'E', 15],
  ]) {
    const plan = planProfile({ ...delivery, lanes, risk }, { ...auto, maxAgents: cap }, { ...host, slots });
    assert.equal(plan.ask, false);
    const option = plan.options[0];
    assert.equal(option.profile, profile);
    assert.deepEqual(option.agents[0], { role: 'worker', model: 'builder', count: workers, effort: profile === 'E' ? 'high' : 'default' });
    if (profile === 'E') assert.deepEqual(option.agents[1], { role: 'reviewer', model: 'critic', count: 1, effort: 'high' });
    else assert.equal(option.agents.length, 1);
  }
});

test('ambition raises effort only for eligible helpers and the user can exclude a team configuration', () => {
  const hard = { ...delivery, ambitious: true };
  assert.equal(planProfile(hard, auto, host).recommended, 'B');
  const prefs = { ...auto, allow: ['C', 'D'] };
  const split = planProfile({ ...hard, lanes: 3 }, prefs, host);
  assert.deepEqual(split.options[0].agents, [{ role: 'worker', count: 3, model: 'builder', effort: 'high' }]);
  const excluded = planProfile({ ...hard, lanes: 9 }, prefs, host);
  assert.equal(excluded.ask, true);
  assert.deepEqual(excluded.options.map(o => o.profile), ['B', 'C']);
  assert.match(excluded.unavailable, /outside the saved choices/);
});

test('solo, stale bindings, missing permissions and lost capacity never silently dispatch a substitute', () => {
  const task = { ...delivery, risk: 'high', lanes: 7 };
  const solo = planProfile(task, { mode: 'solo' }, host);
  assert.equal(solo.ask, false);
  assert.deepEqual(solo.options, [{ profile: 'B', agents: [] }]);
  for (const live of [{}, { ...host, slots: 2 }, { ...host, highEffort: ['builder'] },
    { ...host, models: ['other'], highEffort: ['other'] }]) {
    const plan = planProfile(task, auto, live);
    assert.ok(plan.unavailable);
    assert.equal(plan.ask, true);
    assert.equal(plan.options[0].profile, 'B');
    assert.ok(plan.options.every(o => o.profile !== 'E'));
  }
  const limited = planProfile(task, { mode: 'auto', maxAgents: 3, worker: 'builder' }, host);
  assert.match(limited.unavailable, /reviewer/);
  assert.deepEqual(limited.options, solo.options);
  assert.equal(planProfile({ ...delivery, decision: 'contested' }, auto, { ...host, slots: 1 }).ask, true);
  const effort = planProfile({ ...delivery, risk: 'high' }, { ...auto, highEffort: false }, host);
  assert.equal(effort.options[0].agents[0].effort, 'default');
});

test('profile CLI preserves other setup keys, checks live capabilities and never writes on preview or invalid input', async t => {
  const home = await makeTmpDir();
  t.after(() => cleanup(home));
  const cli = (...args) => spawnSync(process.execPath, [bin, 'profile', ...args.map(x => typeof x === 'string' ? x : JSON.stringify(x))], {
    cwd: home, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8',
  });
  const ok = (...args) => {
    const r = cli(...args);
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  assert.deepEqual(ok(), { mode: 'ask' });
  assert.equal(ok('plan', delivery).ask, true);
  assert.deepEqual(await readdir(home), []);
  ok('set', { mode: 'solo' });
  const config = path.join(home, '.agents', 'skills', '.vskills-config.json');
  const original = { selection: 'recommended', extra: true, targets: [path.join(home, 'target')] };
  await writeFile(config, JSON.stringify(original));
  for (const prefs of [{ ...auto, worker: 'unknown' }, { ...auto, maxAgents: 17 }, { ...auto, maxAgents: 1 },
    { ...auto, token: 'invalid' }, { mode: 'auto' }, { mode: 'invalid' },
    { ...auto, maxAgents: 2, allow: ['E'] }, { ...auto, allow: ['F'] }]) {
    assert.equal(cli('set', prefs, host).status, 1);
  }
  assert.equal(cli('set', auto, { ...host, highEffort: [] }).status, 1);
  assert.equal(cli('set', auto, { ...host, slots: 2 }).status, 1);
  assert.equal(cli('plan', { ...delivery, lanes: -1 }).status, 1);
  assert.equal(cli('plan', { ...delivery, risk: 'huge' }).status, 1);
  assert.equal(await readFile(config, 'utf8'), JSON.stringify(original));
  assert.deepEqual(ok('set', auto, host), auto);
  assert.deepEqual(ok(), auto);
  assert.deepEqual(JSON.parse(await readFile(config, 'utf8')), { ...original, profile: auto });
  assert.equal(ok('plan', { ...delivery, lanes: 3 }, host).ask, false);
  ok('set', { mode: 'ask' });
  assert.equal(ok('plan', delivery, host).ask, true);
});

test('first-run workflow is shared across projects and preserves separate routing choices', async t => {
  const home = await makeTmpDir();
  const other = await makeTmpDir();
  t.after(() => cleanup(home, other));
  const config = path.join(home, '.agents', 'skills', '.vskills-config.json');
  const invoke = (cwd, ...args) => spawnSync(process.execPath,
    [bin, 'profile', ...args.map(x => typeof x === 'string' ? x : JSON.stringify(x))],
    { cwd, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8' });
  const read = (cwd, ...args) => {
    const r = invoke(cwd, ...args);
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const workflow = { planning: 'outline', updates: 'brief', delivery: 'local' };
  assert.deepEqual(read(home, 'workflow'), { workflow: null, profile: null });
  assert.deepEqual(await readdir(home), []);
  read(home, 'set', { mode: 'ask' });
  assert.deepEqual(read(home, 'workflow'), { workflow: null, profile: { mode: 'ask' } });
  const original = { selection: 'recommended', targets: [other], profile: auto, extra: 7 };
  await writeFile(config, JSON.stringify(original));
  read(home, 'workflow', { workflow });
  assert.deepEqual(read(other, 'workflow'), { workflow, profile: auto });
  assert.deepEqual(JSON.parse(await readFile(config, 'utf8')), { ...original, workflow });
  assert.equal(read(other, 'plan', { ...delivery, lanes: 2 }, host).options[0].profile, 'D');
  assert.equal(read(other, 'plan', { ...delivery, lanes: 2 }, {}).ask, true);
  const next = { workflow: { planning: 'confirm', updates: 'detailed', delivery: 'pr' }, profile: { mode: 'solo' } };
  read(other, 'workflow', next);
  assert.deepEqual(read(home, 'workflow'), next);
  assert.deepEqual(read(home, 'plan', { ...delivery, lanes: 2 }, host).options, [{ profile: 'B', agents: [] }]);
  read(home, 'set', { mode: 'ask' });
  assert.deepEqual(read(other, 'workflow').workflow, next.workflow);
  assert.deepEqual(await readdir(other), []);
});

test('invalid workflow or unavailable role cannot partially overwrite a working setup', async t => {
  const root = await makeTmpDir();
  t.after(() => cleanup(root));
  const config = path.join(root, '.vskills-config.json');
  const workflow = { planning: 'direct', updates: 'brief', delivery: 'local' };
  const save = (choice, live = host) => runProfile(root, ['workflow', JSON.stringify(choice), JSON.stringify(live)]);
  const approved = { workflow, profile: auto };
  assert.deepEqual(await save(approved), approved);
  const before = await readFile(config, 'utf8');
  for (const invalid of [{}, null, { profile: auto }, { workflow, token: 'bad' },
    { workflow: { ...workflow, delivery: 'merge' } }, { workflow: { ...workflow, updates: null } },
    { workflow: { ...workflow, planning: 'ignore checks' } }, { workflow: { ...workflow, notes: 'private' } },
    { workflow, profile: { mode: 'auto' } }]) {
    await assert.rejects(save(invalid));
  }
  await assert.rejects(save({ workflow: { ...workflow, delivery: 'pr' }, profile: auto }, {}), /unavailable/);
  assert.equal(await readFile(config, 'utf8'), before);
  await writeFile(config, JSON.stringify({ workflow: { ...workflow, delivery: 'merge' } }));
  await assert.rejects(runProfile(root, ['workflow']), /delivery/);
});
