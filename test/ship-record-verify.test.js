import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmod, mkdir, rm, symlink, unlink, writeFile } from 'node:fs/promises';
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

test('verify rejects empty Node test files (extensionless, spaces, skipped suites) while accepting filename-like real tests', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-empty-node-');
  t.after(() => cleanup(cwd));
  initRepo(cwd);
  await writeFile(path.join(cwd, 'empty file.mjs'), 'export const value = 42;\n');
  await writeFile(path.join(cwd, 'empty'), 'const value = 42;\n');
  await writeFile(path.join(cwd, 'test#1.mjs'), 'export const hashName = 1;\n');
  await mkdir(path.join(cwd, 'app'), { recursive: true });
  await writeFile(path.join(cwd, 'app', 'empty-sub.mjs'), 'export const sub = 1;\n');
  await writeFile(
    path.join(cwd, 'app', 'package.json'),
    JSON.stringify({
      type: 'module',
      scripts: {
        test: `${JSON.stringify(process.execPath)} --test --test-reporter=spec empty-sub.mjs`,
        'test:tap': `${JSON.stringify(process.execPath)} --test --test-reporter=tap empty-sub.mjs`,
      },
    }),
  );
  await writeFile(
    path.join(cwd, 'skip.test.mjs'),
    'import { describe, test } from "node:test";\ndescribe("grp", () => { test.skip("s1", () => {}); });\n',
  );
  await writeFile(
    path.join(cwd, 'real.test.mjs'),
    'import { describe, test } from "node:test";\ndescribe("parser.js", () => { test("loads config.js", () => {}); });\n',
  );
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');

  for (const reporter of ['spec', 'tap']) {
    const emptyOnly = runVerify(cwd, '--', process.execPath, '--test', `--test-reporter=${reporter}`, 'empty file.mjs');
    assert.equal(emptyOnly.status, 4, `expected exit 4 for empty file with spaces (${reporter}): ${emptyOnly.stdout}\n${emptyOnly.stderr}`);
    assert.match(emptyOnly.stderr, /only loaded file/);

    const emptyExtless = runVerify(cwd, '--', process.execPath, '--test', `--test-reporter=${reporter}`, 'empty');
    assert.equal(emptyExtless.status, 4, `expected exit 4 for extensionless empty file (${reporter}): ${emptyExtless.stdout}\n${emptyExtless.stderr}`);
    assert.match(emptyExtless.stderr, /only loaded file/);

    const emptyHash = runVerify(cwd, '--', process.execPath, '--test', `--test-reporter=${reporter}`, 'test#1.mjs');
    assert.equal(emptyHash.status, 4, `expected exit 4 for #-named empty file (${reporter}): ${emptyHash.stdout}\n${emptyHash.stderr}`);
    assert.match(emptyHash.stderr, /only loaded file/);

    const emptyAndSkip = runVerify(
      cwd,
      '--',
      process.execPath,
      '--test',
      `--test-reporter=${reporter}`,
      'empty file.mjs',
      'skip.test.mjs',
    );
    assert.equal(emptyAndSkip.status, 4, `expected exit 4 for empty + skipped suite (${reporter}): ${emptyAndSkip.stdout}\n${emptyAndSkip.stderr}`);
    assert.match(emptyAndSkip.stderr, /only loaded file/);

    const realFilenameTest = runVerify(
      cwd,
      '--',
      process.execPath,
      '--test',
      `--test-reporter=${reporter}`,
      'real.test.mjs',
    );
    assert.equal(realFilenameTest.status, 0, `expected exit 0 for real test named "loads config.js" (${reporter}): ${realFilenameTest.stdout}\n${realFilenameTest.stderr}`);

    const emptyAndReal = runVerify(
      cwd,
      '--',
      process.execPath,
      '--test',
      `--test-reporter=${reporter}`,
      'empty file.mjs',
      'real.test.mjs',
    );
    assert.equal(emptyAndReal.status, 0, `expected exit 0 when real test runs (${reporter}): ${emptyAndReal.stdout}\n${emptyAndReal.stderr}`);
  }

  for (const scriptName of ['test', 'test:tap']) {
    const prefixEmpty = runVerify(cwd, '--', 'npm', '--prefix', 'app', 'run', scriptName);
    assert.equal(prefixEmpty.status, 4, `expected exit 4 for npm --prefix app run ${scriptName}: ${prefixEmpty.stdout}\n${prefixEmpty.stderr}`);
    assert.match(prefixEmpty.stderr, /only loaded file/);
  }

  // Named npm workspaces with brace/single-char globs ({packages,apps}/*, extra/pkg-?)
  // plus scoping so unselected workspaces cannot cause false rejections.
  await mkdir(path.join(cwd, 'packages', 'pkg-a'), { recursive: true });
  await mkdir(path.join(cwd, 'apps', 'web'), { recursive: true });
  await mkdir(path.join(cwd, 'extra', 'pkg-1'), { recursive: true });
  await writeFile(
    path.join(cwd, 'package.json'),
    JSON.stringify({ name: 'root', private: true, workspaces: ['{packages,apps}/*', 'extra/pkg-?'] }),
  );
  await writeFile(path.join(cwd, 'packages', 'pkg-a', 'empty-ws.mjs'), 'export const ws = 1;\n');
  await writeFile(
    path.join(cwd, 'packages', 'pkg-a', 'package.json'),
    JSON.stringify({
      name: 'fixture-pkg',
      type: 'module',
      scripts: {
        test: `${JSON.stringify(process.execPath)} --test --test-reporter=spec empty-ws.mjs`,
        'test:tap': `${JSON.stringify(process.execPath)} --test --test-reporter=tap empty-ws.mjs`,
      },
    }),
  );
  await writeFile(path.join(cwd, 'apps', 'web', 'schema.json'), '{}\n');
  await writeFile(
    path.join(cwd, 'apps', 'web', 'package.json'),
    JSON.stringify({ name: 'web-app', type: 'module', scripts: {} }),
  );
  await writeFile(path.join(cwd, 'extra', 'pkg-1', 'empty-q.mjs'), 'export const q = 1;\n');
  await writeFile(
    path.join(cwd, 'extra', 'pkg-1', 'package.json'),
    JSON.stringify({
      name: 'q-pkg',
      type: 'module',
      scripts: {
        test: `${JSON.stringify(process.execPath)} --test --test-reporter=spec empty-q.mjs`,
        'test:tap': `${JSON.stringify(process.execPath)} --test --test-reporter=tap empty-q.mjs`,
      },
    }),
  );
  await writeFile(
    path.join(cwd, 'schema.test.mjs'),
    'import { test } from "node:test";\ntest("schema.json", () => {});\n',
  );
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'add workspaces');

  for (const args of [
    ['npm', 'test', '--workspace=fixture-pkg'],
    ['npm', 'run', 'test:tap', '--workspace=fixture-pkg'],
    ['npm', 'test', '--workspace=packages'],
    ['npm', 'run', 'test:tap', '-w', './packages'],
    ['npm', 'test', '--workspace=q-pkg'],
    ['npm', 'run', 'test:tap', '--workspace=q-pkg'],
    ['npm', 'test', '--workspaces', '--if-present'],
    ['npm', 'test', '--workspaces=true', '--if-present'],
    ['npm', 'run', 'test:tap', '--workspaces', '--if-present'],
  ]) {
    const wsEmpty = runVerify(cwd, '--', ...args);
    assert.equal(wsEmpty.status, 4, `expected exit 4 for ${args.join(' ')}: ${wsEmpty.stdout}\n${wsEmpty.stderr}`);
    assert.match(wsEmpty.stderr, /only loaded file/);
  }

  // Unselected workspace file (apps/web/schema.json) must not reject root test named "schema.json".
  for (const reporter of ['spec', 'tap']) {
    const rootSchemaTest = runVerify(cwd, '--', process.execPath, '--test', `--test-reporter=${reporter}`, 'schema.test.mjs');
    assert.equal(rootSchemaTest.status, 0, `expected exit 0 for root test named schema.json (${reporter}): ${rootSchemaTest.stdout}\n${rootSchemaTest.stderr}`);
  }
});

test('verify catches mid-run edits and pre-existing mode changes on --assume-unchanged and --skip-worktree files', async (t) => {
  const cwd = await makeTmpDir('vskills-verify-assume-');
  t.after(() => cleanup(cwd));
  initRepo(cwd);
  await writeFile(path.join(cwd, 'a.txt'), 'v1\n');
  await writeFile(path.join(cwd, 'b.txt'), 'v1\n');
  await writeFile(path.join(cwd, 'c.sh'), 'echo ok\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'initial');
  git(cwd, 'update-index', '--assume-unchanged', 'a.txt');
  git(cwd, 'update-index', '--skip-worktree', 'b.txt');
  git(cwd, 'update-index', '--assume-unchanged', 'c.sh');

  if (process.platform !== 'win32') {
    await chmod(path.join(cwd, 'c.sh'), 0o755);
    const modeDirty = runVerify(cwd, '--', process.execPath, '-e', 'console.log("pass 1")');
    assert.equal(modeDirty.status, 0, modeDirty.stderr);
    assert.match(modeDirty.stdout, /clean=false/);
    await chmod(path.join(cwd, 'c.sh'), 0o644);
  }

  // Replacing a tracked regular file with an empty directory under hidden-index flags must report clean=false.
  await unlink(path.join(cwd, 'c.sh'));
  await mkdir(path.join(cwd, 'c.sh'));
  const dirReplace = runVerify(cwd, '--', process.execPath, '-e', 'console.log("pass 1")');
  assert.equal(dirReplace.status, 0, dirReplace.stderr);
  assert.match(dirReplace.stdout, /clean=false/);
  await rm(path.join(cwd, 'c.sh'), { recursive: true, force: true });
  await writeFile(path.join(cwd, 'c.sh'), 'echo ok\n');

  const editAssume = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'require("fs").writeFileSync("a.txt", "v2\\n"); console.log("pass 1");',
  );
  assert.equal(editAssume.status, 3, editAssume.stdout + editAssume.stderr);
  assert.match(editAssume.stderr, /checkout mutated during verification/);

  // Already-modified assume-unchanged file must report clean=false even on a stable run.
  const stableDirty = runVerify(cwd, '--', process.execPath, '-e', 'console.log("pass 1")');
  assert.equal(stableDirty.status, 0, stableDirty.stderr);
  assert.match(stableDirty.stdout, /clean=false/);

  const editSkipWorktree = runVerify(
    cwd,
    '--',
    process.execPath,
    '-e',
    'require("fs").writeFileSync("b.txt", "v2\\n"); console.log("pass 1");',
  );
  assert.equal(editSkipWorktree.status, 3, editSkipWorktree.stdout + editSkipWorktree.stderr);
});

test('verify catches mid-run edits inside submodules even when inactive, missing .gitmodules, or path has parentheses', async (t) => {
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
  git(parent, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', subSrc, 'vendor (1)/sub');
  git(parent, 'commit', '-qm', 'add submodule');

  const subFile = 'vendor (1)/sub/data.txt';
  await writeFile(path.join(parent, subFile), 'dirty-1\n');

  // 1. Standard dirty submodule with parentheses in path.
  const dirtyEdit = runVerify(
    parent,
    '--',
    process.execPath,
    '-e',
    `require("fs").writeFileSync(${JSON.stringify(subFile)}, "dirty-2\\n"); console.log("pass 1");`,
  );
  assert.equal(dirtyEdit.status, 3, dirtyEdit.stdout + dirtyEdit.stderr);

  // 2. Populated submodule with submodule.<name>.active=false.
  git(parent, 'config', 'submodule.vendor (1)/sub.active', 'false');
  const inactiveEdit = runVerify(
    parent,
    '--',
    process.execPath,
    '-e',
    `require("fs").writeFileSync(${JSON.stringify(subFile)}, "dirty-3\\n"); console.log("pass 1");`,
  );
  assert.equal(inactiveEdit.status, 3, inactiveEdit.stdout + inactiveEdit.stderr);

  // 3. Populated gitlink after .gitmodules is deleted.
  await unlink(path.join(parent, '.gitmodules'));
  const noGitmodulesEdit = runVerify(
    parent,
    '--',
    process.execPath,
    '-e',
    `require("fs").writeFileSync(${JSON.stringify(subFile)}, "dirty-4\\n"); console.log("pass 1");`,
  );
  assert.equal(noGitmodulesEdit.status, 3, noGitmodulesEdit.stdout + noGitmodulesEdit.stderr);
});

test('resolveCommand maps Windows npm/npx shims safely without hijacking explicit paths or non-npm runners', () => {
  const execPath = 'C:\\Program Files\\nodejs\\node.exe';
  const expectedNpmCli = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js';
  const expectedNpxCli = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npx-cli.js';
  const pinnedNpmCli = 'C:\\pinned\\node_modules\\npm\\bin\\npm-cli.js';
  const exists = (p) => p === expectedNpmCli || p === expectedNpxCli;

  assert.deepEqual(
    resolveCommand('npm', ['test', '--', '--grep=a & b'], { platform: 'win32', env: {}, execPath, exists }),
    { cmd: execPath, args: [expectedNpmCli, 'test', '--', '--grep=a & b'] },
  );
  assert.deepEqual(
    resolveCommand('npx', ['@vskills/cli', 'list'], { platform: 'win32', env: {}, execPath, exists }),
    { cmd: execPath, args: [expectedNpxCli, '@vskills/cli', 'list'] },
  );
  // Ignores non-npm npm_execpath (e.g. yarn.js) when explicit `npm` is requested.
  assert.deepEqual(
    resolveCommand('npm', ['test'], {
      platform: 'win32',
      env: { npm_execpath: 'C:\\tools\\yarn.js' },
      execPath,
      exists: (p) => p === 'C:\\tools\\yarn.js' || p === expectedNpmCli,
    }),
    { cmd: execPath, args: [expectedNpmCli, 'test'] },
  );
  // Uses npm_execpath with its sibling node.exe when present, falling back to execPath otherwise.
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
    resolveCommand('npm', ['test'], {
      platform: 'win32',
      env: { npm_execpath: 'C:\\pinned\\node_modules\\npm\\bin\\npm-cli.js' },
      execPath,
      exists: (p) => p === 'C:\\pinned\\node_modules\\npm\\bin\\npm-cli.js' || p === 'C:\\pinned\\node.exe',
    }),
    { cmd: 'C:\\pinned\\node.exe', args: ['C:\\pinned\\node_modules\\npm\\bin\\npm-cli.js', 'test'] },
  );
  // Respects explicit paths: never replaces C:/pinned/npm.cmd with Node's bundled npm.
  assert.deepEqual(
    resolveCommand('C:/pinned/npm.cmd', ['test'], { platform: 'win32', env: {}, execPath, exists }),
    { cmd: 'C:/pinned/npm.cmd', args: ['test'] },
  );
  // Resolves explicit path to its own sibling node.exe + npm-cli.js when present.
  const pinnedNode = 'C:\\pinned\\node.exe';
  assert.deepEqual(
    resolveCommand('C:/pinned/npm.cmd', ['test'], {
      platform: 'win32',
      env: {},
      execPath,
      exists: (p) => p === pinnedNpmCli || p === pinnedNode || p === expectedNpmCli,
    }),
    { cmd: pinnedNode, args: [pinnedNpmCli, 'test'] },
  );
  // Pairs PATH-selected npm with its sibling node.exe when present.
  assert.deepEqual(
    resolveCommand('npm', ['test'], {
      platform: 'win32',
      env: { PATH: 'C:\\pinned;C:\\Program Files\\nodejs' },
      execPath,
      exists: (p) => p === pinnedNpmCli || p === pinnedNode || p === expectedNpmCli,
    }),
    { cmd: pinnedNode, args: [pinnedNpmCli, 'test'] },
  );
  // Never rewrites drive-relative Windows paths like C:npm.cmd.
  assert.deepEqual(
    resolveCommand('C:npm.cmd', ['test'], {
      platform: 'win32',
      env: {},
      execPath,
      exists: () => true,
    }),
    { cmd: 'C:npm.cmd', args: ['test'] },
  );
  assert.deepEqual(
    resolveCommand('npm', ['test'], { platform: 'linux', env: {}, execPath: '/usr/bin/node', exists: () => false }),
    { cmd: 'npm', args: ['test'] },
  );
});
