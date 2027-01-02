// Shift-left mechanical verification gate:
//   1. Captures exact HEAD, index, tracked diff (no textconv) and untracked file
//      type/mode/symlink-target/content digest before and after (raw Buffer paths).
//   2. Strips GIT_* env vars for both snapshots and the verified child command so
//      caller env vars cannot redirect verification to another checkout.
//   3. Fails closed (exit 3) on unresolved conflicts, git diff errors, unreadable
//      untracked files, or mid-run mutations.
//   4. Fails closed (exit 4) unless positive passing-test output is observed
//      (or --allow-zero-tests is passed explicitly for non-test commands).
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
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

function git(cwd, args, { allowFail = false, encoding = 'utf8' } = {}) {
  try {
    return execFileSync('git', args, {
      cwd,
      env: cleanGitEnv(),
      encoding,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    if (allowFail) return null;
    const detail = String(error.stderr || error.message || '').trim();
    throw new VerdictError(`git ${args[0]} failed while inspecting checkout${detail ? `: ${detail}` : ''}`, 3);
  }
}

function splitNullBuffers(buf) {
  const out = [];
  let start = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0) {
      if (i > start) out.push(buf.subarray(start, i));
      start = i + 1;
    }
  }
  if (start < buf.length) out.push(buf.subarray(start));
  return out;
}

export function snapshotCheckout(cwd) {
  const root = git(cwd, ['rev-parse', '--show-toplevel'], { allowFail: true })?.trim();
  if (!root) throw new VerdictError('verify requires a git checkout', 2);

  const unmerged = git(root, ['ls-files', '--unmerged']).trim();
  const head = git(root, ['rev-parse', '--verify', 'HEAD^{commit}'], { allowFail: true })?.trim() ?? null;
  const branch = git(root, ['branch', '--show-current'], { allowFail: true })?.trim() ?? '';
  const statusBuf = git(
    root,
    ['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all'],
    { encoding: null },
  );

  const hash = createHash('sha256');
  hash.update(`head:${head ?? 'unborn'}\0branch:${branch}\0status:`);
  hash.update(statusBuf);
  hash.update('\0');

  const stagedArgs = head
    ? ['diff', '--cached', '--binary', '--no-color', '--no-ext-diff', '--no-textconv', head, '--']
    : ['diff', '--cached', '--binary', '--no-color', '--no-ext-diff', '--no-textconv', '--'];
  const stagedDiff = git(root, stagedArgs, { encoding: null });
  const worktreeDiff = git(root, ['diff', '--binary', '--no-color', '--no-ext-diff', '--no-textconv', '--'], {
    encoding: null,
  });
  hash.update('staged:').update(stagedDiff).update('\0worktree:').update(worktreeDiff).update('\0');

  const rootBuf = Buffer.from(root + path.sep);
  const untracked = splitNullBuffers(statusBuf)
    .filter((entry) => entry.length > 3 && entry[0] === 0x3f && entry[1] === 0x3f && entry[2] === 0x20)
    .map((entry) => entry.subarray(3))
    .sort(Buffer.compare);

  for (const relBuf of untracked) {
    const absPath = process.platform === 'win32'
      ? path.join(root, relBuf.toString('utf8'))
      : Buffer.concat([rootBuf, relBuf]);
    hash.update('untracked:').update(relBuf).update(':');
    let st;
    try {
      st = lstatSync(absPath);
    } catch (error) {
      throw new VerdictError(`cannot stat untracked file during verification (${error.code ?? error.message})`, 3);
    }
    hash.update(`mode:${st.mode}:`);
    try {
      if (st.isSymbolicLink()) {
        hash.update('symlink:').update(readlinkSync(absPath, { encoding: 'buffer' }));
      } else if (st.isFile()) {
        hash.update('file:').update(readFileSync(absPath));
      } else {
        hash.update('other');
      }
    } catch (error) {
      throw new VerdictError(`cannot read untracked file during verification (${error.code ?? error.message})`, 3);
    }
    hash.update('\0');
  }

  return {
    root,
    head,
    branch,
    clean: statusBuf.length === 0,
    unmerged: unmerged.length > 0,
    digest: hash.digest('hex'),
  };
}

// Explicit zero-pass summary lines (e.g. Node TAP / spec `# pass 0` or `ℹ pass 0`)
// override generic `ok 1 - group` suite wrapper lines when no positive summary exists.
const EXPLICIT_ZERO_SUMMARY = [
  { pattern: /^(?:ℹ|#)\s*pass\s+0\s*$/im, reason: 'reported 0 passing tests' },
  { pattern: /^(?:ℹ|#)\s*tests\s+0\s*$/im, reason: 'reported 0 tests' },
  { pattern: /^\s*Tests:\s*0\s+total\b/im, reason: 'Tests: 0 total' },
];

// Anchor every positive pattern to reporter summary lines so ordinary test names
// like "should pass 1 argument" cannot spoof a passing run.
const STRONG_POSITIVE_PATTERNS = [
  /^(?:ℹ|#)?\s*(?:pass|passed)\s+[1-9]\d*\s*$/im,
  /^\s*[1-9]\d*\s+(?:passing|passed|tests?\s+passed)\b/im,
  /^=+\s*[1-9]\d*\s+passed\b/im,
  /^\s*Tests:\s*(?:[^,\n]*,\s*)?[1-9]\d*\s+passed\b/im,
  /^test result:\s*ok\.\s*[1-9]\d*\s+passed\b/im,
  /^ok[ ]*\t\S+(?!.*\[no tests to run\])/m,
];

const TAP_POSITIVE_LINE = /^ok\s+[1-9]\d*\b(?!.*#\s*(?:skip|todo)\b)/im;

const ZERO_WORK_PATTERNS = [
  { pattern: /(?:^|\s)(?:ℹ|#)?\s*tests\s+0\b/im, reason: 'reported 0 tests' },
  { pattern: /(?:^|\s)(?:ℹ|#)?\s*pass\s+0\b/im, reason: 'reported 0 passing tests' },
  { pattern: /\bTests:\s*0\s+total\b/i, reason: 'Tests: 0 total' },
  { pattern: /\bran\s+0\s+tests?\b/i, reason: 'ran 0 tests' },
  { pattern: /\brunning\s+0\s+tests?\b/i, reason: 'running 0 tests' },
  { pattern: /\bcollected\s+0\s+items?\b/i, reason: 'collected 0 items' },
  { pattern: /\bno\s+test\s+files?\s+found\b/i, reason: 'no test files found' },
  { pattern: /\bno\s+tests?\s+(?:ran|found|to\s+run)\b/i, reason: 'no tests ran' },
  { pattern: /\[no tests? (?:to run|files)\]/i, reason: 'no tests executed' },
  { pattern: /\b0\s+passing\b/i, reason: '0 passing' },
  { pattern: /\b0\s+passed,\s*0\s+total\b/i, reason: '0 passed, 0 total' },
];

export function detectZeroWork(output) {
  const text = String(output ?? '');
  if (STRONG_POSITIVE_PATTERNS.some((pattern) => pattern.test(text))) return null;
  for (const { pattern, reason } of EXPLICIT_ZERO_SUMMARY) {
    if (pattern.test(text)) return reason;
  }
  if (TAP_POSITIVE_LINE.test(text)) return null;
  for (const { pattern, reason } of ZERO_WORK_PATTERNS) {
    if (pattern.test(text)) return reason;
  }
  return 'no passing test count observed (pass --allow-zero-tests for non-test commands)';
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
  const result = spawnSync(cmd, args, {
    cwd,
    env: cleanGitEnv(),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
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
