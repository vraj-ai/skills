// Shift-left mechanical verification gate:
//   1. Captures exact HEAD, index, tracked diff and untracked file digest before and after.
//   2. Fails closed (exit 3) if the checkout has unresolved conflicts or mutates mid-run.
//   3. Fails closed (exit 4) if a passing command appears to have executed zero tests.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { VerdictError } from './verdict.mjs';

function cleanGitEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^GIT_/i.test(key)) delete env[key];
  }
  env.GIT_TERMINAL_PROMPT = '0';
  return env;
}

function git(cwd, args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd,
      env: cleanGitEnv(),
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (error) {
    if (allowFail) return null;
    throw error;
  }
}

export function snapshotCheckout(cwd) {
  const root = git(cwd, ['rev-parse', '--show-toplevel'], { allowFail: true })?.trim();
  if (!root) throw new VerdictError('verify requires a git checkout', 2);

  const unmerged = git(root, ['ls-files', '--unmerged'], { allowFail: true })?.trim() ?? '';
  const head = git(root, ['rev-parse', '--verify', 'HEAD^{commit}'], { allowFail: true })?.trim() ?? null;
  const branch = git(root, ['branch', '--show-current'], { allowFail: true })?.trim() ?? '';
  const status = git(root, ['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all']) ?? '';

  const hash = createHash('sha256');
  hash.update(`head:${head ?? 'unborn'}\0branch:${branch}\0status:${status}\0`);

  const stagedDiff = head
    ? (git(root, ['diff', '--cached', '--binary', '--no-color', '--no-ext-diff', head, '--'], { allowFail: true }) ?? '')
    : (git(root, ['diff', '--cached', '--binary', '--no-color', '--no-ext-diff', '--'], { allowFail: true }) ?? '');
  const worktreeDiff = git(root, ['diff', '--binary', '--no-color', '--no-ext-diff', '--'], { allowFail: true }) ?? '';
  hash.update('staged:').update(stagedDiff).update('\0worktree:').update(worktreeDiff).update('\0');

  const untracked = status
    .split('\0')
    .filter((entry) => entry.startsWith('?? '))
    .map((entry) => entry.slice(3))
    .sort();
  for (const rel of untracked) {
    const abs = path.join(root, rel);
    hash.update(`untracked:${rel}:`);
    try {
      const st = lstatSync(abs);
      if (st.isFile()) hash.update(readFileSync(abs));
      else hash.update(`mode:${st.mode}`);
    } catch {
      hash.update('missing');
    }
    hash.update('\0');
  }

  return {
    root,
    head,
    branch,
    clean: status.length === 0,
    unmerged: unmerged.length > 0,
    digest: hash.digest('hex'),
  };
}

const POSITIVE_TEST_PATTERNS = [
  /(?:^|\s)(?:ℹ\s*)?(?:pass|passed)\s+[1-9]\d*\b/im,
  /\b[1-9]\d*\s+(?:passing|passed|tests?\s+passed)\b/i,
  /\btests?\s+[1-9]\d*\b/i,
  /\btest result: ok\.\s*[1-9]\d*\s+passed\b/i,
];

const ZERO_WORK_PATTERNS = [
  { pattern: /(?:^|\s)(?:ℹ\s*)?tests\s+0\b/im, reason: 'reported 0 tests' },
  { pattern: /\bran\s+0\s+tests?\b/i, reason: 'ran 0 tests' },
  { pattern: /\brunning\s+0\s+tests?\b/i, reason: 'running 0 tests' },
  { pattern: /\bcollected\s+0\s+items?\b/i, reason: 'collected 0 items' },
  { pattern: /\bno\s+tests?\s+(?:ran|found|to\s+run)\b/i, reason: 'no tests ran' },
  { pattern: /\[no test files\]/i, reason: 'no test files' },
  { pattern: /\b0\s+passing\b/i, reason: '0 passing' },
  { pattern: /\b0\s+passed,\s*0\s+total\b/i, reason: '0 passed, 0 total' },
];

export function detectZeroWork(output) {
  const text = String(output ?? '');
  if (POSITIVE_TEST_PATTERNS.some((pattern) => pattern.test(text))) return null;
  for (const { pattern, reason } of ZERO_WORK_PATTERNS) {
    if (pattern.test(text)) return reason;
  }
  return null;
}

export function diffSnapshots(before, after) {
  const reasons = [];
  if (before.head !== after.head) {
    reasons.push(`HEAD changed (${before.head?.slice(0, 12) ?? 'none'} -> ${after.head?.slice(0, 12) ?? 'none'})`);
  }
  if (before.branch !== after.branch) {
    reasons.push(`branch changed (${before.branch || 'detached'} -> ${after.branch || 'detached'})`);
  }
  if (before.digest !== after.digest && reasons.length === 0) {
    reasons.push('index, tracked files or untracked files changed during the run');
  }
  return reasons;
}

export function runVerify(argv, cwd = process.cwd()) {
  const sep = argv.indexOf('--');
  const flagArgs = sep === -1 ? [] : argv.slice(0, sep);
  const cmdArgs = sep === -1 ? argv : argv.slice(sep + 1);

  let allowZeroTests = false;
  for (const flag of flagArgs) {
    if (flag === '--allow-zero-tests') allowZeroTests = true;
    else throw new VerdictError(`unknown verify option "${flag}"`, 2);
  }
  if (!cmdArgs.length || cmdArgs[0].startsWith('--')) {
    throw new VerdictError('usage: verify [--allow-zero-tests] -- <command> [args...]', 2);
  }

  const before = snapshotCheckout(cwd);
  if (before.unmerged) {
    console.error('verify: FAILED — checkout has unresolved merge conflicts');
    return 3;
  }

  const [cmd, ...args] = cmdArgs;
  const result = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);

  if (result.error) {
    console.error(`verify: FAILED — could not run ${cmd}: ${result.error.message}`);
    return 2;
  }
  if (result.status !== 0) {
    return result.status ?? 1;
  }

  const after = snapshotCheckout(cwd);
  if (after.unmerged) {
    console.error('verify: FAILED — checkout has unresolved merge conflicts after run');
    return 3;
  }
  const mutations = diffSnapshots(before, after);
  if (mutations.length > 0) {
    console.error(`verify: FAILED — checkout mutated during verification (${mutations.join('; ')})`);
    return 3;
  }

  if (!allowZeroTests) {
    const zeroWork = detectZeroWork(`${result.stdout ?? ''}\n${result.stderr ?? ''}`);
    if (zeroWork) {
      console.error(`verify: FAILED — zero-work guard triggered (${zeroWork})`);
      return 4;
    }
  }

  const headLabel = after.head ? after.head.slice(0, 12) : 'unborn';
  console.log(`verify: OK  head=${headLabel}  clean=${after.clean}  command=${cmdArgs.join(' ')}`);
  return 0;
}
