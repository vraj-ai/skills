import { execFileSync, spawnSync } from 'node:child_process';
import { cleanup, makeTmpDir } from './helpers.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverSkills } from '../src/discovery.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function skillNames(root) {
  const names = [];
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const child = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(child);
      else if (entry.name === 'SKILL.md') names.push(path.basename(dir));
    }
  }
  await walk(root);
  return names;
}

test('vendored third-party packs are present and stay outside the vskills catalogue', async () => {
  const matt = await skillNames(path.join(repo, 'third-party/mattpocock/skills'));
  const addy = await skillNames(path.join(repo, 'third-party/addyosmani/skills'));
  const design = await fs.readFile(path.join(repo, 'third-party/frontend-design/SKILL.md'), 'utf8');

  assert.equal(matt.length, 38);
  assert.ok(matt.includes('ask-matt'));
  assert.equal(addy.length, 25);
  assert.ok(addy.includes('frontend-ui-engineering'));
  assert.ok(design.includes('name: frontend-design'));
  assert.ok(design.split('\n').length > 40, 'frontend-design needs a real body');
  assert.equal(matt.includes('design-an-interface'), false);
  assert.equal(addy.includes('design-an-interface'), false);

  const { skills, warnings } = await discoverSkills(repo);
  assert.deepEqual(warnings, []);
  for (const name of [...matt, ...addy, 'frontend-design']) {
    assert.equal(skills.has(name), false, `${name} must not join the vskills catalogue`);
  }
});

test('wizard preserves env on filter failure and handles replacing the only key', { skip: process.platform === 'win32' }, async (t) => {
  const cwd = await makeTmpDir();
  t.after(() => cleanup(cwd));
  const file = path.join(cwd, '.env');
  const template = await fs.readFile(path.join(repo, 'third-party/mattpocock/skills/engineering/wizard/template.sh'), 'utf8');
  const library = template.split('# STAGES:')[0];
  const run = (setup) => spawnSync('bash', ['-c', library + setup + '\nwrite_env NEW value'], {
    cwd, encoding: 'utf8', env: { ...process.env, ENV_FILE: file },
  });
  await fs.writeFile(file, 'OLD=keep\n');
  const failed = run('grep() { return 2; }');
  assert.equal(failed.status, 2, failed.stderr);
  assert.equal(await fs.readFile(file, 'utf8'), 'OLD=keep\n');
  await fs.writeFile(file, 'NEW=replace\n');
  const replaced = run('');
  assert.equal(replaced.status, 0, replaced.stderr);
  assert.equal(await fs.readFile(file, 'utf8'), "NEW='value'\n");
});

test('the reference floor guard accepts its own installation and reports violations without source text', async (t) => {
  const cwd = await makeTmpDir();
  t.after(() => cleanup(cwd));
  const doc = await fs.readFile(path.join(repo, 'third-party/addyosmani/skills/constraint-driven-development/references/floor-guard.md'), 'utf8');
  const guard = doc.split('```js\n')[1].split('\n```')[0];
  execFileSync('git', ['init', '-q'], { cwd });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'base'], { cwd });
  await fs.writeFile(path.join(cwd, 'guard.mjs'), guard);
  const run = () => spawnSync(process.execPath, ['guard.mjs', '--base', 'HEAD'], { cwd, encoding: 'utf8' });
  const clean = run();
  assert.equal(clean.status, 0, clean.stderr);
  await fs.writeFile(path.join(cwd, 'example.js'), '// TODO synthetic_marker\n');
  const violation = run();
  assert.equal(violation.status, 1);
  assert.match(violation.stderr, /unfinished-work.*example\.js/);
  assert.doesNotMatch(violation.stderr + violation.stdout, /synthetic_marker/);
});
