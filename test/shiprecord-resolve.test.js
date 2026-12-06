import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, makeTmpDir } from './helpers.js';
import { resolveShipRecordScript } from '../src/shiprecord.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the installed copy wins over the bundled copy', async () => {
  const tmp = await makeTmpDir('vskills-record-');
  try {
    const installRoot = path.join(tmp, 'agents');
    await fs.mkdir(path.join(installRoot, 'ship-record', 'scripts'), { recursive: true });
    await fs.writeFile(path.join(installRoot, 'ship-record', 'scripts', 'ship-record.mjs'), '// installed\n');
    const resolved = resolveShipRecordScript({ installRoot, repoRoot: repo });
    assert.equal(resolved, path.join(installRoot, 'ship-record', 'scripts', 'ship-record.mjs'));
  } finally {
    await cleanup(tmp);
  }
});

test('the bundled copy is the fallback, and null when neither exists', async () => {
  const tmp = await makeTmpDir('vskills-record-');
  try {
    const installRoot = path.join(tmp, 'agents');
    await fs.mkdir(installRoot, { recursive: true });
    assert.equal(
      resolveShipRecordScript({ installRoot, repoRoot: repo }),
      path.join(repo, 'delivery', 'ship-record', 'scripts', 'ship-record.mjs'),
      'this repo ships the fallback copy',
    );
    assert.equal(resolveShipRecordScript({ installRoot, repoRoot: path.join(tmp, 'empty') }), null);
  } finally {
    await cleanup(tmp);
  }
});

test('vskills record passes arguments through and propagates the exit code', async () => {
  const tmp = await makeTmpDir('vskills-record-cli-');
  try {
    const home = path.join(tmp, 'home');
    await fs.mkdir(path.join(home, '.agents', 'skills'), { recursive: true });
    const env = { ...process.env, HOME: home, USERPROFILE: home };
    // Outside any repository the ship-record script exits 2; a zero would mean
    // the passthrough swallowed the status, and an ENOENT would mean the
    // resolver failed despite the bundled fallback.
    let code;
    try {
      execFileSync(process.execPath, [path.join(repo, 'bin', 'vskills.js'), 'record', 'anything'], { cwd: tmp, env, stdio: 'pipe' });
      code = 0;
    } catch (error) {
      code = error.status;
    }
    assert.equal(code, 2, 'the ship-record script ran and its exit status survived the passthrough');
  } finally {
    await cleanup(tmp);
  }
});
