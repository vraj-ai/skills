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
  assert.match(ship, /Small task that stays solo skips `vskills profile plan` and the ship record/);
  assert.match(ship, /run the repo's `verify-<app>`/);
  assert.match(ship, /Medium and Feature delivery, multi-PR stacks, and any task paused with `\/snapshot` keep a resumable record/);
  assert.match(ship, /Unless the Small fast path applies, start a minimal record/);
  const profiles = await readSkill('ship-record', 'references', 'profiles.md');
  assert.match(profiles, /solo\s+Small delivery may skip this plan and the ship record/);
});

test('parallel workers feed one lead that alone opens or stacks PRs', async () => {
  const ship = await readSkill('ship', 'SKILL.md');
  const land = await readSkill('land', 'SKILL.md');
  assert.match(ship, /Only that lead opens or stacks PRs/);
  assert.match(land, /only the lead opens or stacks PRs, and land merges the lead's stack bottom-up/);
});

test('the frontier model roster lives once in ship-record and repo docs point to it', async () => {
  const roster = await readSkill('ship-record', 'references', 'models.md');
  for (const m of ['Opus 5.6', 'Sonnet 5.6', 'Gemini 4 Neon', 'DeepSeek V4.1 Flash 1214', 'SWE 2.1', 'Grok 4.7']) {
    assert.ok(roster.includes(m), m);
  }
  assert.match(roster, /Never use `gpt-6\.1-sol` or `gpt-6-luna`/);

  const names = /Opus 5\.6|Sonnet 5\.6|Gemini 4 Neon|DeepSeek V4\.1 Flash 1214|SWE 2\.1|Grok 4\.7/;
  for (const f of ['AGENTS.md', 'README.md']) {
    const text = await fs.readFile(path.join(repo, f), 'utf8');
    assert.doesNotMatch(text, names, f + ' must point to the roster, not copy it');
    assert.match(text, /references\/models\.md/, f);
  }
  const setupProfiles = await readSkill('setup-vskills', 'references', 'profiles.md');
  assert.doesNotMatch(setupProfiles, names);
  const project = await readSkill('setup-vskills', 'references', 'project.md');
  assert.match(project, /Keep `AGENTS\.md` slim/);
  assert.match(project, /never copy model lists into repo instructions/);
});

test('the scaffolded AGENTS.md points at vskills and carries no model list', async t => {
  const root = await makeTmpDir('vskills-slim-context-');
  t.after(() => cleanup(root));
  const initializer = skillPath(repo, 'setup-vskills', 'scripts', 'init-context.mjs');
  await execFileAsync(process.execPath, [initializer, root]);
  const agents = await fs.readFile(path.join(root, 'AGENTS.md'), 'utf8');
  assert.match(agents, /ship-record references\/models\.md/);
  assert.doesNotMatch(agents, /Opus|Sonnet|Gemini|DeepSeek|Grok/);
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
  assert.match(ship, /readiness check inline and still creates no record/);
  assert.match(land, /For readiness only on a single PR from a solo Small fix with no record, create none/);
  assert.match(land, /verdict compare --pr <n>/);
  assert.match(land, /merge only on a stored `verdict check`/);
});
