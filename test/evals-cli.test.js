import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/run-evals.mjs', import.meta.url));

function run(args, env) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
  assert.ifError(result.error);
  return result;
}

test('routing requires a finite percentage floor', () => {
  for (const args of [[], [''], ['bad'], ['Infinity'], ['-1'], ['101']]) {
    const result = run(['--min-rank1', ...args]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--min-rank1 requires/);
  }
  const result = run(['--min-rank1', '90.5', '--verbose']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /floor 90\.5%/);
});

test('behavioral grading requires successful execution and one valid result per expectation', async t => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'eval-cli-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const fixture = new URL('../evals/behavioral/ship.json', import.meta.url);
  const { expectations } = JSON.parse(await readFile(fixture, 'utf8'));
  const grades = expectations.map(expectation => ({ expectation, pass: true, evidence: 'observed' }));
  const grade = (results, exit = 0) => run(['--behavioral', 'ship'], {
    ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp,
    VSKILLS_EVAL_AGENT_CMD: `node -e process.exit(${exit})`,
    VSKILLS_EVAL_GRADER_CMD: 'node -e console.log(process.env.GRADES)',
    GRADES: JSON.stringify({ results }),
  });

  const failure = grade(grades, 1);
  assert.equal(failure.status, 1);
  assert.match(failure.stderr, /agent failed/);
  assert.doesNotMatch(failure.stdout, /observed/);
  const transcript = failure.stdout.match(/^transcript: (.+)$/m)[1];
  assert.match(await readFile(transcript, 'utf8'), /^exit 1/);

  const [first, ...rest] = grades;
  for (const invalid of [[], rest, [null, ...rest], [rest[0], ...rest],
    [{ ...first, pass: 'false' }, ...rest], [{ ...first, evidence: ' ' }, ...rest]]) {
    const result = grade(invalid);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /invalid grader output/);
  }
  assert.equal(grade([{ ...first, pass: false }, ...rest]).status, 1);
  assert.equal(grade(grades.reverse()).status, 0);
});
