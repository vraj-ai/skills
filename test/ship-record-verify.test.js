import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmod, symlink, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveCommand } from '../delivery/ship-record/scripts/lib/verify.mjs';
import { cleanup, fixtureEnv, makeTmpDir } from './helpers.js';

const script = fileURLToPath(new URL('../delivery/ship-record/scripts/ship-record.mjs', import.meta.url));
const bin = fileURLToPath(new URL('../bin/vskills.js', import.meta.url));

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
  const env = fixtureEnv();
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, [script, 'verify', ...args], {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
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

  // Real Go output uses "ok  \t<pkg>" (spaces before tab) and may include [no test files] on other packages.
  const mixedGo = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'console.log("?   \\texample.com/empty\\t[no test files]\\nok  \\texample.com/real\\t0.012s")',
  );
  assert.equal(mixedGo.status, 0, mixedGo.stderr);
  assert.match(mixedGo.stdout, /verify: OK/);
});

test('verify fails closed (exit 3) when tracked, untracked, symlink, mode or HEAD state mutates mid-run', async (t) => {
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

  // Untracked file creation, chmod, and symlink retargeting must all be caught.
  const addUntracked = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'require("fs").writeFileSync("extra.sh", "echo hi\\n"); console.log("pass 1");',
  );
  assert.equal(addUntracked.status, 3);

  if (process.platform !== 'win32') {
    await chmod(path.join(cwd, 'extra.sh'), 0o644);
    const chmodMutate = runVerify(
      cwd,
      '--',
      process.execPath,
      '-e',
      'require("fs").chmodSync("extra.sh", 0o755); console.log("pass 1");',
    );
    assert.equal(chmodMutate.status, 3);

    await symlink('target-a', path.join(cwd, 'untracked-link'));
    const retargetLink = runVerify(
      cwd,
      '--',
      process.execPath,
      '-e',
      'const fs = require("fs"); fs.unlinkSync("untracked-link"); fs.symlinkSync("target-b", "untracked-link"); console.log("pass 1");',
    );
    assert.equal(retargetLink.status, 3);
    await unlink(path.join(cwd, 'untracked-link'));
  }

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

test('verify ignores broken textconv drivers and strips inherited GIT_* variables from the child', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-gitenv-');
  const other = await makeTmpDir('vskills-verify-other-');
  t.after(() => cleanup(cwd, other));
  initRepo(cwd);
  initRepo(other);
  await writeFile(path.join(cwd, '.gitattributes'), '*.js diff=broken\n');
  await writeFile(path.join(cwd, 'app.js'), 'export const x = 1;\n');
  git(cwd, 'config', 'diff.broken.textconv', 'nonexistent-textconv-binary');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');
  await writeFile(path.join(other, 'other.js'), 'export const y = 2;\n');
  git(other, 'add', '.');
  git(other, 'commit', '-qm', 'other');

  // With --no-textconv, a broken textconv driver still catches tracked edits.
  const mutated = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'require("fs").writeFileSync("app.js", "export const x = 9;\\n"); console.log("pass 1");',
  );
  assert.equal(mutated.status, 3);

  // Inherited GIT_DIR/GIT_WORK_TREE must not redirect the verified command to another repo.
  git(cwd, 'checkout', '--', 'app.js');
  const redirected = spawnSync(
    process.execPath,
    [
      script,
      'verify',
      '--',
      process.execPath,
      '-e',
      'const cp = require("child_process"); console.log("ROOT=" + cp.execFileSync("git", ["rev-parse", "--show-toplevel"], {encoding:"utf8"}).trim()); console.log("pass 1");',
    ],
    {
      cwd,
      env: { ...fixtureEnv(), GIT_DIR: path.join(other, '.git'), GIT_WORK_TREE: other },
      encoding: 'utf8',
    },
  );
  assert.equal(redirected.status, 0, redirected.stderr);
  assert.ok(!redirected.stdout.includes(other), 'child command escaped into redirected GIT_WORK_TREE');
});

test('verify fails closed (exit 4) on zero-work, empty, or all-skipped runs unless --allow-zero-tests is set', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-zero-');
  t.after(() => cleanup(cwd));
  initRepo(cwd);
  await writeFile(path.join(cwd, 'app.js'), 'export const x = 1;\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');

  for (const output of [
    '',
    'ℹ tests 0\nℹ pass 0',
    'ℹ tests 1\nℹ pass 0\nℹ skipped 1',
    'TAP version 13\n# Subtest: group\n    ok 1 - skipped # SKIP\n    1..1\nok 1 - group\n1..1\n# tests 1\n# pass 0\n# skipped 1\n',
    'TAP version 13\n# Subtest: should pass 1 argument to the callback\nok 1 - should pass 1 argument to the callback # SKIP\n1..1\n# tests 1\n# pass 0\n# skipped 1\n',
    '﹣ should pass 1 argument to the callback (0.1ms) # SKIP\nℹ tests 1\nℹ pass 0\nℹ skipped 1\n',
    'ok  \texample.com/empty\t0.001s [no tests to run]\n',
    'Tests: 0 total',
    'No test files found, exiting with code 0',
    'collected 0 items',
    '0 passing',
    'ran 0 tests',
  ]) {
    const res = runVerify(cwd, '--', process.execPath, '-e', `process.stdout.write(${JSON.stringify(output)})`);
    assert.equal(res.status, 4, `expected exit 4 for "${output}", got ${res.status}`);
    assert.match(res.stderr, /zero-work guard triggered/);
  }

  const allowed = runVerify(cwd, '--allow-zero-tests', '--', process.execPath, '-e', 'process.exit(0)');
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.match(allowed.stdout, /verify: OK/);
});

test('verify flushes >128KB piped stdout completely without truncation', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-large-');
  t.after(() => cleanup(cwd));
  initRepo(cwd);
  await writeFile(path.join(cwd, 'app.js'), 'export const x = 1;\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');

  const res = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'process.stdout.write("A".repeat(200000) + "\\npass 1\\nEND_MARKER\\n")',
  );
  assert.equal(res.status, 0, res.stderr);
  assert.ok(res.stdout.includes('END_MARKER'), 'large piped output was truncated before exit');
  assert.match(res.stdout, /verify: OK/);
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

test('vskills record verify detects an older installed ship-record and tells the user to update', async (t) => {
  const home = await makeTmpDir('vskills-old-record-');
  t.after(() => cleanup(home));
  const legacyDir = path.join(home, '.agents', 'skills', 'ship-record', 'scripts');
  await execFileSync('mkdir', ['-p', legacyDir]);
  await writeFile(path.join(legacyDir, 'ship-record.mjs'), 'console.log("legacy");\n');
  const res = spawnSync(process.execPath, [bin, 'record', 'verify', '--', 'true'], {
    cwd: home,
    env: { ...fixtureEnv(), HOME: home, USERPROFILE: home },
    encoding: 'utf8',
  });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /predates verify — run vskills update/);
});

test('verify fails closed (exit 3) on unreadable untracked files and catches non-UTF-8 untracked mutations', { skip: process.platform === 'win32' }, async (t) => {
  const cwd = await makeTmpDir('vskills-verify-unreadable-');
  t.after(async () => {
    await chmod(path.join(cwd, 'writeonly.txt'), 0o644).catch(() => {});
    await cleanup(cwd);
  });
  initRepo(cwd);
  await writeFile(path.join(cwd, 'app.js'), 'export const x = 1;\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');

  // Non-UTF-8 untracked filename mutation must be hashed and caught.
  const rawName = Buffer.concat([Buffer.from(cwd + path.sep), Buffer.from([0x62, 0x61, 0x64, 0xff, 0x2e, 0x74, 0x78, 0x74])]);
  await writeFile(rawName, 'before\n');
  const mutateNonUtf8 = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'const fs = require("fs"); fs.writeFileSync(Buffer.from([0x62,0x61,0x64,0xff,0x2e,0x74,0x78,0x74]), "after\\n"); console.log("pass 1");',
  );
  assert.equal(mutateNonUtf8.status, 3);
  await unlink(rawName);

  // Write-only untracked file cannot be inspected, so verify must fail closed (exit 3).
  if (process.getuid?.() !== 0) {
    const secretFile = path.join(cwd, 'writeonly.txt');
    await writeFile(secretFile, 'old\n');
    await chmod(secretFile, 0o200);
    const unreadable = runVerify(cwd, '--', process.execPath, '-e', 'console.log("pass 1")');
    assert.equal(unreadable.status, 3);
    assert.match(unreadable.stderr, /cannot read untracked file/);
  }
});

test('verify rejects empty Node test files that register zero test cases', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-empty-node-');
  t.after(() => cleanup(cwd));
  initRepo(cwd);
  await writeFile(path.join(cwd, 'empty.mjs'), 'export const value = 42;\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');

  for (const reporter of ['spec', 'tap']) {
    const res = runVerify(cwd, '--', process.execPath, '--test', `--test-reporter=${reporter}`, 'empty.mjs');
    assert.equal(res.status, 4, `expected exit 4 for empty Node file (${reporter}), got ${res.status}\n${res.stdout}\n${res.stderr}`);
    assert.match(res.stderr, /only loaded file/);
  }
});

test('verify catches mid-run edits inside an already-dirty git submodule', async (t) => {
  const parent = await makeTmpDir('vskills-verify-sub-parent-');
  const subSrc = await makeTmpDir('vskills-verify-sub-src-');
  t.after(() => cleanup(parent, subSrc));

  initRepo(subSrc);
  await writeFile(path.join(subSrc, 'data.txt'), 'v1\n');
  git(subSrc, 'add', '.');
  git(subSrc, 'commit', '-qm', 'sub initial');

  initRepo(parent);
  await writeFile(path.join(parent, 'README.md'), 'parent\n');
  git(parent, 'add', '.');
  git(parent, 'commit', '-qm', 'parent initial');
  git(parent, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', subSrc, 'sub');
  git(parent, 'commit', '-qm', 'add submodule');

  // Make the submodule already dirty before verification starts.
  await writeFile(path.join(parent, 'sub', 'data.txt'), 'dirty-1\n');

  // Rewriting the already-dirty submodule file mid-run must still fail closed (exit 3).
  const res = runVerify(
    parent,
    '--',
    process.execPath,
    '-e',
    'require("fs").writeFileSync("sub/data.txt", "dirty-2\\n"); console.log("pass 1");',
  );
  assert.equal(res.status, 3, res.stdout + res.stderr);
  assert.match(res.stderr, /checkout mutated during verification/);
});

test('resolveCommand maps Windows npm/npx shims directly to node + npm-cli.js without a shell', () => {
  const execPath = 'C:\\Program Files\\nodejs\\node.exe';
  const expectedNpmCli = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js';
  const expectedNpxCli = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npx-cli.js';
  const exists = (p) => p === expectedNpmCli || p === expectedNpxCli;

  assert.deepEqual(
    resolveCommand('npm', ['test', '--', '--grep=a & b'], { platform: 'win32', env: {}, execPath, exists }),
    { cmd: execPath, args: [expectedNpmCli, 'test', '--', '--grep=a & b'] },
  );
  assert.deepEqual(
    resolveCommand('npx', ['@vskills/cli', 'list'], { platform: 'win32', env: {}, execPath, exists }),
    { cmd: execPath, args: [expectedNpxCli, '@vskills/cli', 'list'] },
  );
  assert.deepEqual(
    resolveCommand('npm', ['test'], {
      platform: 'win32',
      env: { npm_execpath: 'C:\\custom\\npm-cli.js' },
      execPath,
      exists: (p) => p === 'C:\\custom\\npm-cli.js',
    }),
    { cmd: execPath, args: ['C:\\custom\\npm-cli.js', 'test'] },
  );
  assert.deepEqual(
    resolveCommand('npm', ['test'], { platform: 'linux', env: {}, execPath: '/usr/bin/node', exists: () => false }),
    { cmd: 'npm', args: ['test'] },
  );
});
