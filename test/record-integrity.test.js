import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cleanup, makeTmpDir, skillPath } from './helpers.js';

const tool = skillPath(fileURLToPath(new URL('../', import.meta.url)), 'ship-record', 'scripts', 'ship-record.mjs');
const record = '- Phase: build\n- Size: medium\n- Peak:\n- Updated: pending\n- Next: test\n';

async function fixture(t, text = record) {
  const cwd = await makeTmpDir('record-integrity-');
  t.after(() => cleanup(cwd));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'test');
  git('config', 'user.email', 'test@example.org');
  git('commit', '-q', '--allow-empty', '-m', 'initial');
  const dir = path.join(cwd, '.git', 'vskills', 'ship');
  const file = path.join(dir, 'job.md');
  if (text !== null) {
    await mkdir(dir, { recursive: true });
    await writeFile(file, text);
  }
  function run(status, ...args) {
    const result = spawnSync(process.execPath, [tool, ...args], { cwd, encoding: 'utf8' });
    assert.equal(result.status, status, [args.join(' '), result.stderr, result.stdout].join('\n'));
    return result.stdout;
  }
  return { git, dir, file, run, sidecar: path.join(dir, 'job.observed.json') };
}

test('listing and reconcile distinguish a missing directory from a file', async (t) => {
  const { dir, run } = await fixture(t, null);
  assert.match(run(0), /no open records/);
  assert.match(run(0, 'reconcile'), /no records waiting/);
  await mkdir(path.dirname(dir));
  await writeFile(dir, '');
  run(2);
  run(2, 'reconcile');
});

test('check never silently drops a requirement on a stale record', async (t) => {
  const { run, git } = await fixture(t);
  run(0, 'attest', 'job');
  git('commit', '-q', '--allow-empty', '-m', 'later');
  run(3, 'check', '--require', 'head', 'job');
  for (const args of [['--require=head'], ['--requires', 'head'], ['--require'], ['--require', 'other'],
    ['--require', 'head', '--require', 'head'], ['extra']]) {
    run(2, 'check', 'job', ...args);
  }
});

test('a blank peak is filled once and protects against later downgrades', async (t) => {
  const { run, file } = await fixture(t);
  run(0, 'checkpoint', 'job');
  run(0, 'attest', 'job');
  const text = await readFile(file, 'utf8');
  assert.deepEqual(text.match(/^- Peak:.*$/gm), ['- Peak: medium']);
  await writeFile(file, text.replace('Size: medium', 'Size: small'));
  assert.match(run(1, 'check', 'job'), /below the recorded peak medium/);
});

test('observe skips missing records and check dates observations at different heads', async (t) => {
  const { run, dir, git, sidecar } = await fixture(t);
  assert.equal(run(0, 'observe', 'typo'), '');
  await assert.rejects(readFile(path.join(dir, 'typo.observed.json')), { code: 'ENOENT' });
  run(0, 'checkpoint', 'job');
  git('commit', '-q', '--allow-empty', '-m', 'later');
  run(0, 'attest', 'job');
  const observation = JSON.parse(await readFile(sidecar, 'utf8'));
  for (const [year, label] of [[2000, /older than the record/], [2099, /newer than the record/]]) {
    observation.capturedAt = year + '-01-01T00:00:00Z';
    await writeFile(sidecar, JSON.stringify(observation));
    assert.match(run(0, 'check', 'job'), label);
  }
});

test('handoff refuses assigned secrets in Markdown lists', async (t) => {
  const { run, file } = await fixture(t);
  for (const bullet of ['-', '*', '+']) {
    await writeFile(file, record + '  ' + bullet + ' password: synthetic-value\n');
    assert.equal(run(4, 'handoff', 'export', 'job'), '');
  }
});

test('a push without upstream configuration is visible to checkpoint and handoff', async (t) => {
  const { run, git, dir, sidecar } = await fixture(t);
  const origin = path.join(dir, 'origin.git');
  git('init', '--bare', '-q', origin);
  git('remote', 'add', 'origin', origin);
  git('push', '-q', 'origin', 'main');
  run(0, 'checkpoint', 'job');
  const observation = JSON.parse(await readFile(sidecar, 'utf8'));
  assert.equal(observation.upstream, null);
  assert.equal(observation.pushed, true);
  assert.match(run(0, 'handoff', 'export', 'job'), /- Upstream: none\n- Pushed: yes/);
  git('commit', '-q', '--allow-empty', '-m', 'local');
  assert.match(run(0, 'observe', 'job.md'), /pushed=false/);
});
