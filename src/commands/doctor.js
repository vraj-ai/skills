import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { discoverSkills } from '../discovery.js';
import { readManifest } from '../manifest.js';
import { resolveSelection } from '../selection.js';
import { resolveClosure } from '../deps.js';
import { hashDir } from '../hash.js';

// Check the selection even when an interrupted update never recorded a skill.
// Older installations without a saved selection follow update's manifest roots.
export async function runDoctor({ repoRoot, installRoot, targets, selection, catalogue }) {
  const { skills, warnings } = catalogue ?? await discoverSkills(repoRoot);
  const { skills: managed } = await readManifest(installRoot);
  const issues = [...warnings];
  const installed = Object.keys(managed);
  const roots = selection
    ? [...resolveSelection({ skills, stored: selection }).names]
    : installed;
  const { order, errors } = resolveClosure(skills, roots.filter(name => skills.has(name)));
  for (const error of errors) {
    issues.push(error.cycle ? 'dependency cycle: ' + error.cycle.join(' -> ') : 'unknown dependency: ' + error.missing);
  }
  if (!order.length) issues.push('no selected catalogue skills found; check the selection or run vskills init');
  const expected = new Set(order);
  for (const name of installed) {
    if (!expected.has(name)) issues.push(name + ': managed but no longer selected or available');
  }

  let links = 0;
  for (const name of order) {
    const dir = path.join(installRoot, name);
    const entry = managed[name];
    let canonical;
    try {
      canonical = await realpath(dir);
      const hash = await hashDir(dir);
      if (!entry) issues.push(dir + ': unmanaged copy');
      else if (hash !== entry.contentHash) issues.push(dir + ': locally modified');
      else if (hash !== await hashDir(skills.get(name).dir)) issues.push(dir + ': differs from this CLI catalogue');
    } catch (error) {
      issues.push(dir + ': missing or unreadable (' + error.code + ')');
    }
    for (const target of targets) {
      const link = path.join(target, name);
      try {
        if (!(await lstat(link)).isSymbolicLink() || await realpath(link) !== canonical) {
          issues.push(link + ': conflicts with the managed link');
        } else {
          links++;
        }
      } catch (error) {
        issues.push(link + ': missing or broken link (' + error.code + ')');
      }
    }
  }
  const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
  const summary = `vskills doctor: ${count(order.length, 'skill')}, ${count(targets.length, 'target')}, ${links}/${order.length * targets.length} links, ${count(issues.length, 'issue')}`;
  return { issues, summary, skillDirs: order.map((name) => skills.get(name).dir) };
}
