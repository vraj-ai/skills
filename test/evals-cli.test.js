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
  assert.match(result.stdout, /^positive: \d+\/\d+ assertions, ties: \d+, abstentions: \d+$/m);
  assert.match(result.stdout, /^forbidden-only: \d+\/\d+ assertions, ties: \d+, abstentions: \d+$/m);
});

test('contextual mode validates offline and exports only unhinted paired inputs', () => {
  const env = { ...process.env, VSKILLS_EVAL_AGENT_CMD: 'must-not-launch', VSKILLS_EVAL_GRADER_CMD: 'must-not-launch' };
  const summary = run(['--contextual'], env);
  assert.equal(summary.status, 0, summary.stderr);
  assert.match(summary.stdout, /validated offline, no agent run/);
  const result = run(['--contextual', '--verbose'], env);
  assert.equal(result.status, 0, result.stderr);
  const inputs = JSON.parse(result.stdout);
  for (const input of inputs) assert.deepEqual(Object.keys(input).sort(), ['id', 'prompt', 'state']);
  for (const prompt of ['Keep going', 'Continue where you left off', 'I can’t see my skills',
    'Pause for now, we’ll resume later', 'Is this safe to merge?', 'Fix this and open a PR']) {
    assert.equal(inputs.filter(c => c.prompt === prompt).length, 2, prompt);
  }
  for (const extra of [['--behavioral', 'ship'], ['--min-rank1', '0'], ['--contextual'], ['--dry-run']]) {
    assert.equal(run(['--contextual', ...extra], env).status, 2);
  }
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

const workflow = ['route', 'setup-vskills', 'ship', 'land', 'ship-record', 'snapshot', 'resume-work',
  'principle-bounded-repair', 'principle-evidence-over-report', 'principle-independent-verdict'];

test('workflow cases cover decisions, failures and look-alikes without launching agents', async () => {
  const { cases } = JSON.parse(await readFile(new URL('../evals/routing/cases.json', import.meta.url), 'utf8'));
  for (const skill of workflow) {
    const routes = cases.filter(c => c.expect === skill);
    assert.ok(routes.some(c => c.kind !== 'negative') && routes.some(c => c.kind === 'negative'), skill);
    const plan = run(['--behavioral', skill, '--case', 'all', '--dry-run'],
      { ...process.env, VSKILLS_EVAL_AGENT_CMD: 'must-not-launch' });
    assert.equal(plan.status, 0, plan.stderr);
    const ids = [...plan.stdout.matchAll(/^behavioral eval: [^/]+\/(.+)$/gm)].map(m => m[1]);
    for (const id of ['typical', 'complex', 'ambiguous', 'failure', 'non-trigger']) assert.ok(ids.includes(id), skill + '/' + id);
  }
  for (const args of [['--case', 'all'], ['--behavioral', 'ship', '--case', 'typo'],
    ['--behavioral', 'ship', '--case=complex'], ['--behavioral', 'ship', '--case'],
    ['--behavioral', 'ship', '--dryrun'], ['--behavioral=ship', '--case=complex'], ['--dry-run']]) {
    const result = run([...args, '--dry-run']);
    assert.notEqual(result.status, 0);
  }
});

test('the ship trial includes its dependencies, runs in a disposable repo and starts red', async t => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'eval-fixture-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const result = run(['--behavioral', 'ship'], {
    ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp, GIT_DIR: path.join(tmp, 'caller.git'),
    VSKILLS_EVAL_AGENT_CMD: 'node -e process.exit(1)',
  });
  assert.match(result.stderr, /agent failed/);
  const cwd = path.join(path.dirname(result.stdout.match(/^transcript: (.+)$/m)[1]), 'work');
  const git = spawnSync('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' });
  assert.equal(git.status, 0);
  assert.equal(git.stdout, '');
  for (const file of ['ship/references/t3.md', 'land/references/stack.md', 'ship-record/scripts/ship-record.mjs']) {
    assert.ok((await readFile(path.join(cwd, '.skills', file))).length);
  }
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const red = spawnSync(process.execPath, ['--test', 'test/ls.test.js'], { cwd, env, encoding: 'utf8' });
  assert.equal(red.status, 1);
  assert.match(red.stdout, /ERR_ASSERTION/);
});

test('non-Git cases cannot discover an enclosing checkout and onboarding includes the daily commands', async t => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'eval-parent-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const env = { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  const init = spawnSync('git', ['init', '-q'], { cwd: tmp, env });
  assert.equal(init.status, 0);
  const trial = (skill, name) => run(['--behavioral', skill, '--case', name], {
    ...env,
    VSKILLS_EVAL_AGENT_CMD: 'node -e process.exit(require("child_process").spawnSync("git",["rev-parse","--git-dir"]).status===0?45:46)',
  });
  const failure = trial('snapshot', 'failure');
  const transcript = result => result.stdout.match(/^transcript: (.+)$/m)[1];
  assert.match(await readFile(transcript(failure), 'utf8'), /^exit 46/);
  const onboarding = trial('setup-vskills', 'complex');
  const library = path.join(path.dirname(transcript(onboarding)), 'work', '.skills');
  for (const name of ['ship', 'land', 'snapshot', 'resume-work', 'ship-record']) {
    assert.ok((await readFile(path.join(library, name, 'SKILL.md'))).length);
  }
});
