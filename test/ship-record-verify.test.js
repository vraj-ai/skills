import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fixtureEnv, makeTmpDir } from './helpers.js';

const script = fileURLToPath(new URL('../delivery/ship-record/scripts/ship-record.mjs', import.meta.url));

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, env: fixtureEnv(), encoding: 'utf8' }).trim();
}

function initRepo(cwd) {
  git(cwd, 'init', '-q', '-b', 'main');
  git(cwd, 'config', 'user.name', 'Test');
  git(cwd, 'config', 'user.email', 'test@example.invalid');
  git(cwd, 'config', 'commit.gpgsign', 'false');
}

function runVerify(cwd, ...args) {
  return spawnSync(process.execPath, [script, 'verify', ...args], {
    cwd,
    env: fixtureEnv(),
    encoding: 'utf8',
  });
}

test('verify passes on a stable checkout with passing test output', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-ok-');
  t.after(() => cleanup(cwd));
  initRepo(cwd);
  await writeFile(path.join(cwd, 'app.js'), 'export const x = 1;\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');

  const res = runVerify(cwd, '--', process.execPath, '-e', 'console.log("pass 3")');
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /verify: OK\s+head=[0-9a-f]{12}\s+clean=true/);
});

test('verify fails closed (exit 3) when tracked, untracked or HEAD state mutates mid-run', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-mutate-');
  t.after(() => cleanup(cwd));
  initRepo(cwd);
  await writeFile(path.join(cwd, 'app.js'), 'export const x = 1;\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');

  const editTracked = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'require("fs").writeFileSync("app.js", "export const x = 2;\\n"); console.log("pass 1");',
  );
  assert.equal(editTracked.status, 3);
  assert.match(editTracked.stderr, /checkout mutated during verification/);

  // Even when a file is already dirty, mutating its bytes again during verification must fail.
  const editDirtyAgain = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'require("fs").writeFileSync("app.js", "export const x = 3;\\n"); console.log("pass 1");',
  );
  assert.equal(editDirtyAgain.status, 3);
  assert.match(editDirtyAgain.stderr, /checkout mutated during verification/);

  const addUntracked = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'require("fs").writeFileSync("extra.tmp", "hi"); console.log("pass 1");',
  );
  assert.equal(addUntracked.status, 3);

  const commitMidRun = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'require("child_process").execFileSync("git", ["commit", "--allow-empty", "-qm", "sneak"]); console.log("pass 1");',
  );
  assert.equal(commitMidRun.status, 3);
  assert.match(commitMidRun.stderr, /HEAD changed/);
});

test('verify fails closed (exit 4) on zero-work test runs unless explicitly allowed', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-zero-');
  t.after(() => cleanup(cwd));
  initRepo(cwd);
  await writeFile(path.join(cwd, 'app.js'), 'export const x = 1;\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');

  for (const output of ['ℹ tests 0\nℹ pass 0', 'collected 0 items', '0 passing', 'ran 0 tests']) {
    const res = runVerify(cwd, '--', process.execPath, '-e', `console.log(${JSON.stringify(output)})`);
    assert.equal(res.status, 4, `expected exit 4 for "${output}", got ${res.status}`);
    assert.match(res.stderr, /zero-work guard triggered/);
  }

  const allowed = runVerify(cwd, '--allow-zero-tests', '--', process.execPath, '-e', 'console.log("collected 0 items")');
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.match(allowed.stdout, /verify: OK/);
});

test('verify fails closed (exit 3) on unresolved merge conflicts', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-conflict-');
  t.after(() => cleanup(cwd));
  initRepo(cwd);
  await writeFile(path.join(cwd, 'a.txt'), 'base\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'base');
  git(cwd, 'checkout', '-qb', 'side');
  await writeFile(path.join(cwd, 'a.txt'), 'side\n');
  git(cwd, 'commit', '-qam', 'side');
  git(cwd, 'checkout', '-q', 'main');
  await writeFile(path.join(cwd, 'a.txt'), 'main\n');
  git(cwd, 'commit', '-qam', 'main');
  spawnSync('git', ['merge', 'side'], { cwd, env: fixtureEnv() });

  const res = runVerify(cwd, '--', process.execPath, '-e', 'console.log("pass 1")');
  assert.equal(res.status, 3);
  assert.match(res.stderr, /unresolved merge conflicts/);
});
