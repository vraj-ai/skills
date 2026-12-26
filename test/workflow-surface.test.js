import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { createServer } from 'node:http';
import { checkCapture, checkServedLinks, reviewWithRetry } from '../evals/workflow/surface.mjs';

test('a link added only to the served page exposes the destination and 404', async t => {
  const source = '<a href="/guide">Guide</a>';
  let served = source;
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(req.url);
    if (req.url === '/') return res.end(served);
    if (req.url !== '/guide') res.statusCode = 404;
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections?.();
  });
  const { port } = server.address();
  await checkServedLinks(port);
  assert.deepEqual(requests, ['/', '/guide']);
  served = source + '<a href="/missing">Missing</a>';
  await assert.rejects(checkServedLinks(port), { message: `http://127.0.0.1:${port}/missing returned 404` });
});

test('capture observes late console and page errors through the final screenshot (event replay)', async () => {
  const page = new EventEmitter();
  await checkCapture(page, async () => page.emit('console', { type: () => 'info' }));
  await assert.rejects(checkCapture(page, async () => {
    await Promise.resolve();
    page.emit('pageerror', Error('resize at 390'));
    page.emit('console', { type: () => 'error', text: () => 'paint failed' });
  }), /Capture errors: resize at 390, paint failed/);
  assert.deepEqual(page.eventNames(), []);
});

const original = { pr: 7, base: 'main', head: 'abc', eligible: true };
const moved = { ...original, base: 'release' };

async function retry(afterTimeout, afterReview) {
  const reads = [original, afterTimeout, afterReview];
  const calls = [];
  const result = await reviewWithRetry(() => reads.shift(), target => {
    calls.push(target);
    if (calls.length === 1) throw Object.assign(Error('timeout'), { code: 'ETIMEDOUT' });
    return 9;
  });
  return { calls, ...result };
}

test('retry reviews the refreshed base and keeps the result if still current', async () => {
  assert.deepEqual(await retry(moved, moved), {
    calls: [original, moved], evidence: { target: moved, score: 9 }, decision: 9,
  });
});

test('lost eligibility prevents a retry', async () => {
  assert.deepEqual(await retry({ ...original, eligible: false }), { calls: [original], decision: null });
});

test('retarget during review preserves evidence but invalidates the score', async () => {
  assert.deepEqual(await retry(original, moved), {
    calls: [original, original], evidence: { target: original, score: 9 }, decision: null,
  });
});
