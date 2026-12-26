import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { installLine } from '../src/ui.js';

test('retirements distinguish removal from preserved local edits', () => {
  assert.match(installLine('retired', 'alpha'), /− retired +alpha/);
  assert.match(installLine('retired-skipped-drift', 'beta'), /~ retired-skipped-drift +beta/);
});

test('warnings follow stderr even when stdout is a terminal', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    process.stdout.isTTY = true;
    delete process.env.NO_COLOR;
    const { warningLine } = await import('${new URL('../src/ui.js', import.meta.url)}');
    console.error(warningLine('issue'));
  `], { encoding: 'utf8' });
  assert.equal(result.stderr.trim(), '! issue');
});
