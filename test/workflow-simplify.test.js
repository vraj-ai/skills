import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { skillPath, makeTmpDir, cleanup } from './helpers.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(__dirname, '..');
const readSkill = (name, ...parts) => fs.readFile(skillPath(repo, name, ...parts), 'utf8');

test('a solo Small delivery may skip profile planning and the ship record', async () => {
  const ship = await readSkill('ship', 'SKILL.md');
  const profiles = await readSkill('ship-record', 'references', 'profiles.md');
  for (const text of [ship, profiles]) {
    assert.match(text, /(?:Small[^.]*solo|solo\s+Small)[^.]*skip[^.]*plan[^.]*ship record/i);
  }
  assert.match(ship, /skip[^.]*`vskills profile plan`[^.]*ship record/i);
  assert.match(ship, /run[^.]*`verify-<app>`/i);
  assert.match(ship, /Feature[^.]*stacks[^.]*\/snapshot[^.]*(?:keep|require)[^.]*record/i);
  assert.match(ship, /unless[^.]*Small[^.]*Medium[^.]*(?:start|create)[^.]*record/i);
});

test('solo Medium defers only the record until work needs a checkpoint', async () => {
  const ship = await readSkill('ship', 'SKILL.md');
  assert.match(ship, /solo Medium[^.]*profile plan[^.]*defer[^.]*record/i);
  assert.match(ship, /independent review for nontrivial changes/i);
  const boundary = ship.split('\n').find(line => /checkpoint before a pause/i.test(line));
  for (const trigger of ['handoff', 'blocker', 'complexity', 'dispatch']) {
    assert.ok(boundary?.includes(trigger), trigger);
  }
  const land = await readSkill('land', 'SKILL.md');
  assert.match(land, /readiness only[^.]*single PR[^.]*solo Small[^.]*Medium[^.]*create none/i);
  assert.match(land, /checkpoint before merge, watch, stack or repair/i);
  assert.match(land, /independent reviewer approves/i);
});

test('open PRs retain repair history even when the record was deferred', async () => {
  const ship = await readSkill('ship', 'SKILL.md');
  const record = await readSkill('ship-record', 'references', 'record.md');
  for (const text of [ship, record]) {
    const rule = text.split('\n').find(line => /open PR/i.test(line) && /repair round/i.test(line));
    for (const field of ['checkpoint', 'total rounds', 'consecutive stalls', 'last evidence']) {
      assert.ok(rule?.includes(field), field);
    }
  }
  const resume = await readSkill('resume-work', 'SKILL.md');
  const continuation = resume.split('## Continue')[1];
  assert.match(continuation, /reconstruct missing counts/i);
  assert.match(continuation, /before retrying/i);
});

test('delivery skills share the consolidated design-principles bounded repair policy', async () => {
  const policy = await readSkill('design-principles', 'SKILL.md');
  assert.match(policy, /three consecutive[^.]*without[^.]*evidence/i);
  assert.match(policy, /six total[^.]*even/i);
  assert.match(policy, /two identical failures/i);
  for (const name of ['ship', 'land', 'resume-work']) {
    const skill = await readSkill(name, 'SKILL.md');
    assert.match(skill, /^dependencies: .*design-principles/m, name);
    assert.doesNotMatch(skill, /after three failed (?:repair )?rounds|five meaningful attempts/i, name);
  }
});

test('parallel workers feed one lead that alone opens or stacks PRs', async () => {
  const ship = await readSkill('ship', 'SKILL.md');
  const land = await readSkill('land', 'SKILL.md');
  assert.match(ship, /lead[^.]*alone opens or stacks PRs/i);
  assert.match(land, /only\s+(?:that|the)\s+lead\s+opens?\s+or\s+stacks?\s+PRs/i);
  assert.match(land, /merge[^.]*stack[^.]*bottom-up/i);
});

const roster = await readSkill('ship-record', 'references', 'models.md');
const names = [...roster.matchAll(/^- (\S.*)$/gm)].map(match => match[1].trim());

test('the frontier model roster lives once in ship-record and repo docs point to it', async () => {
  assert.ok(names.length, 'the roster needs at least one model');
  for (const excluded of ['gpt-6.1-sol', 'gpt-6-luna']) {
    assert.ok(!names.some(name => name.includes(excluded)));
    assert.ok(roster.split('\n').some(line => /never use/i.test(line) && line.includes(excluded)));
  }
  const project = await readSkill('setup-vskills', 'references', 'project.md');
  assert.match(project, /AGENTS\.md[^.]*(?:slim|brief|short)/i);
  assert.match(project, /(?:never|do not) copy model (?:lists|names|rosters)/i);
  const docs = [
    ['AGENTS.md', await fs.readFile(path.join(repo, 'AGENTS.md'), 'utf8')],
    ['README.md', await fs.readFile(path.join(repo, 'README.md'), 'utf8')],
    ['project.md', project],
  ];
  for (const [file, text] of docs) {
    assert.match(text, /references\/models\.md/, file);
    for (const name of names) assert.ok(!text.includes(name), file + ' duplicates ' + name);
  }
  const setupProfiles = await readSkill('setup-vskills', 'references', 'profiles.md');
  for (const name of names) assert.ok(!setupProfiles.includes(name), name);
});

test('the scaffolded AGENTS.md points at vskills and carries no model list', async t => {
  const root = await makeTmpDir('vskills-slim-context-');
  t.after(() => cleanup(root));
  const initializer = skillPath(repo, 'setup-vskills', 'scripts', 'init-context.mjs');
  await execFileAsync(process.execPath, [initializer, root]);
  const agents = await fs.readFile(path.join(root, 'AGENTS.md'), 'utf8');
  assert.match(agents, /ship-record references\/models\.md/);
  for (const name of names) assert.ok(!agents.includes(name), name);
});

test('a selective setup-vskills install also installs the roster with ship-record', async t => {
  const home = await makeTmpDir('vskills-setup-only-');
  t.after(() => cleanup(home));
  const bin = path.resolve(__dirname, '..', 'bin', 'vskills.js');
  await execFileAsync(process.execPath, [bin, 'init', '--only', 'setup-vskills'], { env: { ...process.env, HOME: home, USERPROFILE: home } });
  await fs.access(path.join(home, '.agents', 'skills', 'ship-record', 'references', 'models.md'));
});

test('the Small fast path reaches readiness without a record', async () => {
  const ship = await readSkill('ship', 'SKILL.md');
  const land = await readSkill('land', 'SKILL.md');
  assert.match(ship, /readiness[^.]*inline[^.]*no record/i);
  assert.match(land, /readiness only[^.]*single PR[^.]*solo Small[^.]*(?:create none|skip the record)/i);
  assert.match(land, /verdict compare --pr <n>/);
  assert.match(land, /stored verdict[^.]*current independent approval[^.]*verdict check/i);
  assert.match(land, /otherwise[^.]*verdict compare[^.]*without writing/i);
  assert.match(land, /merge only[^.]*stored[^.]*`verdict check`/i);
});
