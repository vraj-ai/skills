import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { cleanup, makeTmpDir } from './helpers.js';

const bin = fileURLToPath(new URL('../bin/vskills.js', import.meta.url));

for (const [args, diagnostic] of [
  [['init', 'ship'], /unexpected argument.*ship/],
  [['init', '--only', 'grill', 'debug'], /unexpected argument.*debug/],
  [['init', '--only', '--all'], /--only requires/],
  [['init', '--only=grill', '--only=debug'], /one selection/],
  [['add', '--force', 'grill'], /unknown option.*--force/],
  [['update', 'grill', '--froce'], /unknown option.*--froce/],
]) {
  test(`${args.join(' ')} fails before changing the installation`, async (t) => {
    const home = await makeTmpDir();
    t.after(() => cleanup(home));
    const result = spawnSync(process.execPath, [bin, ...args], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, diagnostic);
    assert.deepEqual(await readdir(home), []);
  });
}
