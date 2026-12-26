import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { hashDir } from '../src/hash.js';
import { cleanup, makeTmpDir } from './helpers.js';

test('ordinary files retain the manifest hash in global relative path order', async (t) => {
  const root = await makeTmpDir();
  t.after(() => cleanup(root));
  await fs.mkdir(path.join(root, 'a'));
  const files = [['a.txt', 'first'], [path.join('a', 'b'), 'second'], ['z', 'last']];
  const expected = createHash('sha256');
  for (const [name, body] of files) {
    await fs.writeFile(path.join(root, name), body);
    expected.update(name + '\0' + body + '\0');
  }
  assert.equal(await hashDir(root), expected.digest('hex'));
});

test('hashes link text separately from regular bytes without traversing targets', async (t) => {
  const root = await makeTmpDir();
  t.after(() => cleanup(root));
  const dir = path.join(root, 'tree');
  await fs.mkdir(dir);
  const link = path.join(dir, 'link');
  const empty = await hashDir(dir);
  await fs.symlink('../target', link);
  const dangling = await hashDir(dir);
  assert.notEqual(dangling, empty);
  await fs.writeFile(path.join(root, 'target'), 'external');
  assert.equal(await hashDir(dir), dangling);
  await fs.unlink(link);
  await fs.symlink('link', link);
  assert.notEqual(await hashDir(dir), dangling);
  await fs.unlink(link);
  await fs.writeFile(link, '../target');
  assert.notEqual(await hashDir(dir), dangling);
});
