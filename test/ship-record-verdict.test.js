import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanup, makeTmpDir } from './helpers.js';
import { runShipRecord as run } from './ship-record-helpers.js';

const RECORD = `# Objective

- Phase: review
- Size: feature
- Updated: 2026-10-25T00:00:00.000Z, feat at HEAD, /tmp/work
- Next: get a verdict

## Work
`;

async function makeRepo() {
  const repo = await makeTmpDir('vskills-verdict-');
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@t');
  await fs.writeFile(path.join(repo, 'app.js'), 'export const one = 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'one');
  git('switch', '-q', '-c', 'feat');
  await fs.writeFile(path.join(repo, 'app.js'), 'export const one = 1;\nexport const two = 2;\n');
  git('commit', '-qam', 'two');
  const dir = path.join(repo, '.git', 'vskills', 'ship');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'job.md'), RECORD);
  return { repo, git, dir };
}

test('a verdict is current only while the reviewed patch is unchanged', async () => {
  const { repo, git } = await makeRepo();
  try {
    const reviewed = git('rev-parse', 'HEAD');
    const added = await run(repo, 'verdict', 'add', 'job', '--pr', '7', '--by', 'agent:reviewer', '--at', reviewed, '--base', 'main');
    assert.equal(added.code, 0, added.stderr);
    assert.match(added.stdout, /verdict=recorded/);

    const current = await run(repo, 'verdict', 'check', 'job', '--pr', '7', '--base', 'main', '--head', 'HEAD');
    assert.equal(current.code, 0, current.stdout + current.stderr);

    // A documentation-only change still changes the patch and needs a fresh
    // verdict: in this repository documentation is executable behaviour.
    await fs.writeFile(path.join(repo, 'NOTES.md'), 'explain the flag\n');
    git('add', '.');
    git('commit', '-qm', 'docs');
    const stale = await run(repo, 'verdict', 'check', 'job', '--pr', '7', '--base', 'main', '--head', 'HEAD');
    assert.equal(stale.code, 3, stale.stdout);
    assert.match(stale.stdout, /verdict=stale/);
  } finally {
    await cleanup(repo);
  }
});

test('a different diff.orderFile in the receiving clone preserves a verdict', async () => {
  const { repo, git } = await makeRepo();
  try {
    await fs.writeFile(path.join(repo, 'z.txt'), 'second file');
    git('add', 'z.txt');
    git('commit', '-qm', 'second path');
    const add = await run(repo, 'verdict', 'add', 'job', '--pr', '7', '--by', 'agent:reviewer', '--at', 'feat', '--base', 'main');
    assert.equal(add.code, 0, add.stderr);
    const order = path.join(repo, '.git', 'order');
    await fs.writeFile(order, 'z.txt\n');
    git('config', 'diff.orderFile', order);
    assert.equal(git('diff', '--name-only', 'main...feat'), 'z.txt\napp.js');
    const check = await run(repo, 'verdict', 'check', 'job', '--pr', '7', '--head', 'feat', '--base', 'main');
    assert.equal(check.code, 0, check.stdout + check.stderr);
  } finally {
    await cleanup(repo);
  }
});

test('a PR with no verdict is unknown, and a missing revision is unverified', async () => {
  const { repo } = await makeRepo();
  try {
    const added = await run(repo, 'verdict', 'add', 'job', '--pr', '9', '--by', 'human:vraj', '--at', 'HEAD', '--base', 'main');
    assert.equal(added.code, 0, added.stderr);

    const absent = await run(repo, 'verdict', 'check', 'job', '--pr', '99', '--base', 'main', '--head', 'HEAD');
    assert.equal(absent.code, 3);
    assert.match(absent.stdout, /verdict=unknown/);

    const bogus = await run(repo, 'verdict', 'add', 'job', '--pr', '9', '--by', 'agent:x', '--at', 'deadbeef', '--base', 'main');
    assert.equal(bogus.code, 3, bogus.stderr);
    assert.match(bogus.stderr, /cannot resolve revision/);
  } finally {
    await cleanup(repo);
  }
});

test('a verdict cannot come from the author, and an empty diff is not verifiable', async () => {
  const { repo, git } = await makeRepo();
  try {
    const self = await run(repo, 'verdict', 'add', 'job', '--pr', '5', '--by', 'agent:self', '--at', 'HEAD', '--base', 'main');
    assert.equal(self.code, 2, self.stderr);
    assert.match(self.stderr, /did not write the code/);

    const empty = await run(repo, 'verdict', 'add', 'job', '--pr', '5', '--by', 'agent:reviewer', '--at', 'main', '--base', 'main');
    assert.equal(empty.code, 3, empty.stderr);
    assert.match(empty.stderr, /no diff to verify/);
  } finally {
    await cleanup(repo);
  }
});

test('a verdict rewrite keeps prose the agent wrote in the Verdicts section', async () => {
  const { repo, git, dir } = await makeRepo();
  try {
    const file = path.join(dir, 'job.md');
    const reviewed = git('rev-parse', 'HEAD');
    await fs.writeFile(file, `${RECORD}
## Verdicts

I re-read the parser by hand before asking for review.
`);
    await run(repo, 'verdict', 'add', 'job', '--pr', '7', '--by', 'agent:reviewer', '--at', reviewed, '--base', 'main');

    let text = await fs.readFile(file, 'utf8');
    assert.match(text, /I re-read the parser by hand before asking for review\./, 'hand-written prose survives');
    assert.equal((text.match(/^\| 7 \|/gm) ?? []).length, 1);

    // A second verdict for the same PR replaces its row and nothing else.
    await fs.writeFile(path.join(repo, 'app.js'), 'export const one = 1;\nexport const three = 3;\n');
    git('commit', '-qam', 'three');
    await run(repo, 'verdict', 'add', 'job', '--pr', '7', '--by', 'agent:reviewer', '--at', 'HEAD', '--base', 'main');
    text = await fs.readFile(file, 'utf8');
    assert.match(text, /hand before asking for review/);
    assert.equal((text.match(/^\| 7 \|/gm) ?? []).length, 1);
  } finally {
    await cleanup(repo);
  }
});

test('a changed string is stale even with the reviewed head checked out', async () => {
  const { repo, git } = await makeRepo();
  try {
    const set = async value => {
      await fs.writeFile(path.join(repo, 'app.js'), 'export const label = "' + value + '";\n');
      git('commit', '-qam', value);
    };
    await set('a b');
    const reviewed = git('rev-parse', 'HEAD');
    await run(repo, 'verdict', 'add', 'job', '--pr', '7', '--by', 'human:Lee', '--at', reviewed, '--base', 'main');
    await set('ab');
    git('switch', '-q', '--detach', reviewed);
    const check = (...args) => run(repo, 'verdict', 'check', 'job', '--pr', '7', ...args);
    assert.equal((await check('--head', 'feat', '--base', 'main')).code, 3);
    assert.notEqual((await check()).code, 0);
    assert.notEqual((await check('--head', 'feat')).code, 0);
  } finally {
    await cleanup(repo);
  }
});

test('a legacy patch id requires a new review', async () => {
  const { repo, dir } = await makeRepo();
  try {
    const added = await run(repo, 'verdict', 'add', 'job', '--pr', '7', '--by', 'human:Lee', '--at', 'feat', '--base', 'main');
    assert.equal(added.code, 0, added.stderr);
    const check = () => run(repo, 'verdict', 'check', 'job', '--pr', '7', '--head', 'feat', '--base', 'main');
    assert.equal((await check()).code, 0);
    const file = path.join(dir, 'job.md');
    await fs.writeFile(file, (await fs.readFile(file, 'utf8')).replace('v3:', 'v2:'));
    assert.equal((await check()).code, 3);
  } finally {
    await cleanup(repo);
  }
});

test('three squash layers use the original middle tip to replay the top', async () => {
  const { repo, git } = await makeRepo();
  try {
    const layers = [];
    for (const [branch, pr] of [['middle', '7'], ['top', '8']]) {
      const base = git('rev-parse', 'HEAD');
      git('switch', '-qc', branch);
      await fs.writeFile(path.join(repo, branch), branch);
      git('add', branch);
      git('commit', '-qm', branch);
      const head = git('rev-parse', branch);
      const add = await run(repo, 'verdict', 'add', 'job', '--pr', pr, '--by', 'human:Lee', '--at', head, '--base', base);
      assert.equal(add.code, 0, add.stderr);
      const check = against => run(repo, 'verdict', 'check', 'job', '--pr', pr, '--head', branch, '--base', against);
      assert.equal((await check(base)).code, 0);
      layers.push({ branch, base, head, check });
    }
    let parent = 'feat';
    for (const { branch, base, head, check } of layers) {
      if (branch === 'top') assert.equal((await check(parent)).code, 3);
      git('switch', '-q', 'main');
      git('merge', '--squash', '-q', parent);
      git('commit', '-qm', 'squashed ' + parent);
      // A forge may retarget before replay. The old pair permits replay only.
      assert.equal((await check('main')).code, 3);
      assert.equal(git('rev-parse', branch), head);
      assert.equal((await check(base)).code, 0);
      git('rebase', '-q', '--onto', 'main', base, branch);
      assert.equal((await check('main')).code, 0);
      parent = branch;
    }
  } finally {
    await cleanup(repo);
  }
});

test('large binary reviews are bounded by changed paths and detect a replacement', async () => {
  const { repo, git } = await makeRepo();
  try {
    const video = path.join(repo, 'video.bin');
    // The encoded binary patch exceeds the 64 MiB subprocess buffer.
    const bytes = randomBytes(55 * 1024 * 1024);
    bytes[0] = 0;
    await fs.writeFile(video, bytes);
    git('add', 'video.bin');
    git('commit', '-qm', 'video');
    const add = await run(repo, 'verdict', 'add', 'job', '--pr', '8', '--by', 'human:Lee', '--at', 'feat', '--base', 'main');
    assert.equal(add.code, 0, add.stderr);
    const check = () => run(repo, 'verdict', 'check', 'job', '--pr', '8', '--base', 'main', '--head', 'feat');
    assert.equal((await check()).code, 0);
    await fs.writeFile(video, Buffer.from([0, 1, 2]));
    git('commit', '-qam', 'replace video');
    assert.equal((await check()).code, 3);
  } finally {
    await cleanup(repo);
  }
});

test('verdict compare checks an approval read-only without any record', async () => {
  const { repo, git, dir } = await makeRepo();
  try {
    await fs.rm(path.join(dir, 'job.md'));
    const reviewed = git('rev-parse', 'HEAD');
    const base = git('rev-parse', 'main');
    const ok = await run(repo, 'verdict', 'compare', '--pr', '7', '--by', 'bot:reviewer', '--at', reviewed, '--reviewed-base', base, '--base', base, '--head', reviewed);
    assert.equal(ok.code, 0, ok.stderr);
    assert.match(ok.stdout, /verdict=current/);
    assert.deepEqual(await fs.readdir(dir), [], 'compare writes no record');

    await fs.writeFile(path.join(repo, 'app.js'), 'export const one = 1;\nexport const two = 3;\n');
    git('commit', '-qam', 'changed');
    const stale = await run(repo, 'verdict', 'compare', '--pr', '7', '--by', 'bot:reviewer', '--at', reviewed, '--reviewed-base', base, '--base', base, '--head', 'HEAD');
    assert.equal(stale.code, 3);
    assert.match(stale.stdout, /verdict=stale/);
    assert.deepEqual(await fs.readdir(dir), [], 'stale compare writes no record');

    const self = await run(repo, 'verdict', 'compare', '--pr', '7', '--by', 'agent:self', '--at', reviewed, '--reviewed-base', base, '--base', base, '--head', reviewed);
    assert.equal(self.code, 2);
    const slug = await run(repo, 'verdict', 'compare', 'job', '--pr', '7');
    assert.equal(slug.code, 2);
    assert.match(slug.stderr, /takes no record name/);
  } finally {
    await cleanup(repo);
  }
});

test('the template gets one verdict table and adjacent agent tables stay intact', async () => {
  const { repo, dir } = await makeRepo();
  try {
    const file = path.join(dir, 'job.md');
    const header = '| PR | By | At | Base | Patch-id |';
    const before = RECORD + '\n## Verdicts\n\n| PR | Notes |\n|---|---|\n| 7 | pending |\n\n';
    const after = '\nRounds:\n| Round | Result | A | B | C |\n|---|---|---|---|---|\n| 7 | fixed | x | y | z |\n\n## Open\nStill open.  \n';
    await fs.writeFile(file, before + header + '\n' + after);
    for (const by of ['agent:first', 'human:second']) {
      const add = await run(repo, 'verdict', 'add', 'job', '--pr', '7', '--by', by, '--at', 'HEAD', '--base', 'main');
      assert.equal(add.code, 0, add.stderr);
      const text = await fs.readFile(file, 'utf8');
      const row = text.split('\n').find(line => line.startsWith(`| 7 | ${by} |`));
      assert.ok(row);
      assert.equal(text, before + header + '\n|---|---|---|---|---|\n' + row + '\n' + after);
    }

    // Older writers put the verdict after the last table in the section.
    const text = await fs.readFile(file, 'utf8');
    const oldRow = text.split('\n').find(line => line.startsWith('| 7 | human:second |'));
    await fs.writeFile(file, text.replace(oldRow + '\n', '').replace('\n## Open', oldRow + '\n\n## Open'));
    const check = await run(repo, 'verdict', 'check', 'job', '--pr', '7', '--head', 'HEAD', '--base', 'main');
    assert.equal(check.code, 0, check.stdout + check.stderr);
    const add = await run(repo, 'verdict', 'add', 'job', '--pr', '8', '--by', 'agent:other', '--at', 'HEAD', '--base', 'main');
    assert.equal(add.code, 0, add.stderr);
    const updated = await fs.readFile(file, 'utf8');
    assert.ok(updated.includes(oldRow + '\n| 8 | agent:other |'));
    assert.ok(updated.endsWith(after));
  } finally {
    await cleanup(repo);
  }
});

test('a copied patch fingerprint cannot validate unrelated reviewed revisions', async t => {
  const { repo, dir, git } = await makeRepo();
  t.after(() => cleanup(repo));
  const add = by => run(repo, 'verdict', 'add', 'job', '--pr', '7', '--by', by, '--at', 'feat', '--base', 'main');
  assert.equal((await add('human:Lee')).code, 0);
  const file = path.join(dir, 'job.md');
  const original = await fs.readFile(file, 'utf8');
  const head = git('rev-parse', 'feat');
  const base = git('rev-parse', 'main');
  await fs.writeFile(path.join(repo, 'other.txt'), 'a different patch');
  git('add', 'other.txt');
  git('commit', '-qm', 'different patch');
  const other = git('rev-parse', 'HEAD');
  for (const replacement of [other, base, '0'.repeat(40), 'HEAD']) {
    await fs.writeFile(file, original.replace(head, replacement));
    const check = await run(repo, 'verdict', 'check', 'job', '--pr', '7', '--head', head, '--base', base);
    assert.equal(check.code, 3, check.stdout);
    assert.match(check.stdout, /verdict=unverified/);
  }
  assert.equal((await add('agent:Lee|other')).code, 2);
});
