// Shift-left mechanical verification gate:
//   1. Captures exact HEAD, index, tracked diff (no textconv), initialized
//      submodules recursively, and untracked file type/mode/symlink-target/content
//      digest before and after (raw Buffer paths).
//   2. Strips GIT_* env vars for both snapshots and the verified child command so
//      caller env vars cannot redirect verification to another checkout.
//   3. Resolves Windows npm/npx shims directly to their JS CLI entrypoints.
//   4. Fails closed (exit 3) on unresolved conflicts, git errors, unreadable
//      untracked files, or mid-run mutations (including inside dirty submodules).
//   5. Fails closed (exit 4) unless positive passing-test output is observed
//      (rejecting empty/all-skipped/file-load-only runs unless --allow-zero-tests).
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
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

function parseSubmoduleLines(text) {
  const entries = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line) continue;
    const match = line.match(/^([ +-U])([0-9a-f]{40,64}) ([^(\r\n]+?)(?: \([^)]*\))?$/);
    if (!match) {
      throw new VerdictError(`unrecognized git submodule status line: ${line}`, 3);
    }
    entries.push({ flag: match[1], sha: match[2], relPath: match[3], raw: line });
  }
  return entries.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

export function snapshotCheckout(cwd, visited = new Set()) {
  const root = git(cwd, ['rev-parse', '--show-toplevel'], { allowFail: true })?.trim();
  if (!root) throw new VerdictError('verify requires a git checkout', 2);
  const canonicalRoot = realpathSync(root);
  if (visited.has(canonicalRoot)) {
    throw new VerdictError(`recursive submodule cycle at ${root}`, 3);
  }
  visited.add(canonicalRoot);

  let unmerged = git(root, ['ls-files', '--unmerged']).trim().length > 0;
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

  // Inspect initialized submodules recursively so edits inside an already-dirty
  // submodule cannot escape detection.
  if (existsSync(path.join(root, '.gitmodules'))) {
    const subStatus = git(root, ['submodule', 'status']);
    for (const sub of parseSubmoduleLines(subStatus)) {
      hash.update(`submodule:${sub.raw}\0`);
      if (sub.flag === '-') continue;
      if (sub.flag === 'U') unmerged = true;
      const subDir = path.join(root, sub.relPath);
      const child = snapshotCheckout(subDir, visited);
      if (child.unmerged) unmerged = true;
      hash.update(`submodule-digest:${sub.relPath}:${child.digest}\0`);
    }
  }

  return {
    root,
    head,
    branch,
    clean: statusBuf.length === 0,
    unmerged,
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

const BARE_JS_FILE = /^\S+\.(?:[cm]?js|[cm]?ts|jsx|tsx)$/i;

// Node's built-in test runner reports `✔ path/to/file.js (12ms)` / `ok 1 - path/to/file.js`
// with `tests 1` / `pass 1` when a file loads cleanly without registering any test cases.
function isNodeFileLoadOnly(text) {
  const hasNodeSummary = /^(?:ℹ|#)\s*tests\s+[1-9]\d*\s*$/im.test(text)
    && /^(?:ℹ|#)\s*pass\s+[1-9]\d*\s*$/im.test(text);
  if (!hasNodeSummary) return false;
  const specPasses = [...text.matchAll(/^✔\s+(.+?)\s+\([\d.]+m?s\)\s*$/gm)].map((m) => m[1].trim());
  if (specPasses.length > 0 && specPasses.every((name) => BARE_JS_FILE.test(name))) {
    return true;
  }
  const tapPasses = [...text.matchAll(/^ok\s+\d+\s+-\s+(.+?)\s*$/gm)]
    .map((m) => m[1].trim())
    .filter((name) => !/#\s*(?:skip|todo)\b/i.test(name));
  if (tapPasses.length > 0 && tapPasses.every((name) => BARE_JS_FILE.test(name))) {
    return true;
  }
  return false;
}

export function detectZeroWork(output) {
  const text = String(output ?? '');
  if (isNodeFileLoadOnly(text)) {
    return 'Node test runner only loaded file(s) without executing test cases';
  }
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
    reasons.push('index, tracked files, submodules or untracked files changed during the run');
  }
  return reasons;
}

// On Windows, `npm` and `npx` are `.cmd` batch shims that `spawnSync` cannot
// execute directly without a shell. Resolve them to their underlying JS CLI
// entrypoints and run through `process.execPath`, preserving exact argv boundaries.
export function resolveCommand(
  cmd,
  args,
  {
    platform = process.platform,
    env = process.env,
    execPath = process.execPath,
    exists = existsSync,
  } = {},
) {
  if (platform !== 'win32') return { cmd, args };
  const lower = path.basename(cmd).toLowerCase();
  const isNpm = lower === 'npm' || lower === 'npm.cmd';
  const isNpx = lower === 'npx' || lower === 'npx.cmd';
  if (!isNpm && !isNpx) return { cmd, args };

  const pathApi = path.win32;
  if (isNpm && env.npm_execpath && /\.(?:[cm]?js)$/i.test(env.npm_execpath) && exists(env.npm_execpath)) {
    return { cmd: execPath, args: [env.npm_execpath, ...args] };
  }

  const cliName = isNpm ? 'npm-cli.js' : 'npx-cli.js';
  const dirs = [pathApi.dirname(execPath)];
  for (const entry of String(env.PATH || env.Path || '').split(';')) {
    if (entry.trim()) dirs.push(entry.trim());
  }
  for (const dir of dirs) {
    const candidate = pathApi.join(dir, 'node_modules', 'npm', 'bin', cliName);
    if (exists(candidate)) {
      return { cmd: execPath, args: [candidate, ...args] };
    }
  }
  return { cmd, args };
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

  const childEnv = cleanGitEnv();
  const resolved = resolveCommand(cmdArgs[0], cmdArgs.slice(1), { env: childEnv });
  const result = spawnSync(resolved.cmd, resolved.args, {
    cwd,
    env: childEnv,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);

  if (result.error) {
    console.error(`verify: FAILED — could not run ${cmdArgs[0]}: ${result.error.message}`);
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
