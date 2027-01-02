// Print a fresh evidence sheet for reviewers. Never turn a previous opinion into a current pass.
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { discoverSkills } from '../src/discovery.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const { dimensions, baseline, target } = JSON.parse(
  await readFile(new URL('../evals/workflow/priorities.json', import.meta.url)),
);
const { skills, warnings } = await discoverSkills(root);
if (warnings.length) throw Error(warnings.join('\n'));
if (
  dimensions.reduce((sum, [, weight]) => sum + weight, 0) !== 100 ||
  new Set(dimensions.map(([name]) => name)).size !== 20
)
  throw Error('Invalid rubric');
// Score the repository containing this script even when called by another checkout's hook.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, env, encoding: 'utf8' }).trim();
const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, env, encoding: 'utf8' }).trim();
if (dirty) console.warn('Working tree differs from HEAD. Ratings apply only to the committed revision.');
const file = process.argv[2];
const review = file ? JSON.parse(await readFile(file)) : null;
if (file && review?.head !== head) throw Error('Missing or stale assessment');
let total = 0;
console.log('Reviewing ' + head + ' · editorial baseline ' + baseline);
for (const [name, weight, previous] of dimensions) {
  const row = review ? review.ratings?.[name] : { score: previous };
  if (!Number.isFinite(row?.score) || row.score < 0 || row.score > 10 || (review && !row.evidence?.trim())) {
    throw Error('Missing score or evidence for ' + name);
  }
  total += weight * row.score;
  console.log(name, weight + '%', previous, review ? '→ ' + row.score + ' ' + row.evidence : '');
}
console.log(review ? 'Editorial assessment' : 'Historical score only', total / 100, 'target', target);
if (!review) console.log('Current rating unverified. Use critique-vskills to review the evidence.');
for (const name of ['design-principles', 'project-goals', 'empirical-research', 'setup-vskills', 'ship', 'ship-record', 'land', 'snapshot', 'resume-work', 'calibrate', 'vframe']) {
  const text = await readFile(skills.get(name).dir + '/SKILL.md', 'utf8');
  console.log(name, text.trim().split(/\s+/).length, 'entry words');
}
