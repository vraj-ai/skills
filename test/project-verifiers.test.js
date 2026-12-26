import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fixtureEnv, makeTmpDir, writeSkill } from './helpers.js';

const bin = fileURLToPath(new URL('../bin/vskills.js', import.meta.url));

test('doctor --project finds a verifier the checkout is missing', async (t) => {
  const root = await makeTmpDir('vskills-project-');
  t.after(() => cleanup(root));
  const repo = path.join(root, 'repo');
  await fs.mkdir(repo);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, encoding: 'utf8', env: fixtureEnv() }).trim();
  const doctor = (cwd = repo, env = {}) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [bin, 'doctor', '--project'], {
      cwd, encoding: 'utf8', env: { ...fixtureEnv(), HOME: root, USERPROFILE: root, ...env },
    });
    return { status, stdout, stderr };
  };
  assert.match(doctor().stdout, /not inside a git repository/);
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'one');
  assert.match(doctor().stdout, /no verify-\* skill on any known branch/);

  const missing = doctor(repo, { PATH: root });
  assert.equal(missing.status, 1);
  assert.match(missing.stdout + missing.stderr, /git.*ENOENT|git.*not found/i);

  const broken = path.join(root, 'broken-index');
  await fs.writeFile(broken, 'invalid');
  const failed = doctor(repo, { GIT_INDEX_FILE: broken });
  assert.equal(failed.status, 1);
  assert.match(failed.stdout + failed.stderr, /index file|index signature/i);
  assert.doesNotMatch(failed.stdout, /no verify-|not inside/);

  git('switch', '-q', '-c', 'topic');
  await writeSkill(repo, '.agents/skills/verify-app', { name: 'verify-app' });
  const nested = path.join(repo, 'nested');
  await fs.mkdir(nested);
  assert.equal(doctor(nested).status, 0, 'an uncommitted skill counts from any subdirectory');
  // Project discovery is independent of the personal skill installation.
  const config = path.join(root, '.agents', 'skills', '.vskills-config.json');
  await fs.mkdir(path.dirname(config), { recursive: true });
  for (const contents of ['[]', '"broken"', '{']) {
    await fs.writeFile(config, contents);
    const found = doctor(nested);
    assert.equal(found.status, 0, found.stderr);
    assert.match(found.stdout, /verify-app in this checkout/);
    assert.equal(await fs.readFile(config, 'utf8'), contents);
  }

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

  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/master');
  result = doctor();
  assert.equal(result.status, 0);
  assert.match(result.stdout, /verify-app on origin\/main, missing here/);
});
