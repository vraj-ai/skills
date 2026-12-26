import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanup, makeTmpDir } from './helpers.js';
import { copyPrReview } from '../standalone/pr-review/scripts/copy.mjs';

const skill = path.resolve('standalone/pr-review');
const files = [
  ['templates/pr-review.yml', '.github/workflows/pr-review.yml'],
  ['templates/pr-fix.yml', '.github/workflows/pr-fix.yml'],
  ['templates/prompt/system.md', '.vskills/pr-review/system.md'],
  ['templates/prompt/fix.md', '.vskills/pr-review/fix.md'],
  ['scripts/parse-fix-response.mjs', '.vskills/pr-review/parse-fix-response.mjs'],
  ['scripts/parse-review-config.mjs', '.vskills/pr-review/parse-review-config.mjs'],
  ['templates/review.yml', '.vskills/review.yml'],
];

async function checkInstall(root, results) {
  assert.deepEqual(results, files.map(() => 'installed'));
  for (const [source, target] of files) {
    assert.deepEqual(await fs.readFile(path.join(root, target)), await fs.readFile(path.join(skill, source)), target);
  }
}

test('copy preserves user config and backs up only changed workflows', async (t) => {
  const targetRoot = await makeTmpDir();
  t.after(() => cleanup(targetRoot));
  const backup = path.join(targetRoot, '.vskills-backup');
  const config = path.join(targetRoot, '.vskills/review.yml');
  await checkInstall(targetRoot, await copyPrReview({ targetRoot }));
  await fs.writeFile(config, 'custom config');
  const unchanged = [...Array(6).fill('up-to-date'), 'skipped-exists'];
  assert.deepEqual(await copyPrReview({ targetRoot }), unchanged);
  await assert.rejects(fs.stat(backup), { code: 'ENOENT' });

  const workflow = path.join(targetRoot, '.github/workflows/pr-review.yml');
  await fs.writeFile(workflow, 'custom workflow');
  assert.deepEqual(await copyPrReview({ targetRoot }), ['updated', ...unchanged.slice(1)]);
  const backups = await fs.readdir(backup);
  assert.equal(backups.length, 1);
  assert.match(backups[0], /^pr-review\.yml-/);
  assert.equal(await fs.readFile(path.join(backup, backups[0]), 'utf8'), 'custom workflow');
  assert.deepEqual(await fs.readFile(workflow), await fs.readFile(path.join(skill, 'templates/pr-review.yml')));
  assert.equal(await fs.readFile(config, 'utf8'), 'custom config');
});

test('installed copy CLI runs directly and via symlink in paths with spaces', async (t) => {
  const root = await makeTmpDir('installed skills ');
  t.after(() => cleanup(root));
  const installed = path.join(root, 'pr-review');
  await fs.cp(skill, installed, { recursive: true });
  const cli = path.join(installed, 'scripts/copy.mjs');
  const link = path.join(root, 'linked copy.mjs');
  await fs.symlink(cli, link);
  for (const entry of [cli, link]) {
    const target = path.join(root, path.basename(entry) + ' target');
    const stdout = execFileSync(process.execPath, [entry, target], { cwd: root, encoding: 'utf8' });
    await checkInstall(target, JSON.parse(stdout));
  }
});
