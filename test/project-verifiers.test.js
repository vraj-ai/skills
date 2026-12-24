import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, makeTmpDir, writeSkill } from './helpers.js';

const bin = fileURLToPath(new URL('../bin/vskills.js', import.meta.url));

test('doctor --project finds a verifier the checkout is missing', async (t) => {
  const root = await makeTmpDir('vskills-project-');
  t.after(() => cleanup(root));
  const repo = path.join(root, 'repo');
  await fs.mkdir(repo);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, encoding: 'utf8' }).trim();
  const doctor = (cwd = repo) => {
    const { status, stdout } = spawnSync(process.execPath, [bin, 'doctor', '--project'], {
      cwd, encoding: 'utf8', env: { ...process.env, HOME: root, USERPROFILE: root },
    });
    return { status, stdout };
  };
  assert.equal(doctor().status, 1);
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'one');
  assert.match(doctor().stdout, /no verify-\* skill on any known branch/);

  git('switch', '-q', '-c', 'topic');
  await writeSkill(repo, '.agents/skills/verify-app', { name: 'verify-app' });
  const nested = path.join(repo, 'nested');
  await fs.mkdir(nested);
  assert.equal(doctor(nested).status, 0, 'an uncommitted skill counts from any subdirectory');
  git('add', '.');
  git('commit', '-q', '-m', 'verifier');
  git('switch', '-q', 'main');
  let result = doctor();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /not on the default branch, only verify-app on topic/);

  git('update-ref', 'refs/remotes/origin/main', 'topic');
  result = doctor();
  assert.equal(result.status, 0);
  assert.match(result.stdout, /verify-app on origin\/main, missing here/);
});
