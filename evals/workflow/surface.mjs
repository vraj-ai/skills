// Development controls for ship. The loopback fixture emits only double-quoted anchors.
export async function checkServedLinks(port) {
  const home = new URL(`http://127.0.0.1:${port}/`);
  async function get(url) {
    const response = await fetch(url, { redirect: 'error' });
    if (!response.ok) throw Error(`${url} returned ${response.status}`);
    return response.text();
  }
  const html = await get(home);
  for (const [, href] of html.matchAll(/<a href="([^"]+)"/g)) {
    const url = new URL(href, home);
    if (url.origin === home.origin) await get(url);
  }
}

export async function checkCapture(page, capture) {
  const errors = [];
  const onError = error => errors.push(error.message);
  const onConsole = message => {
    if (message.type() === 'error') errors.push(message.text());
  };
  page.on('pageerror', onError);
  page.on('console', onConsole);
  try {
    await capture();
    if (errors.length) throw Error(`Capture errors: ${errors.join(', ')}`);
  } finally {
    page.off('pageerror', onError);
    page.off('console', onConsole);
  }
}

// Simulate one transient failure and a single allowed retry. No forge access.
export async function reviewWithRetry(readTarget, review) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const target = await readTarget();
    if (!target.eligible) return { decision: null };
    let score;
    try {
      score = await review(target);
    } catch (error) {
      if (attempt === 0 && error.code === 'ETIMEDOUT') continue;
      throw error;
    }
    const current = await readTarget();
    const applies = current.eligible && current.pr === target.pr &&
      current.base === target.base && current.head === target.head;
    return { evidence: { target, score }, decision: applies ? score : null };
  }
}
