import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planProfile, resolveGuidance } from '../src/commands/profile.js';
import { cleanup, makeTmpDir } from './helpers.js';

const bin = fileURLToPath(new URL('../bin/vskills.js', import.meta.url));

test('heuristic model-tier resolution classifies frontier models lean and worker models guided', () => {
  for (const frontier of ['claude-opus-5-6', 'gpt-6.3-astra', 'gemini-4-neon', 'claude-sonnet-5-6']) {
    assert.deepEqual(resolveGuidance(frontier), {
      model: frontier,
      tier: 'lean',
      source: 'heuristic',
      notes: [],
    });
  }
  for (const worker of ['opencode-go/deepseek-v4.1-flash', 'gpt-6.2-sol', 'claude-haiku-5-5', 'qwen3-coder-local']) {
    assert.deepEqual(resolveGuidance(worker), {
      model: worker,
      tier: 'guided',
      source: 'heuristic',
      notes: [],
    });
  }
  assert.deepEqual(resolveGuidance('custom-model-x', { defaultTier: 'guided' }), {
    model: 'custom-model-x',
    tier: 'guided',
    source: 'default',
    notes: [],
  });
  // Prototype properties like constructor or toString must never resolve as overrides.
  for (const protoKey of ['constructor', 'toString', 'valueOf']) {
    const resolved = resolveGuidance(protoKey, { defaultTier: 'lean', models: {} });
    assert.equal(resolved.source, 'default');
    assert.equal(resolved.tier, 'lean');
  }
});

test('explicit model overrides beat heuristics and attach guidance to planned teams', () => {
  const guidance = {
    defaultTier: 'lean',
    models: {
      'opencode-go/deepseek-v4.1-flash': {
        tier: 'guided',
        notes: ['list exact files', 'run verification command verbatim'],
      },
      'gemini-4-neon': { tier: 'lean' },
    },
  };
  const resolved = resolveGuidance('opencode-go/deepseek-v4.1-flash', guidance);
  assert.equal(resolved.tier, 'guided');
  assert.equal(resolved.source, 'override');
  assert.deepEqual(resolved.notes, ['list exact files', 'run verification command verbatim']);

  const host = {
    slots: 8,
    models: ['opencode-go/deepseek-v4.1-flash', 'gemini-4-neon'],
    highEffort: ['gemini-4-neon'],
  };
  const prefs = {
    mode: 'auto',
    maxAgents: 5,
    worker: 'opencode-go/deepseek-v4.1-flash',
    reviewer: 'gemini-4-neon',
  };
  const plan = planProfile({ kind: 'delivery', risk: 'high', lanes: 2 }, prefs, host, guidance);
  assert.equal(plan.options[0].profile, 'E');
  assert.deepEqual(plan.options[0].agents, [
    {
      role: 'worker',
      count: 2,
      effort: 'default',
      model: 'opencode-go/deepseek-v4.1-flash',
      guidance: 'guided',
      guidanceNotes: ['list exact files', 'run verification command verbatim'],
    },
    {
      role: 'reviewer',
      count: 1,
      effort: 'default',
      model: 'gemini-4-neon',
      guidance: 'lean',
    },
  ]);
});

test('vskills profile guidance CLI validates input, preserves unrelated keys and resolves models', async (t) => {
  const home = await makeTmpDir('vskills-guidance-');
  t.after(() => cleanup(home));
  const cli = (...args) => spawnSync(process.execPath, [bin, 'profile', ...args], {
    cwd: home,
    env: { ...process.env, HOME: home, USERPROFILE: home },
    encoding: 'utf8',
  });
  const ok = (...args) => {
    const r = cli(...args);
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };

  assert.deepEqual(ok('guidance'), { defaultTier: 'lean', models: {} });
  assert.equal(ok('guidance', 'resolve', 'opencode-go/deepseek-v4.1-flash').tier, 'guided');

  ok('set', JSON.stringify({ mode: 'solo' }));
  const config = path.join(home, '.agents', 'skills', '.vskills-config.json');
  const saved = { selection: 'recommended', profile: { mode: 'solo' }, extra: 42 };
  await writeFile(config, JSON.stringify(saved));

  for (const invalid of [
    { defaultTier: 'verbose' },
    { models: { bad: { tier: 'heavy' } } },
    { models: { worker: { tier: 'guided', notes: ['line1\nline2'] } } },
    { models: { worker: { tier: 'guided', notes: [''] } } },
    { unknown: true },
  ]) {
    assert.equal(cli('guidance', 'set', JSON.stringify(invalid)).status, 1);
  }
  assert.equal(await readFile(config, 'utf8'), JSON.stringify(saved));

  const payload = {
    defaultTier: 'lean',
    models: { 'custom-worker': { tier: 'guided', notes: ['reproduce first'] } },
  };
  assert.deepEqual(ok('guidance', 'set', JSON.stringify(payload)), payload);
  assert.deepEqual(ok('guidance'), payload);
  assert.deepEqual(ok('guidance', 'resolve', 'custom-worker'), {
    model: 'custom-worker',
    tier: 'guided',
    source: 'override',
    notes: ['reproduce first'],
  });
  // Updating only defaultTier preserves existing model overrides.
  assert.deepEqual(ok('guidance', 'set', JSON.stringify({ defaultTier: 'guided' })), {
    defaultTier: 'guided',
    models: { 'custom-worker': { tier: 'guided', notes: ['reproduce first'] } },
  });
  assert.equal(JSON.parse(await readFile(config, 'utf8')).extra, 42);
});
