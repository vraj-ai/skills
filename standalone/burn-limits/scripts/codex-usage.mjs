import { spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

function windowsFor(bucket, now) {
  if (bucket?.limitId !== 'codex' || bucket.rateLimitReachedType != null ||
      (bucket.spendControlReached != null && bucket.spendControlReached !== false)) return null;
  const windows = [];
  for (const window of [bucket.primary, bucket.secondary]) {
    if (window == null) continue;
    const { windowDurationMins: durationMinutes, usedPercent, resetsAt } = window;
    if (!Number.isSafeInteger(durationMinutes) || durationMinutes <= 0 ||
        !Number.isInteger(usedPercent) || usedPercent < 0 || usedPercent >= 100 ||
        !Number.isSafeInteger(resetsAt) || resetsAt * 1000 <= now ||
        resetsAt * 1000 > now + (durationMinutes + 1) * 60000) return null;
    windows.push({ durationMinutes, remainingPercent: 100 - usedPercent,
      resetsAt: new Date(resetsAt * 1000).toISOString() });
  }
  return windows.length ? windows : null;
}

function normalize(result) {
  // Only the backend can confirm that ordinary included usage is allowed.
  if (result?.ordinaryUsageAllowed !== true) return null;
  const now = Date.now();
  const windows = windowsFor(result.rateLimits, now);
  if (!windows) return null;
  if (result.rateLimitsByLimitId != null) {
    const scoped = windowsFor(result.rateLimitsByLimitId.codex, now);
    if (JSON.stringify(scoped) !== JSON.stringify(windows)) return null;
  }
  return { observedAt: new Date(now).toISOString(), windows };
}

// npm installs codex.cmd on Windows, which spawn cannot run without a shell.
// Follow PATH order and run the launcher beside that shim with Node instead.
export function codexCommand(platform = process.platform, searchPath = process.env.PATH, exists = existsSync) {
  if (platform !== 'win32') return ['codex'];
  for (const entry of (searchPath ?? '').split(';')) {
    const dir = entry.replace(/^"(.*)"$/, '$1');
    if (!path.win32.isAbsolute(dir)) continue;
    const native = path.win32.join(dir, 'codex.exe');
    if (exists(native)) return [native];
    const launcher = path.win32.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (exists(path.win32.join(dir, 'codex.cmd')) && exists(launcher)) return [process.execPath, launcher];
  }
  return ['codex'];
}

export function readCodexUsage(start = spawn, timeoutMs = 15000, [command, ...launcher] = codexCommand()) {
  return new Promise((resolve) => {
    const child = start(command, [...launcher, '-c', 'model_provider="openai"', 'app-server'], {
      cwd: homedir(), stdio: ['pipe', 'pipe', 'ignore'],
    });
    const lines = createInterface({ input: child.stdout });
    const timer = setTimeout(fail, timeoutMs);
    let expected = 1;
    function finish(value) {
      if (!expected) return;
      expected = 0;
      clearTimeout(timer);
      lines.close();
      child.stdin.end();
      child.kill('SIGKILL');
      resolve(value);
    }
    function fail() { finish(null); }
    function send(message) { child.stdin.write(JSON.stringify(message) + '\n'); }
    child.on('error', fail);
    child.once('close', fail);
    child.stdin.on('error', fail);
    lines.on('error', fail);
    lines.on('line', (line) => {
      try {
        const { id, result, error, method } = JSON.parse(line);
        if (id === undefined && method) return; // Unsolicited notification.
        if (id !== expected || error || method) return fail();
        if (id === 2) return finish(normalize(result));
        if (typeof result?.userAgent !== 'string') return fail();
        expected = 2;
        send({ method: 'initialized' });
        send({ id: 2, method: 'account/rateLimits/read', params: { excludeResetCreditDetails: true } });
      } catch { fail(); }
    });
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'vskills_usage', version: '0.6.1' } } });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const usage = process.argv.length === 2 && await readCodexUsage().catch(() => null);
  if (usage) console.log(JSON.stringify(usage));
  else {
    console.error('Codex usage unavailable or blocked. Skip extra dispatch.');
    process.exitCode = 1;
  }
}
