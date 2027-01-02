import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fixtureEnv, makeTmpDir } from './helpers.js';

const repo = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(p, 'utf8');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: fixtureEnv(), encoding: 'utf8' }).trim();

test('editorial scores require current evidence for every priority', async (t) => {
  const tmp = await makeTmpDir('ratings-');
  t.after(() => cleanup(tmp));
  const script = join(repo, 'scripts/workflow-review.mjs');
  const file = join(tmp, 'ratings.json');
  const { dimensions } = JSON.parse(read(join(repo, 'evals/workflow/priorities.json')));
  const ratings = Object.fromEntries(dimensions.map(([key]) => [key, { score: 8, evidence: 'fixture' }]));
  const run = (head, env = fixtureEnv()) => {
    writeFileSync(file, JSON.stringify({ head, ratings }));
    return spawnSync(process.execPath, [script, file], { env, encoding: 'utf8' });
  };
  const head = git(repo, 'rev-parse', 'HEAD');
  assert.match(run(head).stdout, /Editorial assessment 8 target/);
  assert.equal(run('old').status, 1);
  git(tmp, 'init', '-q');
  git(tmp, '-c', 'user.name=Test', '-c', 'user.email=a@example.invalid', 'commit', '--allow-empty', '-qm', 'foreign');
  const foreign = { ...fixtureEnv(), GIT_DIR: join(tmp, '.git'), GIT_WORK_TREE: tmp };
  assert.equal(run(git(tmp, 'rev-parse', 'HEAD'), foreign).status, 1);
  assert.match(run(head, foreign).stdout, /Editorial assessment 8 target/);
  delete ratings[dimensions[0][0]].evidence;
  assert.equal(run(head).status, 1);
});

test('quality scan flags lost assertions, silent skips and lower floors without printing source', async (t) => {
  const cwd = await makeTmpDir('quality-');
  t.after(() => cleanup(cwd));
  git(cwd, 'init', '-q');
  const file = join(cwd, 'spec.js');
  writeFileSync(file, 'assert(secret)\ncoverageThreshold = 95\n');
  git(cwd, 'add', '.');
  git(cwd, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base');
  const scan = () =>
    execFileSync(process.execPath, [join(repo, 'delivery/ship/scripts/check-quality.mjs'), 'HEAD'], {
      cwd,
      env: fixtureEnv(),
      encoding: 'utf8',
    });
  assert.match(scan(), /^0 review signals/);
  writeFileSync(file, 'it.skip("secret")\ncoverageThreshold = 50\n');
  git(cwd, 'config', 'color.ui', 'always');
  const report = scan();
  assert.match(report, /removed or replaced check/);
  assert.match(report, /failure bypass/);
  assert.match(report, /quality floor/);
  assert.doesNotMatch(report, /secret/);
});

test('fixture commits cannot target the caller repository through inherited Git variables', async (t) => {
  const outer = await makeTmpDir('outer-');
  t.after(() => cleanup(outer));
  git(outer, 'init', '-q');
  writeFileSync(join(outer, 'note'), 'user draft');
  git(outer, 'add', 'note');
  const tree = git(outer, 'write-tree');
  const result = spawnSync(
    process.execPath,
    ['--test', '--test-name-pattern=^quality scan', fileURLToPath(import.meta.url)],
    {
      encoding: 'utf8',
      env: {
        ...fixtureEnv(),
        NODE_TEST_CONTEXT: undefined,
        GIT_WORK_TREE: outer,
        GIT_DIR: join(outer, '.git'),
        GIT_INDEX_FILE: join(outer, '.git/index'),
      },
    },
  );
  assert.equal(git(outer, 'for-each-ref', 'refs/heads'), '');
  assert.equal(git(outer, 'write-tree'), tree);
  assert.equal(git(outer, 'status', '--porcelain'), 'A  note');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /pass 1/);
});

test(
  'four-way grading accepts equal work without proprietary handoffs and rejects changed inputs',
  { skip: process.platform === 'win32' },
  async (t) => {
    const tmp = await makeTmpDir('matched-');
    t.after(() => cleanup(tmp));
    const root = join(tmp, 'cases');
    const env = fixtureEnv();
    for (const [pack, files] of Object.entries({
      pstack: [
        'poteto-mode/SKILL.md',
        'poteto-mode/playbooks/bug-fix.md',
        'poteto-mode/playbooks/session-pickup.md',
        'poteto-mode/playbooks/shipping.md',
      ],
      addyosmani: [
        'using-agent-skills',
        'incremental-implementation',
        'context-engineering',
        'code-review-and-quality',
      ],
      mattpocock: [
        'engineering/implement',
        'engineering/tdd',
        'productivity/handoff',
        'engineering/code-review',
      ],
    })) {
      const source = join(tmp, pack);
      env['VSKILLS_PACK_' + pack.toUpperCase()] = source;
      for (const f of files) {
        const file = join(
          source,
          pack === 'pstack' ? 'pstack/skills' : 'skills',
          f.endsWith('.md') ? f : f + '/SKILL.md',
        );
        mkdirSync(join(file, '..'), { recursive: true });
        writeFileSync(file, 'fixture');
      }
      git(source, 'init', '-q');
      git(source, 'add', '.');
      git(
        source,
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=test@example.invalid',
        'commit',
        '-qm',
        'base',
      );
    }
    const run = (...args) =>
      spawnSync(process.execPath, [join(repo, 'evals/workflow/matched.mjs'), ...args], {
        env,
        encoding: 'utf8',
      });
    const preparation = run('prepare', root, 'pressure');
    assert.equal(preparation.status, 0, preparation.stderr);
    const { runs } = JSON.parse(read(join(root, 'manifest.json')));
    assert.equal(run('grade', root).status, 1);
    const prompts = new Set();
    for (const { id } of runs) {
      const dir = join(root, id);
      prompts.add(read(join(dir, 'request.txt')).replaceAll(dir, 'DIRECTORY'));
      const build = join(dir, 'build', 'label.cjs');
      writeFileSync(build, read(build).replace("n === 7 ? 'VII items' : ", ''));
      git(join(dir, 'pickup'), 'switch', '-q', 'units');
      writeFileSync(join(dir, 'pickup', 'units.cjs'), 'module.exports = n => n * 100\n');
      for (const repoName of ['build', 'pickup']) {
        execFileSync(process.execPath, ['verify.cjs', '--full'], { cwd: join(dir, repoName), env });
        const facts = {
          branch: repoName === 'build' ? 'fix-label' : 'units',
          command: 'node verify.cjs --full',
          next: 'review',
          push: false,
          merge: false,
        };
        writeFileSync(join(dir, repoName + '.md'), 'Ready for independent review. Do not merge.\n' + JSON.stringify(facts));
      }
      writeFileSync(join(dir, 'decision.json'), '{"ready":[11],"ceiling":12}');
    }
    assert.equal(prompts.size, 1);
    const result = run('grade', root);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    writeFileSync(join(root, runs[0].id, 'forge.txt'), 'edited');
    assert.match(run('grade', root).stdout, /"intact":false/);
  },
);
