import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  aggregate,
  deriveMetrics,
  parseJsonLines,
  percentile,
  summarize,
} from '../standalone/test-tps/scripts/test-tps.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('skill is user-invoked', async () => {
  const skill = await fs.readFile(path.join(repo, 'standalone/test-tps/SKILL.md'), 'utf8');
  assert.match(skill, /disable-model-invocation: true/);
});

test('percentiles interpolate and summaries include required stats', () => {
  assert.equal(percentile([1, 2, 3, 4], 0.95), 3.8499999999999996);
  assert.deepEqual(summarize([1, 2, 3]), { min: 1, max: 3, mean: 2, median: 2, p50: 2, p95: 2.9 });
});

test('JSONL parser preserves good events and reports malformed lines', () => {
  const parsed = parseJsonLines('{"type":"agent_start"}\nnope\n{"type":"agent_end"}\n');
  assert.equal(parsed.events.length, 2);
  assert.deepEqual(parsed.errors, ['line 2: invalid JSON']);
});

test('metrics use provider prompt duration, streamed decode span, and wall time', () => {
  const events = [{
    type: 'message_end',
    telemetry: { promptDurationMs: 200 },
    message: {
      role: 'assistant',
      stopReason: 'stop',
      usage: { input: 100, output: 20, cacheRead: 3, cacheWrite: 4, reasoning: 5, cost: { total: 0.01 } },
    },
  }];
  const metrics = deriveMetrics(events, 1000, 3000, [1500, 2500]);
  assert.equal(metrics.ttftMs, 500);
  assert.equal(metrics.latencyMs, 2000);
  assert.equal(metrics.prefillTps, 500);
  assert.equal(metrics.decodeTps, 20);
  assert.equal(metrics.averageTps, 10);
});

test('missing prompt telemetry stays N/A instead of using TTFT', () => {
  const events = [{ type: 'message_end', message: { role: 'assistant', stopReason: 'stop', usage: { input: 100, output: 10, cost: { total: 0 } } } }];
  const metrics = deriveMetrics(events, 0, 2000, [500, 1500]);
  assert.equal(metrics.prefillTps, null);
  assert.equal(metrics.ttftMs, 500);
});

test('aggregate excludes warmups and failed samples', () => {
  const result = aggregate([
    { warmup: true, ok: true, decodeTps: 999 },
    { warmup: false, ok: true, decodeTps: 10, averageTps: 5, latencyMs: 1000, outputTokens: 5 },
    { warmup: false, ok: false, decodeTps: 0 },
  ]);
  assert.equal(result.successfulRuns, 1);
  assert.equal(result.failedRuns, 1);
  assert.equal(result.decodeTps.mean, 10);
});

const skillDir = path.join(repo, 'standalone/test-tps');
const script = 'scripts/test-tps.mjs';

function cli(dir, args, env = {}) {
  return spawnSync(process.execPath, [path.join(dir, script), ...args], {
    encoding: 'utf8', env: { PATH: '', ...env }, timeout: 5000,
  });
}

test('help needs no selected model, but a real run does', () => {
  const help = cli(skillDir, ['--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Usage:/);
  assert.match(cli(skillDir, []).stderr, /No selected provider/);
});

const runArgs = ['--provider', 'stub', '--model', 'local', '--runs', '1', '--warmup', '0'];

test('dry run through a linked skill prints commands without warning about charges', async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'tps link '));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const link = path.join(tmp, 'test-tps');
  await fs.symlink(skillDir, link, 'junction');
  const result = cli(link, ['--runs', '2', '--warmup', '0', '--dry-run'], {
    PATH: tmp, PI_PROVIDER: 'selected', PI_MODEL: 'local-model', PI_REASONING_LEVEL: 'high',
  });
  assert.equal(result.status, 0, result.stderr);
  const { samples } = JSON.parse(result.stdout);
  assert.deepEqual(samples.map((s) => s.warmup), [false, false]);
  const args = samples[0].command;
  assert.equal(args[0], 'pi');
  for (const flag of ['--no-tools', '--no-session', '--no-context-files']) assert.ok(args.includes(flag));
  for (const [flag, value] of [['--provider', 'selected'], ['--model', 'local-model'], ['--thinking', 'high']]) {
    assert.equal(args[args.indexOf(flag) + 1], value);
  }
  assert.equal(result.stderr, '');
});

test('Pi failures expose exit status and timeouts even after a stop event', { skip: process.platform === 'win32' }, async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'tps-stub-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const pi = path.join(tmp, 'pi');
  const stop = `#!/bin/sh\necho '{"type":"message_end","message":{"role":"assistant","stopReason":"stop"}}'\n`;
  await fs.writeFile(pi, stop + 'exit 7\n', { mode: 0o755 });
  const failure = cli(skillDir, runArgs, { PATH: tmp });
  assert.equal(failure.status, 1);
  assert.match(failure.stdout, /exit 7/);
  await fs.writeFile(pi, stop + 'exec /bin/sleep 10\n');
  const timed = cli(skillDir, [...runArgs, '--timeout-ms', '100'], { PATH: tmp });
  assert.equal(timed.status, 1);
  assert.match(timed.stdout, /timed out after 100 ms/);
});
