import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

test('pr-review.yml posts real annotations and never publishes model reasoning', async () => {
  const yml = await fs.readFile(path.join(process.cwd(), 'standalone/pr-review/templates/pr-review.yml'), 'utf8');
  assert.match(yml, /<!-- vskills-pr-review -->/);
  assert.match(yml, /check-runs/);
  assert.match(yml, /output:\{title:/);
  assert.match(yml, /annotations/);
  assert.match(yml, /annotation_level/);
  assert.match(yml, /response_format: \{type: "json_object"\}/);
  assert.doesNotMatch(yml, /message\.reasoning/);
  assert.match(yml, /gh pr comment/);
});

test('review gate honors config and does not execute PR-controlled package scripts', async () => {
  const yml = await fs.readFile(path.join(process.cwd(), 'standalone/pr-review/templates/pr-review.yml'), 'utf8');
  assert.match(yml, /required_confidence/);
  assert.match(yml, /use_status_checks/);
  assert.match(yml, /auto_approve/);
  assert.match(yml, /reviewThreads/);
  assert.doesNotMatch(yml, /npm run lint/);
  assert.doesNotMatch(yml, /npx --yes/);
});
