import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, makeTmpDir, skillPath } from './helpers.js';

const checker = skillPath(fileURLToPath(new URL('..', import.meta.url)), 'ship-record', 'scripts', 'ship-record.mjs');

test('reconcile closes only records whose whole work has merged', { skip: process.platform === 'win32' }, async (t) => {
  const root = await makeTmpDir('vskills-reconcile-');
  t.after(() => cleanup(root));
  const repo = path.join(root, 'repo');
  const fakeBin = path.join(root, 'bin');
  await fs.mkdir(repo);
  await fs.mkdir(fakeBin);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, encoding: 'utf8' }).trim();
  const commit = (message) => { git('commit', '-q', '--allow-empty', '-m', message); return git('rev-parse', 'HEAD'); };
  git('init', '-q', '-b', 'main');
  commit('base');
  git('switch', '-q', '-c', 'work');
  const recorded = commit('recorded');
  const mergedHead = commit('merged');

  const pull = (state, head, base = 'main') => ({ base: { ref: base, repo: { default_branch: 'main' } }, merged: state === 'merged', state: state === 'open' ? 'open' : 'closed', head: { sha: head }, merged_at: state === 'merged' ? '2026-12-13T03:12:18Z' : null });
  await fs.writeFile(path.join(root, 'pulls.json'), JSON.stringify({
    1: pull('merged', mergedHead), 2: pull('open', mergedHead), 3: pull('closed', mergedHead), 5: 'down', 6: pull('merged', mergedHead, 'integration'), 7: { ...pull('merged', mergedHead), touch: true },
  }));
  await fs.writeFile(path.join(fakeBin, 'gh'), `#!${process.execPath}
const args = process.argv.slice(2);
if (args[0] === 'repo') { console.log('o/r'); process.exit(0); }
const [, repo, number] = args[1].match(/^repos\\/(.+)\\/pulls\\/(\\d+)$/);
const pull = (repo === 'o/r' || repo === 'x/y' && number === '2') && JSON.parse(require('fs').readFileSync(${JSON.stringify(path.join(root, 'pulls.json'))}, 'utf8'))[number];
if (!pull) { console.error('gh: Not Found (HTTP 404)'); process.exit(1); }
if (pull === 'down') { console.error('connection reset'); process.exit(1); }
if (pull.touch) require('fs').appendFileSync('.git/vskills/ship/raced.md', 'newer note\\n');
console.log(JSON.stringify(pull));
`, { mode: 0o755 });

  const dir = path.join(repo, '.git', 'vskills', 'ship');
  await fs.mkdir(dir, { recursive: true });
  const write = (slug, body, phase = 'land', head = recorded) => fs.writeFile(path.join(dir, `${slug}.md`),
    `# ${slug}\n\n- Phase: ${phase}\n- Size: medium\n- Updated: 2026-12-13T00:00:00Z, work at ${head}, ${repo}\n- Next: Maintainer merges.\n\n## Work\n${body}\n`);
  const read = (slug) => fs.readFile(path.join(dir, `${slug}.md`), 'utf8');
  const run = (...args) => {
    const result = spawnSync(process.execPath, [checker, 'reconcile', ...args], {
      cwd: repo, encoding: 'utf8', env: { ...process.env, PATH: `${fakeBin}${path.delimiter}${process.env.PATH}` },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  };

  await write('merged', 'PR #1 for issue #84.');
  await write('partial', 'PR #1, then #2.');
  await write('abandoned', 'https://github.com/o/r/pull/3');
  await write('elsewhere', 'PR #1 and https://github.com/x/y/pull/1');
  await write('qualified', 'PR #1 and x/y#2');
  await write('bare', 'PR #1\n| Issue | Branch | PR | Head | Verification | State |\n| 12 | feat | 2 | abc1234 | tests | open |');
  await write('unlinked', 'Nothing opened yet.');
  await write('building', 'PR #1', 'build');

  const preview = run('--dry-run');
  assert.equal(preview.status, 0, preview.output);
  assert.match(preview.output, /merged {2}would close/);
  assert.match(await read('merged'), /Phase: land/);

  const { status, output } = run();
  assert.equal(status, 0, output);
  assert.match(output, /merged {2}closed {2}Complete\. #1 merged 2026-12-13\./);
  assert.match(await read('merged'), /- Phase: done\n[\s\S]*- Next: Complete\. #1 merged/);
  assert.match(output, /partial {2}open {2}PR #2 is open/);
  assert.match(output, /abandoned {2}open {2}PR #3 is closed without merging/);
  assert.match(output, /elsewhere {2}open {2}PR x\/y#1 was not found/);
  assert.match(output, /qualified {2}open {2}PR x\/y#2 is open/);
  assert.match(output, /bare {2}open {2}PR #2 is open/);
  assert.match(output, /unlinked {2}open {2}no PR recorded/);
  assert.match(await read('building'), /Phase: build/);

  await write('offtrunk', 'PR #6');
  assert.match(run('offtrunk').output, /PR #6 merged into integration, not the default branch/);
  await write('raced', 'PR #7');
  assert.match(run('raced').output, /record changed during the lookup/);
  assert.match(await read('raced'), /Phase: land[\s\S]*newer note/);

  await write('down', 'PR #1 and PR #5');
  assert.equal(run('down').status, 1, 'a failed lookup is not an answer');
  assert.match(await read('down'), /Phase: land/);

  await write('later', 'PR #1');
  await fs.writeFile(path.join(repo, 'draft.txt'), 'unsaved');
  assert.match(run('later').output, /uncommitted edits/);
  await fs.rm(path.join(repo, 'draft.txt'));
  git('switch', '-q', 'main');
  git('worktree', 'add', '-q', path.join(root, 'old'), 'work');
  git('worktree', 'move', path.join(root, 'old'), path.join(root, 'new'));
  await fs.writeFile(path.join(root, 'new', 'draft.txt'), 'unsaved');
  assert.match(run('later').output, /new has uncommitted edits/);
  await fs.rename(path.join(root, 'new'), path.join(root, 'lost'));
  assert.match(run('later').output, /cannot read worktree/);
  await fs.rm(path.join(root, 'lost'), { recursive: true });
  git('worktree', 'prune');
  git('switch', '-q', 'work');
  const extra = commit('after the merge');
  assert.match(run('later').output, /work has commits beyond the merged PR/);
  await write('later', 'PR #1', 'land', extra);
  assert.match(run('later').output, /is not part of a merged PR/);
  assert.match(await read('later'), /Phase: land/);
});
