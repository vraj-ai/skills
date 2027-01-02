import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { cleanup, makeTmpDir, skillPath } from './helpers.js';

const repo = fileURLToPath(new URL('..', import.meta.url));

test('context initializer rejects unknown flags and extra directories before writing', async t => {
  const cwd = await makeTmpDir('vskills-context-');
  t.after(() => cleanup(cwd));
  const script = skillPath(repo, 'setup-vskills', 'scripts', 'init-context.mjs');
  for (const args of [['--profile', 'project'], ['--help'], ['one', 'two']]) {
    assert.throws(() => execFileSync(process.execPath, [script, ...args], { cwd, stdio: 'pipe' }), /usage: init-context/);
  }
  assert.deepEqual(await fs.readdir(cwd), []);
});
