// A review aid for tracked changes, including the index and working tree.
// Emit reasons and locations only. Never print source lines or rewrite tests.
import { execFileSync } from 'node:child_process';

const base = process.argv[2];
if (!base || process.argv.length !== 3) throw Error('usage: node check-quality.mjs BASE');
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
const git = (...args) => execFileSync('git', args, { env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const revision = git('rev-parse', '--verify', '--end-of-options', base + '^{commit}').trim();
const diff = git('diff', '--no-color', '--no-ext-diff', '--no-textconv', '--unified=0', revision, '--');
const flags = new Set();
let file, hunk;
for (const line of diff.split('\n')) {
  if (line.startsWith('diff --git ')) {
    file = line.slice(11);
    hunk = '';
  } else if (line.startsWith('@@ ')) {
    hunk = line.split(' @@')[0].slice(3);
  } else if (hunk && /^[+-]/.test(line) && !/\.(md|rst|txt)$/i.test(file)) {
    const flag = (reason) => flags.add(JSON.stringify(file) + ' ' + hunk + ' ' + reason);
    if (
      line[0] === '+' &&
      /\.(skip|only)\s*[(.]|\b[xf](it|describe|test)\(|@(?:ts-ignore|ts-nocheck)|eslint-disable|istanbul ignore|noqa\b|pytest\.mark\.(skip|xfail)|continue-on-error:\s*true|\|\|\s*true/.test(
        line,
      )
    ) {
      flag('new skip, suppression or failure bypass');
    }
    if (line[0] === '-' && /\b(assert\w*|expect|should|test|it|describe)\s*[.( ]/.test(line)) {
      flag('removed or replaced check');
    }
    if (/threshold|coverage[_.-]?(?:floor|minimum|limit)|min-rank1|fail[_-]under|\bexclude\b|allow_failure/i.test(line)) {
      flag('quality floor or exclusions changed');
    }
  }
}
for (const flag of flags) console.log(flag);
console.log(flags.size + ' review signals. Inspect untracked files and replacements separately.');
