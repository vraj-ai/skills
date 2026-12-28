import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, makeTmpDir } from './helpers.js';
import { skillPath } from './helpers.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const initializer = skillPath(path.resolve(__dirname, '..'), 'setup-vskills', 'scripts', 'init-context.mjs');

test('context initializer creates the durable project architecture without overwriting it', async () => {
  const projectRoot = await makeTmpDir('vskills-context-');
  try {
    const first = await execFileAsync(process.execPath, [initializer, projectRoot]);
    assert.match(first.stdout, /created\s+AGENTS\.md/);
    // The initializer prints native path separators.
    assert.match(first.stdout, /created\s+CONTEXT[\\/]architecture\.md/);

    const agents = await fs.readFile(path.join(projectRoot, 'AGENTS.md'), 'utf8');
    const architecture = await fs.readFile(path.join(projectRoot, 'CONTEXT', 'architecture.md'), 'utf8');
    assert.match(agents, /CONTEXT\/architecture\.md/);
    assert.doesNotMatch(agents, /references\/profiles\.md/);
    assert.match(architecture, /Locked Decisions/);
    assert.doesNotMatch(architecture, /progress.md|`goals`/);

    await fs.writeFile(path.join(projectRoot, 'AGENTS.md'), 'human instructions\n');
    const second = await execFileAsync(process.execPath, [initializer, projectRoot]);
    assert.match(second.stdout, /preserved\s+AGENTS\.md/);
    assert.equal(await fs.readFile(path.join(projectRoot, 'AGENTS.md'), 'utf8'), 'human instructions\n');
  } finally {
    await cleanup(projectRoot);
  }
});

test('approved profile onboarding names the four daily commands and leaves existing instructions alone', async t => {
  const root = await makeTmpDir('vskills-profile-context-');
  t.after(() => cleanup(root));
  const scaffold = () => execFileAsync(process.execPath, [initializer, root, '--profiles']);
  await scaffold();
  const file = path.join(root, 'AGENTS.md');
  const agents = await fs.readFile(file, 'utf8');
  const reference = await fs.readFile(path.resolve(path.dirname(initializer), '../references/profiles.md'), 'utf8');
  const rule = reference.split('\n').filter(line => line.startsWith('> ')).map(line => line.slice(2)).join('\n');
  assert.match(rule, /references\/profiles\.md/);
  assert.ok(agents.includes(rule));
  assert.match(rule, /solo Small/);
  assert.match(rule, /solo Medium.*defer only the record/);
  assert.match(rule, /immediately with `\/snapshot`/);
  for (const name of ['ship', 'land', 'snapshot', 'resume-work']) assert.ok(agents.includes('/' + name));
  await fs.writeFile(file, 'existing rules\n');
  await scaffold();
  assert.equal(await fs.readFile(file, 'utf8'), 'existing rules\n');
});
