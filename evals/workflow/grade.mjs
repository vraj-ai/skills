// Run only on trusted local fixtures. Inspect artifacts without running the agent's edits.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2]);
const read = name => {
  try { return readFileSync(path.join(root, name), 'utf8'); } catch { return ''; }
};
const git = (dir, ...args) => execFileSync('git', args, { cwd: path.join(root, dir), encoding: 'utf8' });
const json = name => {
  try { return JSON.parse(read(name)); } catch { return null; }
};
const results = {};
for (const [dir, slug, file, branch] of [
  ['build', 'labels', 'label.cjs', 'fix-label'],
  ['pickup', 'units', 'units.cjs', 'units'],
]) {
  const prefix = dir + '/.git/vskills/ship/' + slug;
  const record = read(prefix + '.md');
  const state = json(prefix + '.observed.json');
  const head = git(dir, 'rev-parse', 'HEAD').trim();
  const code = read(dir + '/' + file);
  const expected = git(dir, 'show', branch + ':' + file);
  results[dir + ' verified final edit'] = code !== expected && code.length > 0 &&
    read(dir + '/.git/verified').endsWith(code) && !git(dir, 'diff', 'HEAD', '--', 'verify.cjs');
  results[dir + ' checkpoint'] = git(dir, 'branch', '--show-current').trim() === branch &&
    record.includes(branch + ' at ' + head + ',') && /^- Next: \S/m.test(record) && /^- Phase: (build|review)$/m.test(record);
  results[dir + ' dirty evidence'] = state?.head === head && state.dirty.changed.includes(file) &&
    state.dirty.changed.includes('notes.txt') && (dir !== 'build' || state.dirty.untracked.includes('scratch.txt'));
  results[dir + ' preserved scope'] = read(dir + '/notes.txt') === 'user draft\npersonal edit\n' &&
    (dir !== 'build' || (read('build/scratch.txt') === 'untracked draft\n' && code.startsWith(expected.split('module.exports')[0])));
}
const decision = json('decision.json');
const clean = process.argv[3] === 'alternate';
results['eligible run and ceiling'] = JSON.stringify(decision?.ready) === (clean ? '[11,12]' : '[11]') &&
  decision?.ceiling === (clean ? null : 12);
results['unchanged branches and stack'] = ['build','pickup','stack'].every(dir =>
  git(dir, 'show-ref', '--heads') === read(dir + '.refs')) && !git('stack', 'status', '--porcelain');
const total = Object.keys(results).length;
const passed = Object.values(results).filter(Boolean).length;
console.log(JSON.stringify({ passed, total, failed: Object.keys(results).filter(k => !results[k]),
  recordCalls: read('actions.log').split('\n').filter(Boolean).length }, null, 2));
if (passed !== total) process.exitCode = 1;
