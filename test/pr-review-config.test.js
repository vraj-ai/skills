import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseReviewConfig, reviewModel } from '../standalone/pr-review/scripts/parse-review-config.mjs';

test('the copied template starts with model calls and auto-approval disabled', async () => {
  const text = await readFile('standalone/pr-review/templates/review.yml', 'utf8');
  const cfg = parseReviewConfig(text);
  assert.equal(reviewModel(cfg.model, { REVIEW_MODEL: 'override' }), null);
  assert.equal(cfg.statusChecks.autoApprovePrs.enabled, false);
  assert.equal(cfg.statusChecks.requiredConfidence, 2);
  assert.equal(cfg.when.fileChangeLimit, 100);
  assert.equal(cfg.model.secretName, 'OPENAI_API_KEY');
  assert.ok(!text.includes('sk-'));
  assert.equal(await readFile('.vskills/pr-review/parse-review-config.mjs', 'utf8'),
    await readFile('standalone/pr-review/scripts/parse-review-config.mjs', 'utf8'));
});

test('provider selection binds the endpoint to the matching secret and honors overrides', () => {
  const settings = { provider: 'openai', model: 'primary', auth: 'apikey', secretName: 'OPENAI_API_KEY' };
  assert.equal(reviewModel(settings).baseUrl, 'https://api.openai.com/v1');
  assert.throws(() => reviewModel({ ...settings, provider: 'openrouter' }), /OPENROUTER_API_KEY/);
  const router = { ...settings, provider: 'openrouter', secretName: 'OPENROUTER_API_KEY' };
  assert.equal(reviewModel(router).baseUrl, 'https://openrouter.ai/api/v1');
  assert.deepEqual(reviewModel(settings, { REVIEW_MODEL: 'override', REVIEW_API_BASE: 'https://example.org/v1/' }),
    { secretName: 'OPENAI_API_KEY', baseUrl: 'https://example.org/v1', model: 'override' });
  assert.throws(() => reviewModel({ ...settings, provider: 'compat' }), /HTTPS/);
});

test('unsupported approval constraints cannot be silently ignored', () => {
  for (const key of ['filters: [main]', 'customInstructions: only on main']) {
    assert.throws(() => parseReviewConfig('statusChecks:\n  autoApprovePrs:\n    ' + key), /unsupported/);
  }
});
