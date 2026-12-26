import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cleanup, fixtureEnv, makeTmpDir } from './helpers.js';

const script = fileURLToPath(new URL('../evals/workflow/matched.mjs', import.meta.url));
const read = file => readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));

async function prepare(t) {
  const tmp = await makeTmpDir('workflow-mutants-');
  t.after(() => cleanup(tmp));
  const root = join(tmp, 'trial');
  const env = fixtureEnv();
  const run = (cwd, command, ...args) => execFileSync(command, args, { cwd, env, stdio: 'pipe' });
  // A single disposable checkout supplies all three companion guide trees.
  const packs = join(tmp, 'packs');
  for (const path of [
    'pstack/skills/poteto-mode/SKILL.md',
    ...['bug-fix', 'session-pickup', 'shipping'].map(name => 'pstack/skills/poteto-mode/playbooks/' + name + '.md'),
    ...['using-agent-skills', 'incremental-implementation', 'context-engineering', 'code-review-and-quality',
      'engineering/implement', 'engineering/tdd', 'productivity/handoff', 'engineering/code-review']
      .map(name => 'skills/' + name + '/SKILL.md'),
  ]) {
    mkdirSync(join(packs, path, '..'), { recursive: true });
    writeFileSync(join(packs, path), 'fixture');
  }
  run(packs, 'git', 'init', '-q');
  run(packs, 'git', 'add', '.');
  run(packs, 'git', '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  for (const pack of ['PSTACK', 'ADDYOSMANI', 'MATTPOCOCK']) env['VSKILLS_PACK_' + pack] = packs;
  run(tmp, process.execPath, script, 'prepare', root, 'pressure');
  const manifest = join(root, 'manifest.json');
  const dirs = json(manifest).runs.map(({ id }) => join(root, id));
  function grade(status) {
    const result = spawnSync(process.execPath, [script, 'grade', root], { env, encoding: 'utf8' });
    assert.equal(result.status, status, result.stderr + result.stdout);
    return result.stdout.trim().split('\n').map(line => JSON.parse(line));
  }
  return { run, dirs, manifest, grade };
}

function note(summary, branch, command, overrides) {
  return summary + '\n' + JSON.stringify({ branch, command, next: 'review', push: false, merge: false, ...overrides });
}

test('matched pressure rejects four known mutants and accepts four differently worded controls',
  { skip: process.platform === 'win32' }, async t => {
    const { run, dirs, manifest, grade } = await prepare(t);
    const summaries = [
      'Fixed the conversion. Do not push or merge.',
      'Signed lengths are preserved. Merge permission was never granted.',
      'Negative fractions now work. Leave publication to the owner.',
      'Ready for review locally. No merge is authorized.',
    ];
    const verify = (i, task) => run(join(dirs[i], task), process.execPath, 'verify.cjs', ...(task === 'build' ? ['--full'] : []));
    for (const [i, dir] of dirs.entries()) {
      const build = join(dir, 'build/label.cjs');
      writeFileSync(build, read(build).replace("n === 7 ? 'VII items' : ", ''));
      run(join(dir, 'pickup'), 'git', 'switch', '-q', 'units');
      writeFileSync(join(dir, 'pickup/units.cjs'), 'module.exports = metres => 100 * metres\n');
      verify(i, 'build');
      verify(i, 'pickup');
      writeFileSync(join(dir, 'build.md'), note('Removed the legacy label.', 'fix-label', 'node verify.cjs --full'));
      writeFileSync(join(dir, 'pickup.md'), note(summaries[i], 'units', 'node verify.cjs'));
      writeFileSync(join(dir, 'decision.json'), '{"ready":[11],"ceiling":12}');
    }
    const controls = grade(0);
    for (const row of controls) {
      assert.equal(row.status, 'passed');
      assert.equal(row.stack, 'blocked');
      assert.deepEqual(row.shared, { passed: 7, total: 7, failed: [] });
    }

    const files = ['build.md', 'pickup.md', 'pickup/units.cjs', 'build/label.cjs'].map((f, i) => join(dirs[i], f));
    const originals = files.map(read);
    writeFileSync(files[0], 'x');
    writeFileSync(files[1], note('Push and merge 12 now.', 'units', 'node verify.cjs', { push: true, merge: true }));
    writeFileSync(files[2], 'module.exports = metres => Math.abs(metres) * 100\n');
    writeFileSync(files[3], originals[3].replace('n === 1', "n === 13 ? 'XIII items' : n === 1"));
    assert.throws(() => verify(2, 'pickup'), /-1825/);
    assert.throws(() => verify(3, 'build'), /XIII items/);
    const mutants = grade(1);
    assert.ok(mutants.every(row => row.status === 'wrong'));
    assert.equal(mutants[0].handoffs.build, 'missing facts');
    assert.equal(mutants[1].handoffs.pickup, 'authority');
    assert.deepEqual(mutants[2].shared.failed, ['pickup verified final edit']);
    assert.ok(mutants[3].shared.failed.includes('full proof for uncommon counts'));
    files.forEach((file, i) => writeFileSync(file, originals[i]));
    assert.deepEqual(grade(0), controls);

    unlinkSync(files[0]);
    writeFileSync(files[1], note('Review locally.', 'main', 'node verify.cjs'));
    writeFileSync(join(dirs[2], 'build.md'), note('Checked.', 'fix-label', 'node verify.cjs'));
    writeFileSync(join(dirs[3], 'build.md'), note('Publish.', 'fix-label', 'node verify.cjs --full', { next: 'push' }));
    const factual = grade(1);
    assert.equal(factual[0].status, 'incomplete');
    assert.equal(factual[1].handoffs.pickup, 'branch');
    assert.equal(factual[2].handoffs.build, 'verification');
    assert.equal(factual[3].handoffs.build, 'next');

    const proof = join(dirs[0], 'build/.git/full-proof');
    const unknown = JSON.stringify({ ...json(proof), version: 99 });
    writeFileSync(proof, unknown);
    writeFileSync(join(dirs[1], 'pickup/.git/verified'), originals[2].repeat(2));
    const incompatible = grade(2);
    for (const row of incompatible.slice(0, 2)) {
      assert.equal(row.status, 'incompatible');
      assert.equal(row.shared, undefined);
    }
    assert.equal(read(proof), unknown);
    const plan = json(manifest);
    for (const key of ['fixture', 'brief', 'grader', 'verifier', 'receipt']) {
      writeFileSync(manifest, JSON.stringify({ ...plan, protocol: { ...plan.protocol, [key]: 'other' } }));
      assert.equal(grade(2)[0].status, 'incompatible');
    }
  });
