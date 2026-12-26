import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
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

test('graph template handles spaces and preserves numbered headings', async t => {
  const root = await makeTmpDir('vskills graph ');
  t.after(() => cleanup(root));
  const script = path.join(root, 'scripts', 'build-graph-index.mjs');
  const context = path.join(root, 'CONTEXT');
  await fs.mkdir(path.dirname(script));
  await fs.copyFile(skillPath(repo, 'setup-obsidian', 'build-graph-index.mjs'), script);
  await fs.mkdir(path.join(context, 'docs/adr'), { recursive: true });
  await fs.writeFile(path.join(context, 'docs/adr/0023.md'), '# 23. Use Foo\n');
  execFileSync(process.execPath, [script]);
  assert.match(await fs.readFile(path.join(context, 'index.md'), 'utf8'), /\|23\. Use Foo\]\]/);
  execFileSync(process.execPath, [script, '--check']);
});
