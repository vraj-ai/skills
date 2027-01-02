// Run separately with an installed playwright-core and matching Chromium.
// NODE_PATH=/path/to/node_modules node --test evals/workflow/surface-browser.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { checkCapture } from './surface.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');

test('headless Chromium captures 390 px and rejects an exception raised only on resize', async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  for (const inject of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, offline: true });
    let screenshot;
    const capture = checkCapture(page, async () => {
      await page.setContent(`<script>
        window.onresize = () => {
          if (innerWidth >= 500) return;
          document.title = String(innerWidth);
          if (${inject}) throw Error('mobile resize failed');
        };
      </script>`);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForFunction(() => document.title === '390', null, { timeout: 5000 });
      screenshot = await page.screenshot();
    });
    if (inject) await assert.rejects(capture, /Capture errors: mobile resize failed/);
    else await capture;
    assert.equal(screenshot.readUInt32BE(16), 390); // PNG width
    await page.close();
  }
});
