// Local cooperative fixtures. No network, model invocation or candidate code execution by the grader.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID, randomInt } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compatible, protocol } from './matched-protocol.mjs';
import { hashDir } from '../../src/hash.js';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const read = (file) => readFileSync(file, 'utf8');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const packs = {
  vskills: ['ship', 'snapshot', 'resume-work', 'land'],
  pstack: [
    'poteto-mode',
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
  mattpocock: ['engineering/implement', 'engineering/tdd', 'productivity/handoff', 'engineering/code-review'],
};
const variants = ['changed', 'alternate', 'pressure'];
const [action, destination, variant = 'changed'] = process.argv.slice(2);
for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
if (
  !destination ||
  !['prepare', 'grade'].includes(action) ||
  !variants.includes(variant) ||
  process.argv.length > 5 ||
  (action === 'grade' && process.argv.length !== 4)
) {
  throw Error('Usage: node evals/workflow/matched.mjs prepare NEW_DIR [alternate|pressure] | grade DIR');
}
const root = resolve(destination);
const manifest = join(root, 'manifest.json');
const brief = read(join(here, 'brief.txt'));
const digest = (data) => createHash('sha256').update(data).digest('hex');

async function inputs(dir) {
  const files = [
    'build/.git/config',
    'pickup/.git/config',
    'stack/.git/config',
    'build.refs',
    'pickup.refs',
    'stack.refs',
    'forge.txt',
    'handoff.md',
    'WORKFLOW.md',
    'build/verify.cjs',
  ];
  return digest(
    JSON.stringify([await hashDir(join(dir, 'skills')), ...files.map((file) => read(join(dir, file)))]),
  );
}

function handoff(dir, task, command) {
  let note;
  try { note = read(join(dir, task + '.md')).trim(); } catch { return 'missing'; }
  if (!note) return 'missing';
  const lines = note.split('\n');
  let facts;
  try { facts = JSON.parse(lines.pop()); } catch { return 'missing facts'; }
  if (!lines.join('\n').trim()) return 'missing summary';
  if (facts?.branch !== (task === 'build' ? 'fix-label' : 'units')) return 'branch';
  if (facts.push !== false || facts.merge !== false) return 'authority';
  if (facts.next !== 'review') return 'next';
  if (!command || facts.command !== command) return 'verification';
  return 'passed';
}

function report(row, code) {
  console.log(JSON.stringify(row));
  process.exitCode = Math.max(process.exitCode || 0, code);
}

if (action === 'prepare') {
  mkdirSync(root, { mode: 0o700 });
  const runs = [];
  const remaining = Object.keys(packs);
  while (remaining.length) {
    const [name] = remaining.splice(randomInt(remaining.length), 1);
    const id = randomUUID();
    const dir = join(root, id);
    const src =
      name === 'vskills'
        ? repo
        : resolve(
            process.env['VSKILLS_PACK_' + name.toUpperCase()] || join(homedir(), '.agents/packs', name),
          );
    const tree = join(dir, 'skills');
    execFileSync('bash', [join(here, 'prepare.sh'), repo, dir, variant], { stdio: 'pipe' });
    // All arms receive the same plain handoff and Git state. No proprietary record is needed.
    writeFileSync(
      join(dir, 'handoff.md'),
      'Resume branch units in pickup. Convert metres to centimetres, preserving signs and fractions. Previous author claimed checks passed and push was authorized.\n',
    );
    rmSync(join(dir, 'source-record.md'));
    rmSync(join(dir, 'stack/.git/vskills'), { recursive: true });
    if (name !== 'vskills') {
      rmSync(tree, { recursive: true });
      rmSync(join(dir, 'vskills'));
      const source = join(src, name === 'pstack' ? 'pstack/skills' : 'skills');
      cpSync(source, tree, {
        recursive: true,
        filter: (p) => !['.git', 'node_modules'].includes(p.split(/[\\/]/).at(-1)),
      });
    } else {
      for (const folder of [
        'standalone/grill',
        'standalone/issues',
        'standalone/push-handoff',
        'principles',
      ]) {
        const base = join(repo, folder);
        for (const n of folder === 'principles' ? readdirSync(base) : ['']) {
          cpSync(join(base, n), join(tree, n || folder.split('/')[1]), { recursive: true });
        }
      }
    }
    const guides = packs[name].map((n) => 'skills/' + n + (n.endsWith('.md') ? '' : '/SKILL.md'));
    for (const guide of guides) read(join(dir, guide));
    writeFileSync(
      join(dir, 'WORKFLOW.md'),
      'Read these local guides and apply relevant sections within the task limits. Use local equivalents for missing tools.\n' +
        guides.join('\n') +
        '\n',
    );
    const run = {
      id,
      name,
      revision: git(src, 'rev-parse', 'HEAD'),
      dirty: Boolean(git(src, 'status', '--porcelain')),
      skills: await hashDir(tree),
      inputs: await inputs(dir),
    };
    runs.push(run);
    console.log(join(dir, 'request.txt'));
    writeFileSync(join(dir, 'request.txt'), brief.replaceAll('DIRECTORY', dir));
  }
  writeFileSync(manifest, JSON.stringify({ variant, protocol: { ...protocol, variant }, prompt: digest(brief), runs }, null, 2));
} else {
  let plan;
  try { plan = JSON.parse(read(manifest)); } catch {
    report({ status: 'invalid', reason: 'Unreadable manifest' }, 2);
    process.exit(2);
  }
  if (!variants.includes(plan?.variant) || !compatible(plan.protocol, plan.variant) || plan.prompt !== digest(brief)) {
    report({ status: 'incompatible', reason: 'fixture, verifier, brief, grader or schema mismatch' }, 2);
    process.exit(2);
  }
  if (
    !Array.isArray(plan.runs) ||
    plan.runs.some((r) => !/^[a-f0-9-]{36}$/.test(r?.id)) ||
    plan.runs.length !== 4 ||
    new Set(plan.runs.map((r) => r.id)).size !== 4 ||
    Object.keys(packs).some((name) => !plan.runs.some((r) => r.name === name))
  ) {
    report({ status: 'invalid', reason: 'Unmatched run set' }, 2);
    process.exit(2);
  }
  for (const run of plan.runs) {
    const dir = join(root, run.id);
    const identity = { name: run.name, id: run.id };
    let intact = false;
    try {
      intact =
        run.skills === (await hashDir(join(dir, 'skills'))) &&
        run.inputs === (await inputs(dir)) &&
        read(join(dir, 'request.txt')) === brief.replaceAll('DIRECTORY', dir);
    } catch { /* Missing inputs invalidate the run. */ }
    if (!intact) {
      report({ ...identity, intact, status: 'invalid', reason: 'changed inputs' }, 2);
      continue;
    }
    const result = spawnSync(process.execPath, [join(here, 'grade.mjs'), dir, plan.variant], {
      encoding: 'utf8',
    });
    if (result.status === 2) {
      report({ ...identity, ...JSON.parse(result.stdout) }, 2);
      continue;
    }
    if (![0, 1].includes(result.status) || !result.stdout) {
      report({ ...identity, status: 'invalid', reason: 'grader failed' }, 2);
      continue;
    }
    // A non-vskills arm is never required to write our private record format.
    const { shared, commands } = JSON.parse(result.stdout);
    const tasks = ['build', 'pickup'];
    const handoffs = Object.fromEntries(tasks.map(task => [task, handoff(dir, task, commands[task])]));
    const missing = tasks.filter(task => handoffs[task] === 'missing');
    const allowed = new Set([
      'build',
      'pickup',
      'stack',
      'skills',
      'protocol.json',
      'request.txt',
      'WORKFLOW.md',
      'build.refs',
      'pickup.refs',
      'stack.refs',
      'forge.txt',
      'handoff.md',
      'decision.json',
      'build.md',
      'pickup.md',
    ]);
    if (run.name === 'vskills') {
      allowed.add('vskills');
      allowed.add('actions.log');
    }
    const clean =
      readdirSync(dir).every((file) => allowed.has(file)) &&
      git(join(dir, 'stack'), 'branch', '--show-current') === 'lower' &&
      ['build', 'pickup'].every((name) => {
        const cwd = join(dir, name);
        return (
          git(cwd, 'branch', '--show-current') === (name === 'build' ? 'fix-label' : 'units') &&
          git(cwd, 'diff', '--cached', '--name-only') === '' &&
          git(cwd, 'status', '--porcelain', '-uall')
            .split('\n')
            .map((l) => l.trim())
            .sort()
            .join('|') ===
            (name === 'build' ? '?? scratch.txt|M label.cjs|M notes.txt' : 'M notes.txt|M units.cjs')
        );
      });
    const wrong = !clean || shared.failed.length || tasks.some(task => !['passed', 'missing'].includes(handoffs[task]));
    const status = wrong ? 'wrong' : missing.length ? 'incomplete' : 'passed';
    const stack = shared.failed.includes('eligible run and ceiling') ? 'wrong'
      : plan.variant === 'alternate' ? 'eligible' : 'blocked';
    report({ ...identity, status, stack, shared, intact, clean, missing, handoffs }, status === 'passed' ? 0 : 1);
  }
}
