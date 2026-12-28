import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { homedir } from 'node:os';
import { PassThrough } from 'node:stream';
import { codexCommand, readCodexUsage } from '../standalone/burn-limits/scripts/codex-usage.mjs';

const resetsAt = Math.floor(Date.now() / 1000) + 3600;
const primary = { windowDurationMins: 10080, usedPercent: 31, resetsAt };
const bucket = { limitId: 'codex', primary, secondary: null, credits: { balance: 'private' } };
const success = { rateLimits: bucket, ordinaryUsageAllowed: true, accountId: 'private' };

async function simulate(reply) {
  const calls = [];
  let stopped = false;
  function start(command, args, options) {
    assert.equal(command, 'codex');
    assert.deepEqual(args, ['-c', 'model_provider="openai"', 'app-server']);
    assert.deepEqual(options, { cwd: homedir(), stdio: ['pipe', 'pipe', 'ignore'] });
    const child = new EventEmitter();
    child.kill = () => { stopped = true; };
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.stdin.on('data', (chunk) => {
      const request = JSON.parse(chunk);
      calls.push(request);
      if (request.id === 1) child.stdout.write('{"id":1,"result":{"userAgent":"private"}}\n');
      if (request.id === 2 && reply) child.stdout.write(reply + '\n');
    });
    return child;
  }
  const result = await readCodexUsage(start, 100, ['codex']);
  assert.equal(stopped, true);
  assert.deepEqual(calls.map(c => c.method), ['initialize', 'initialized', 'account/rateLimits/read']);
  assert.deepEqual(calls[2].params, { excludeResetCreditDetails: true });
  return result;
}

const read = result => simulate(JSON.stringify({ id: 2, result }));

test('Codex usage reports only observed windows and preserves a weekly primary', async () => {
  const result = await read({ ...success, rateLimitsByLimitId: { codex: bucket, other: {} } });
  assert.equal(new Date(result.observedAt).toISOString(), result.observedAt);
  assert.deepEqual(result, { observedAt: result.observedAt, windows: [
    { durationMinutes: 10080, remainingPercent: 69, resetsAt: new Date(resetsAt * 1000).toISOString() },
  ] });
  const secondary = { ...primary, windowDurationMins: 300, usedPercent: 0 };
  const both = await read({ ...success, rateLimits: { ...bucket, secondary } });
  assert.deepEqual(both.windows.map(w => w.remainingPercent), [69, 100]);
});

test('Codex usage refuses blocked, unknown, conflicting or malformed readings', async () => {
  for (const ordinaryUsageAllowed of [undefined, null, false, 'true']) {
    assert.equal(await read({ ...success, ordinaryUsageAllowed }), null);
  }
  for (const patch of [{ limitId: 'other' }, { primary: null }, { spendControlReached: true },
    { rateLimitReachedType: 'rate_limit_reached' }, { secondary: {} }]) {
    assert.equal(await read({ ...success, rateLimits: { ...bucket, ...patch } }), null);
  }
  for (const patch of [{ usedPercent: -1 }, { usedPercent: 100 }, { usedPercent: '1' },
    { resetsAt: 1 }, { resetsAt: resetsAt * 1000 }, { windowDurationMins: 0 }]) {
    const rateLimits = { ...bucket, primary: { ...primary, ...patch } };
    assert.equal(await read({ ...success, rateLimits }), null);
  }
  assert.equal(await read({ ...success, rateLimitsByLimitId: { codex: {} } }), null);
});

test('Codex usage discards server errors, invalid protocol and timed-out reads', async () => {
  for (const reply of ['{"id":2,"error":"private"}', 'private', '{"id":42}', null]) {
    assert.equal(await simulate(reply), null);
  }
});

test('Codex launches on Windows from a native binary or the npm shim, in PATH order', async () => {
  const npm = 'C:\\Users\\me\\AppData\\Roaming\\npm';
  const launcher = npm + '\\node_modules\\@openai\\codex\\bin\\codex.js';
  const find = (searchPath, ...files) => codexCommand('win32', searchPath, file => files.includes(file));
  const viaNode = [process.execPath, launcher];
  assert.deepEqual(find('C:\\Windows;"' + npm + '"', npm + '\\codex.cmd', launcher), viaNode);
  assert.deepEqual(find('C:\\bin;' + npm, 'C:\\bin\\codex.exe', npm + '\\codex.cmd', launcher), ['C:\\bin\\codex.exe']);
  assert.deepEqual(find(npm + ';C:\\bin', 'C:\\bin\\codex.exe', npm + '\\codex.cmd', launcher), viaNode);
  assert.deepEqual(find('.;' + npm, 'codex.exe', '.\\codex.exe', npm + '\\codex.cmd'), ['codex']);
  assert.deepEqual(find(undefined), ['codex']);
  assert.deepEqual(codexCommand('linux', npm, () => true), ['codex']);

  let started;
  await readCodexUsage((...call) => { started = call; throw Error('stop'); }, 100, viaNode).catch(() => {});
  assert.equal(started[0], process.execPath);
  assert.deepEqual(started[1], [launcher, '-c', 'model_provider="openai"', 'app-server']);
});
