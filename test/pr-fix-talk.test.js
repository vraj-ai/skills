import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

test('pr-fix.yml Collect has GH_TOKEN and fetches base', async () => {
  const yml = await fs.readFile(path.join(process.cwd(), 'standalone/pr-review/templates/pr-fix.yml'), 'utf8');
  const collect = yml.split("      - name: Collect context for fix\n")[1]?.split("      - name:")[0];
  assert.ok(collect);
  assert.match(collect, /^          GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}$/m);
  assert.match(collect, /^          BASE_REF: \$\{\{ steps\.pr\.outputs\.base \}\}$/m);
  assert.match(collect, /^          git fetch origin "\$BASE_REF"$/m);
});

test('pr-fix.yml requires structured replies and never reads model reasoning', async () => {
  const yml = await fs.readFile(path.join(process.cwd(), 'standalone/pr-review/templates/pr-fix.yml'), 'utf8');
  assert.match(yml, /response_format: \{type: "json_object"\}/);
  assert.match(yml, /max_tokens: 3500/);
  assert.match(yml, /parse-fix-response\.mjs/);
  assert.doesNotMatch(yml, /message\.reasoning/);
  assert.match(yml, /Call fix LLM \(talk \+ patch\)/);
});

test('pr-fix.yml does not contain literal No auto-fixable copy-paste', async () => {
  const yml = await fs.readFile(path.join(process.cwd(), 'standalone/pr-review/templates/pr-fix.yml'), 'utf8');
  assert.ok(!yml.includes('No auto-fixable changes found. Copy-paste prompt:\\n'), 'should not have old literal');
});

test('prompt fix.md requires reply+patch without exposing reasoning', async () => {
  const md = await fs.readFile(path.join(process.cwd(), 'standalone/pr-review/templates/prompt/fix.md'), 'utf8');
  assert.match(md, /reply/);
  assert.match(md, /patch/);
  assert.match(md, /Never put analysis, planning, hidden reasoning/);
});
