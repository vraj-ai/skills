import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { skillPath } from './helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(__dirname, '..');

async function read(...parts) {
  return fs.readFile(path.join(repo, ...parts), 'utf8');
}

async function readSkill(name, ...parts) {
  return fs.readFile(skillPath(repo, name, ...parts), 'utf8');
}

test('local snapshot and explicit push/merge delivery remain separate contracts', async () => {
  const [snapshot, readme] = await Promise.all([
    readSkill('snapshot', 'SKILL.md'),
    read('README.md'),
  ]);

  assert.match(snapshot, /without committing, pushing, merging/i);
  assert.match(snapshot, /explicit push authority and remote SHA verification/i);
  assert.match(readme, /snapshot`.*no push authority/i);
});
