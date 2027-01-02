import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverSkills } from '../src/discovery.js';
import { parseFrontmatter } from '../src/frontmatter.js';
import { skillPath } from './helpers.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pstackCommit = '3f7f415a493a0d5d42c8a178469f0146e8e7f6a1';
const openaiCommit = '49f948faa9258a0c61caceaf225e179651397431';

test('vframe ships with MIT license and discoverable operational body', async () => {
  const { skills, warnings } = await discoverSkills(path.join(repo, 'standalone'));
  assert.deepEqual(warnings, []);
  assert.ok(skills.has('vframe'));

  const content = await fs.readFile(skillPath(repo, 'vframe', 'SKILL.md'), 'utf8');
  const { data, body } = parseFrontmatter(content);
  assert.equal(data.name, 'vframe');
  assert.ok(body.trim().length > 80);

  const license = await fs.readFile(skillPath(repo, 'vframe', 'LICENSE'), 'utf8');
  assert.match(license, /MIT License/);
});

test('provenance document pins external sources and promises no vendored-text dependency', async () => {
  const provenance = await fs.readFile(path.join(repo, 'VENDORED.md'), 'utf8');
  assert.match(provenance, new RegExp(pstackCommit));
  assert.match(provenance, new RegExp(openaiCommit));
  assert.match(provenance, /cursor\/plugins/);
  assert.match(provenance, /openai\/skills/);
  assert.match(provenance, /MIT/i);
  assert.match(provenance, /No external source text is a dependency/);
});
