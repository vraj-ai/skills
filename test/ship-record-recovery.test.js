import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanup, makeTmpDir } from './helpers.js';
import { makeShipRepo, runShipRecord as run } from './ship-record-helpers.js';

const text = '# Labels\n- Phase: review\n- Size: medium\n- Updated: pending\n- Next: Review labels\n';

async function fixture(t) {
  const source = await makeShipRepo({ text });
  const tmp = await makeTmpDir('ship-receiver-');
  t.after(() => Promise.all([cleanup(source.repo), cleanup(tmp)]));
  const write = (name, value) => fs.writeFile(path.join(source.repo, name), value);
  await write('AGENTS.md', 'original policy');
  await write('verify.cjs', 'original verifier');
  await write('notes.txt', 'initial notes');
  source.git('add', '.');
  source.git('commit', '-qm', 'requirements');
  return { ...source, write, receiver: path.join(tmp, 'clone'), bundle: path.join(tmp, 'transfer.md') };
}

async function ok(cwd, ...args) {
  const result = await run(cwd, ...args);
  assert.equal(result.code, 0, result.stderr || result.stdout);
  return result.stdout;
}

async function check(repo, code = 0) {
  const result = await run(repo, 'check', 'job', '--json', '--require', 'head');
  assert.equal(result.code, code, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

test('a clone retains missing source edits after deleting the bundle and checkpointing locally', async t => {
  const { repo, git, write, receiver, bundle } = await fixture(t);
  await write('a.txt', 'private source correction');
  await write('notes.txt', 'private staged draft');
  git('add', 'notes.txt');
  await write('notes.txt', 'private unstaged draft');
  await write('scratch.txt', 'private case list');
  await ok(repo, 'checkpoint', 'job');
  const attested = git('rev-parse', 'HEAD');
  git('switch', '-qc', 'exporter');
  git('commit', '-q', '--only', '--allow-empty', '-m', 'export tip');
  const captured = git('rev-parse', 'HEAD');
  await ok(repo, 'handoff', 'export', 'job', '--out', bundle);
  assert.doesNotMatch(await fs.readFile(bundle, 'utf8'), /private |original policy|original verifier/);
  git('clone', '-q', repo, receiver);
  const dir = path.join(receiver, '.git', 'vskills', 'ship');
  await fs.mkdir(dir, { recursive: true });
  const draft = path.join(receiver, 'receiver.txt');
  await fs.writeFile(draft, 'my work');
  const old = path.join(dir, 'job.observed.json');
  const stale = await fs.readFile(path.join(repo, '.git/vskills/ship/job.observed.json'), 'utf8');
  await fs.writeFile(old, stale.replace(/"recordId": ".*"/, '"recordId": "stale"'));
  await ok(receiver, 'handoff', 'import', 'job', '--from', bundle);
  await fs.unlink(bundle);
  assert.equal(await fs.readFile(old, 'utf8'), stale.replace(/"recordId": ".*"/, '"recordId": "stale"'));
  const wrong = await check(receiver, 3);
  assert.equal(wrong.headMatches, false);
  assert.equal(wrong.local, null);
  assert.match(wrong.unknown.join(' '), /local observation/);
  git('-C', receiver, 'switch', '-q', 'main');
  const restored = await check(receiver);
  assert.equal(restored.headMatches, true);
  assert.equal(restored.source.attested.head, attested);
  assert.equal(restored.source.captured.head, captured);
  assert.deepEqual(restored.source.comparison.missingDirty, ['a.txt', 'notes.txt', 'scratch.txt']);
  assert.deepEqual(restored.source.comparison.indexChanged, ['notes.txt']);
  assert.deepEqual(restored.source.comparison.worktreeChanged, ['a.txt', 'notes.txt', 'scratch.txt']);
  assert.deepEqual(restored.source.comparison.newDirty, ['receiver.txt']);
  const summary = await ok(receiver, 'check', 'job', '--summary', '--require', 'head');
  assert.match(summary, /missingDirty=a.txt, notes.txt, scratch.txt/);
  assert.match(summary, /fresh verification receipt/);
  const sourceFile = path.join(dir, 'job.source.json');
  const original = await fs.readFile(sourceFile, 'utf8');
  await ok(receiver, 'checkpoint', 'job');
  const after = await check(receiver);
  assert.deepEqual(after.source, restored.source);
  assert.deepEqual(after.local.comparison.missingDirty, []);
  assert.equal(after.recorded.worktree, await fs.realpath(receiver));
  assert.equal(await fs.readFile(sourceFile, 'utf8'), original);
  assert.equal(await fs.readFile(draft, 'utf8'), 'my work');
});

test('same MM and same HEAD separate index, worktree, verifier, policy and newly dirty inputs', async t => {
  const { repo, git, write, dir } = await fixture(t);
  await write('a.txt', 'staged 1');
  git('add', 'a.txt');
  await write('a.txt', 'working');
  await write('scratch.txt', 'original scratch');
  await ok(repo, 'checkpoint', 'job');
  const saved = path.join(dir, 'job.observed.json');
  const original = await fs.readFile(saved, 'utf8');
  const control = await check(repo);
  for (const paths of Object.values(control.local.comparison)) assert.deepEqual(paths, []);
  const status = git('status', '--porcelain');
  await write('a.txt', 'staged 2');
  git('add', 'a.txt');
  await write('a.txt', 'working');
  assert.equal(git('status', '--porcelain'), status);
  const staged = (await check(repo)).local.comparison;
  assert.deepEqual(staged.indexChanged, ['a.txt']);
  assert.deepEqual(staged.worktreeChanged, []);
  await write('a.txt', 'staged 1');
  git('add', 'a.txt');
  await write('a.txt', 'working');
  await write('other.txt', 'separate draft');
  const unrelated = (await check(repo)).local.comparison;
  assert.deepEqual(unrelated, { ...control.local.comparison, newDirty: ['other.txt'] });
  await write('AGENTS.md', 'new policy');
  await write('verify.cjs', 'replaced verifier');
  await write('scratch.txt', 'same path, new contents');
  await write('a.txt', 'different working copy');
  const changed = (await check(repo)).local.comparison;
  assert.deepEqual(changed.indexChanged, []);
  assert.deepEqual(changed.worktreeChanged.sort(), ['AGENTS.md', 'a.txt', 'scratch.txt', 'verify.cjs']);
  assert.deepEqual(changed.requirementsChanged, ['AGENTS.md']);
  assert.deepEqual(changed.verifierChanged, ['verify.cjs']);
  assert.equal(await fs.readFile(saved, 'utf8'), original);
  assert.doesNotMatch(original, /staged 1|original scratch|original policy|original verifier/);
  assert.match(control.proof, /Historical only/);
  git('commit', '--allow-empty', '--only', '-qm', 'later');
  assert.equal((await check(repo, 3)).headMatches, false);
  assert.equal((await run(repo, 'check', 'job', '--summary')).code, 0);
});

test('legacy imports keep path evidence, treat bytes as unknown and preserve newer receiver work', async t => {
  const { repo, dir, git, bundle, write } = await fixture(t);
  await write('scratch.txt', 'private text');
  await ok(repo, 'checkpoint', 'job');
  const transfer = await ok(repo, 'handoff', 'export', 'job');
  await fs.writeFile(bundle, transfer.replace(/## Observation[\s\S]*?## Record/, '## Record'));
  await fs.unlink(path.join(repo, 'scratch.txt'));
  await ok(repo, 'handoff', 'import', 'job', '--from', bundle);
  const result = await check(repo);
  assert.deepEqual(result.source.comparison.missingDirty, ['scratch.txt']);
  assert.match(result.source.comparison.unknown.join(' '), /legacy/);
  assert.equal(result.source.captured.head, git('rev-parse', 'HEAD'));
  await ok(repo, 'checkpoint', 'job');
  const before = await Promise.all(['job.md', 'job.observed.json', 'job.source.json'].map(name =>
    fs.readFile(path.join(dir, name), 'utf8')));
  await fs.writeFile(bundle, transfer);
  const refused = await run(repo, 'handoff', 'import', 'job', '--from', bundle);
  assert.equal(refused.code, 3, refused.stdout);
  assert.match(refused.stderr, /newer/);
  assert.deepEqual(await Promise.all(['job.md', 'job.observed.json', 'job.source.json'].map(name =>
    fs.readFile(path.join(dir, name), 'utf8'))), before);
});

test('unavailable inputs stay unknown and exports exclude sensitive names and link targets', async t => {
  const { repo, write, bundle } = await fixture(t);
  await write('.env.production', 'sensitive material');
  await write('huge.bin', Buffer.alloc(5 * 1024 * 1024));
  if (process.platform !== 'win32') await fs.symlink(bundle, path.join(repo, 'linked'));
  await ok(repo, 'checkpoint', 'job');
  const transfer = await ok(repo, 'handoff', 'export', 'job');
  assert.doesNotMatch(transfer, /\.env|sensitive material|transfer.md/);
  const view = await check(repo);
  assert.equal(view.current.incomplete, true);
  assert.ok(view.local.comparison.unknown.includes('huge.bin'));
  if (process.platform !== 'win32') assert.ok(view.local.comparison.unknown.includes('linked'));
  await fs.writeFile(bundle, transfer.replace('"path":"huge.bin"', '"path":"../outside"'));
  assert.equal((await run(repo, 'handoff', 'import', 'job', '--from', bundle)).code, 1);
  for (const flags of [['--summary', '--json'], ['--json', '--json'], ['--summary', '--require', 'anything']]) {
    assert.equal((await run(repo, 'check', 'job', ...flags)).code, 2);
  }
});

test('the short view selects recovery facts and never echoes arbitrary prose or damaged observations', async t => {
  const { repo, dir } = await fixture(t);
  const file = path.join(dir, 'job.md');
  await fs.appendFile(file, '\n## Work\n- Owner: local\n- Artifact: build abcdef0\n- Attempts: one failed\n- Proof: missing receipt\n- Limits: thermal pause\n\n## Open\nextra prose\n');
  await ok(repo, 'checkpoint', 'job');
  const view = await check(repo);
  assert.equal(view.task, 'Labels');
  assert.equal(view.notes.Proof, 'missing receipt');
  const summary = await ok(repo, 'check', 'job', '--summary');
  for (const fact of Object.values(view.notes)) assert.ok(summary.includes(fact));
  assert.doesNotMatch(summary, /extra prose/);
  await fs.writeFile(path.join(dir, 'job.source.json'), '{"version":1,"attested":{},"captured":{"dirty":"bad"}}');
  assert.match((await check(repo)).unknown.join(' '), /unreadable source/);
  await fs.appendFile(file, '- secret: synthetic-value\n');
  const redacted = await check(repo);
  assert.deepEqual(redacted.notes, {});
  assert.equal(redacted.next, '[redacted]');
  assert.doesNotMatch(JSON.stringify(redacted), /synthetic-value|extra prose/);
});

test('a repeat transfer with the same record cannot roll back a newer source capture', async t => {
  const { repo, dir, write, bundle } = await fixture(t);
  await ok(repo, 'checkpoint', 'job');
  const older = await ok(repo, 'handoff', 'export', 'job');
  await write('scratch.txt', 'newer draft');
  await ok(repo, 'handoff', 'export', 'job', '--out', bundle);
  await ok(repo, 'handoff', 'import', 'job', '--from', bundle);
  const file = path.join(dir, 'job.source.json');
  const before = await fs.readFile(file, 'utf8');
  await fs.writeFile(bundle, older);
  const stale = await run(repo, 'handoff', 'import', 'job', '--from', bundle);
  assert.equal(stale.code, 3, stale.stdout);
  assert.equal(await fs.readFile(file, 'utf8'), before);
  const view = await check(repo);
  assert.deepEqual(view.source.captured.dirty.untracked, ['scratch.txt']);
  assert.deepEqual(view.source.comparison.newDirty, []);
  assert.deepEqual(view.local.comparison.newDirty, ['scratch.txt']);
});

test('a clean intermediate checkpoint cannot erase unresolved work when forwarding a handoff', async t => {
  const { repo, write, git, receiver, bundle } = await fixture(t);
  await write('scratch.txt', 'pending edit');
  await ok(repo, 'checkpoint', 'job');
  await ok(repo, 'handoff', 'export', 'job', '--out', bundle);
  git('clone', '-q', repo, receiver);
  await ok(receiver, 'handoff', 'import', 'job', '--from', bundle);
  await ok(receiver, 'checkpoint', 'job');
  await ok(receiver, 'handoff', 'export', 'job', '--out', bundle);
  const third = receiver + '-third';
  git('clone', '-q', receiver, third);
  await ok(third, 'handoff', 'import', 'job', '--from', bundle);
  const view = await check(third);
  assert.equal(view.source.captured.incomplete, true);
  assert.match(view.source.comparison.unknown.join(' '), /unresolved earlier evidence/);
  assert.doesNotMatch(await ok(third, 'check', 'job', '--summary'), /selected inputs match/);

  const dir = path.join(receiver, '.git/vskills/ship');
  await fs.writeFile(path.join(dir, 'job.md'), text.replace('# Labels', '# Independent task'));
  await ok(receiver, 'checkpoint', 'job');
  const reused = await check(receiver);
  assert.equal(reused.source, null);
  assert.deepEqual(reused.local.comparison.missingDirty, []);
  assert.match(reused.unknown.join(' '), /different task/);
  await fs.access(path.join(dir, 'job.source.json'));
  await ok(receiver, 'handoff', 'export', 'job', '--out', bundle);
  const fresh = receiver + '-fresh';
  git('clone', '-q', receiver, fresh);
  await ok(fresh, 'handoff', 'import', 'job', '--from', bundle);
  const independent = await check(fresh);
  assert.equal(independent.task, 'Independent task');
  assert.equal(independent.source.captured.incomplete, false);
  assert.deepEqual(independent.source.comparison.unknown, []);
});

test('staging an empty intent-to-add changes only the index and survives as a warning on export', async t => {
  const { repo, write, git, receiver, bundle } = await fixture(t);
  await write('empty', '');
  git('add', '-N', 'empty');
  await ok(repo, 'checkpoint', 'job');
  git('add', 'empty');
  const view = await check(repo);
  assert.deepEqual(view.local.comparison.indexChanged, ['empty']);
  assert.deepEqual(view.local.comparison.worktreeChanged, []);
  await ok(repo, 'handoff', 'export', 'job', '--out', bundle);
  git('clone', '-q', repo, receiver);
  await fs.writeFile(path.join(receiver, 'empty'), '');
  git('-C', receiver, 'add', 'empty');
  await ok(receiver, 'handoff', 'import', 'job', '--from', bundle);
  const { source } = await check(receiver);
  assert.deepEqual(source.comparison.indexChanged, []);
  assert.equal(source.captured.priorUnresolved, true);
});

test('read-only checks disable lazy fetching for every Git subprocess', async t => {
  const { repo, dir } = await fixture(t);
  await ok(repo, 'checkpoint', 'job');
  const trace = path.join(dir, 'trace');
  for (const [name, value] of Object.entries({ GIT_TRACE2_EVENT: trace, GIT_TRACE2_ENV_VARS: 'GIT_NO_LAZY_FETCH' })) {
    const old = process.env[name];
    t.after(() => { if (old === undefined) delete process.env[name]; else process.env[name] = old; });
    process.env[name] = value;
  }
  await check(repo);
  const events = (await fs.readFile(trace, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  const started = events.filter(e => e.event === 'start');
  assert.ok(started.length);
  for (const { sid } of started) {
    assert.ok(events.some(e => e.sid === sid && e.param === 'GIT_NO_LAZY_FETCH' && e.value === '1'));
  }
});

test('stop hooks keep the explicit checkpoint until a deliberate replacement', async t => {
  const { repo, write } = await fixture(t);
  await write('draft.txt', 'first');
  await ok(repo, 'checkpoint', 'job');
  await write('draft.txt', 'second');
  await ok(repo, 'observe');
  await ok(repo, 'observe', 'job');
  const view = await check(repo);
  assert.deepEqual(view.checkpoint.comparison.worktreeChanged, ['draft.txt']);
  assert.deepEqual(view.local.comparison.worktreeChanged, []);
  assert.match(await ok(repo, 'check', 'job', '--summary'), /checkpoint  worktreeChanged=draft.txt/);
  assert.match(await ok(repo, 'handoff', 'export', 'job'), /"priorUnresolved":true/);
  await ok(repo, 'checkpoint', 'job');
  assert.equal((await check(repo)).checkpoint, null);
});

test('forwarding cannot turn an unattested source commit into a clean match', async t => {
  const { repo, git, receiver, bundle } = await fixture(t);
  await ok(repo, 'checkpoint', 'job');
  git('clone', '-q', repo, receiver);
  git('commit', '-q', '--allow-empty', '-m', 'new revision');
  const exported = await ok(repo, 'handoff', 'export', 'job');
  assert.match(exported, /"priorUnresolved":true/);
  // Simulate a sender that captured drift without flagging it. The receiver
  // has to compare the positions independently before forwarding.
  await fs.writeFile(bundle, exported.replace(',"priorUnresolved":true', '').replace('"incomplete":true', '"incomplete":false'));
  await ok(receiver, 'handoff', 'import', 'job', '--from', bundle);
  const first = await check(receiver);
  assert.equal(first.source.captured.incomplete, false);
  assert.equal(first.source.captured.priorUnresolved, false);
  assert.match(first.unknown.join(' '), /differs from attestation/);
  await ok(receiver, 'handoff', 'export', 'job', '--out', bundle);
  const third = receiver + '-third';
  git('clone', '-q', receiver, third);
  await ok(third, 'handoff', 'import', 'job', '--from', bundle);
  assert.match((await check(third)).source.comparison.unknown.join(' '), /unresolved earlier/);
});

test('a narrative edit and later hooks keep missing checkpoint inputs visible', async t => {
  const { repo, dir, write } = await fixture(t);
  await write('draft.txt', 'work');
  await ok(repo, 'checkpoint', 'job');
  await fs.unlink(path.join(repo, 'draft.txt'));
  const file = path.join(dir, 'job.md');
  await fs.writeFile(file, (await fs.readFile(file, 'utf8')).replace('Review labels', 'Investigate'));
  for (const step of ['before hook', 'after hook', 'second hook']) {
    if (step !== 'before hook') await ok(repo, 'observe');
    const view = await check(repo);
    assert.deepEqual(view.checkpoint.comparison.missingDirty, ['draft.txt']);
    assert.match(await ok(repo, 'handoff', 'export', 'job'), /"priorUnresolved":true/);
  }
});

test('a corrupted local observation preserves uncertainty across check, hook, export and import', async t => {
  const { repo, dir, write, git, receiver, bundle } = await fixture(t);
  await write('draft.txt', 'missing work');
  await ok(repo, 'checkpoint', 'job');
  await fs.unlink(path.join(repo, 'draft.txt'));
  await fs.writeFile(path.join(dir, 'job.observed.json'), '{corrupted-json');

  const localView = await check(repo);
  assert.ok(localView.unknown.some(u => u.includes('unreadable local observation')));
  assert.match(await ok(repo, 'check', 'job'), /unreadable local observation/);

  const exported = await ok(repo, 'handoff', 'export', 'job', '--out', bundle);
  assert.ok(exported.includes('handoff=written'));
  const rawBundle = await fs.readFile(bundle, 'utf8');
  assert.match(rawBundle, /"incomplete":true/);
  assert.match(rawBundle, /"priorUnresolved":true/);

  git('clone', '-q', repo, receiver);
  await ok(receiver, 'handoff', 'import', 'job', '--from', bundle);
  const importedSummary = await ok(receiver, 'check', 'job', '--summary');
  assert.doesNotMatch(importedSummary, /selected inputs match/);
  assert.match(importedSummary, /unresolved earlier evidence|incomplete or excluded inputs/);

  // A subsequent stop hook must not erase the corrupted checkpoint's uncertainty.
  await ok(repo, 'observe');
  const afterHook = await ok(repo, 'handoff', 'export', 'job');
  assert.match(afterHook, /"incomplete":true/);
  assert.match(afterHook, /"priorUnresolved":true/);

  // Valid JSON `null` and structurally invalid `{}` must also preserve uncertainty (including after a hook).
  for (const [label, payload] of [['null', 'null\n'], ['empty-object', '{}\n']]) {
    await fs.writeFile(path.join(dir, 'job.observed.json'), payload);
    const exportedBad = await ok(repo, 'handoff', 'export', 'job', '--out', bundle);
    assert.ok(exportedBad.includes('handoff=written'), label);
    const bundleText = await fs.readFile(bundle, 'utf8');
    assert.match(bundleText, /"incomplete":true/, `${label} before hook`);
    assert.match(bundleText, /"priorUnresolved":true/, `${label} before hook`);

    const rx = `${receiver}-${label}`;
    git('clone', '-q', repo, rx);
    await ok(rx, 'handoff', 'import', 'job', '--from', bundle);
    assert.doesNotMatch(await ok(rx, 'check', 'job', '--summary'), /selected inputs match/, label);

    await ok(repo, 'observe');
    const hookExport = await ok(repo, 'handoff', 'export', 'job', '--out', bundle);
    assert.ok(hookExport.includes('handoff=written'), `${label} after hook`);
    const hookBundle = await fs.readFile(bundle, 'utf8');
    assert.match(hookBundle, /"incomplete":true/, `${label} after hook`);
    assert.match(hookBundle, /"priorUnresolved":true/, `${label} after hook`);
    await ok(rx, 'handoff', 'import', 'job', '--from', bundle);
    assert.doesNotMatch(await ok(rx, 'check', 'job', '--summary'), /selected inputs match/, `${label} after hook`);
  }

  // A valid nested checkpoint must not mask an invalid outer capture, mismatched slug, or priorUnresolved flag across hooks.
  await ok(repo, 'checkpoint', 'job');
  const validCheckpoint = JSON.parse(await fs.readFile(path.join(dir, 'job.observed.json'), 'utf8'));
  const combos = [
    ['invalid-outer-with-checkpoint', { version: 2, slug: 'job', checkpoint: validCheckpoint }],
    ['mismatched-slug-with-checkpoint', { ...validCheckpoint, explicit: false, slug: 'other', checkpoint: validCheckpoint }],
    ['prior-unresolved-with-checkpoint', { ...validCheckpoint, explicit: false, priorUnresolved: true, checkpoint: validCheckpoint }],
  ];
  for (const [label, obj] of combos) {
    await fs.writeFile(path.join(dir, 'job.observed.json'), `${JSON.stringify(obj, null, 2)}\n`);
    await ok(repo, 'observe');
    const hookExport = await ok(repo, 'handoff', 'export', 'job', '--out', bundle);
    assert.ok(hookExport.includes('handoff=written'), label);
    const hookBundle = await fs.readFile(bundle, 'utf8');
    assert.match(hookBundle, /"incomplete":true/, label);
    assert.match(hookBundle, /"priorUnresolved":true/, label);
    const rx = `${receiver}-${label}`;
    git('clone', '-q', repo, rx);
    await ok(rx, 'handoff', 'import', 'job', '--from', bundle);
    assert.doesNotMatch(await ok(rx, 'check', 'job', '--summary'), /selected inputs match/, label);
  }
});
