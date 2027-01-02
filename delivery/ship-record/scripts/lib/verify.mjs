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
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, statSync } from 'node:fs';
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

function parseStageEntries(stageBuf) {
  const entries = [];
  for (const record of splitNullBuffers(stageBuf)) {
    const tab = record.indexOf(0x09);
    if (tab <= 0) continue;
    const meta = record.subarray(0, tab).toString('utf8').split(' ');
    if (meta.length < 3) continue;
    entries.push({
      mode: meta[0],
      sha: meta[1],
      stage: meta[2],
      relBuf: record.subarray(tab + 1),
    });
  }
  return entries;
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

  // Read index entries once for both hidden-tracked (--assume-unchanged /
  // --skip-worktree) mode checks and gitlink (submodule) enumeration.
  const stageBuf = git(root, ['ls-files', '--stage', '-z'], { encoding: null });
  const stageEntries = parseStageEntries(stageBuf);

  // Inspect tracked files flagged with --assume-unchanged (lowercase tag) or
  // --skip-worktree ('S'), which git status and git diff skip by default.
  let clean = statusBuf.length === 0;
  const lsVerboseBuf = git(root, ['ls-files', '-v', '-z'], { encoding: null });
  const hiddenTracked = splitNullBuffers(lsVerboseBuf)
    .filter((entry) => entry.length > 2 && entry[1] === 0x20 && ((entry[0] >= 0x61 && entry[0] <= 0x7a) || entry[0] === 0x53))
    .map((entry) => entry.subarray(2))
    .sort(Buffer.compare);

  let stageByHex = null;
  let fileModeEnabled = false;
  if (hiddenTracked.length > 0) {
    stageByHex = new Map();
    for (const entry of stageEntries) {
      if (entry.stage === '0') stageByHex.set(entry.relBuf.toString('hex'), entry);
    }
    fileModeEnabled = process.platform !== 'win32'
      && git(root, ['config', '--bool', 'core.filemode'], { allowFail: true })?.trim() !== 'false';
  }

  for (const relBuf of hiddenTracked) {
    const absPath = process.platform === 'win32'
      ? path.join(root, relBuf.toString('utf8'))
      : Buffer.concat([rootBuf, relBuf]);
    hash.update('hidden-tracked:').update(relBuf).update(':');
    let st;
    try {
      st = lstatSync(absPath);
    } catch (error) {
      if (error.code === 'ENOENT') {
        hash.update('missing\0');
        clean = false;
        continue;
      }
      throw new VerdictError(`cannot stat tracked file during verification (${error.code ?? error.message})`, 3);
    }
    hash.update(`mode:${st.mode}:`);
    let diskBytes = null;
    try {
      if (st.isSymbolicLink()) {
        diskBytes = readlinkSync(absPath, { encoding: 'buffer' });
        hash.update('symlink:').update(diskBytes);
      } else if (st.isFile()) {
        diskBytes = readFileSync(absPath);
        hash.update('file:').update(diskBytes);
      } else {
        hash.update('other');
      }
    } catch (error) {
      throw new VerdictError(`cannot read tracked file during verification (${error.code ?? error.message})`, 3);
    }
    hash.update('\0');
    if (clean) {
      const indexedEntry = stageByHex.get(relBuf.toString('hex'));
      if (!indexedEntry) {
        clean = false;
      } else if (!st.isFile() && !st.isSymbolicLink()) {
        clean = false;
      } else if (st.isSymbolicLink() !== (indexedEntry.mode === '120000')) {
        clean = false;
      } else if (st.isFile() && fileModeEnabled && ((st.mode & 0o100) !== 0) !== (indexedEntry.mode === '100755')) {
        clean = false;
      } else if (diskBytes !== null) {
        const relStr = relBuf.toString('utf8');
        const indexed = git(root, ['cat-file', 'blob', `:${relStr}`], { encoding: null, allowFail: true });
        if (!indexed || !indexed.equals(diskBytes)) clean = false;
      }
    }
  }

  // Enumerate gitlinks directly from the index (mode 160000) so edits inside
  // populated submodules cannot escape even when .gitmodules is deleted,
  // submodule.<name>.active is false, or the path contains parentheses/spaces.
  const gitlinks = stageEntries
    .filter((entry) => entry.mode === '160000')
    .sort((a, b) => Buffer.compare(a.relBuf, b.relBuf) || a.stage.localeCompare(b.stage));
  const seenGitlinks = new Set();
  for (const link of gitlinks) {
    hash.update('gitlink:').update(link.relBuf).update(`:${link.sha}:${link.stage}\0`);
    if (link.stage !== '0') unmerged = true;
    const key = link.relBuf.toString('hex');
    if (seenGitlinks.has(key)) continue;
    seenGitlinks.add(key);

    const absPath = process.platform === 'win32'
      ? path.join(root, link.relBuf.toString('utf8'))
      : Buffer.concat([rootBuf, link.relBuf]);
    const gitMarker = process.platform === 'win32'
      ? path.join(absPath, '.git')
      : Buffer.concat([absPath, Buffer.from(path.sep + '.git')]);
    if (!existsSync(gitMarker)) {
      hash.update('gitlink-unpopulated:').update(link.relBuf).update('\0');
      continue;
    }
    const relStr = link.relBuf.toString('utf8');
    if (process.platform !== 'win32' && !Buffer.from(relStr, 'utf8').equals(link.relBuf)) {
      throw new VerdictError('cannot inspect populated submodule with non-UTF-8 path during verification', 3);
    }
    const child = snapshotCheckout(path.join(root, relStr), visited);
    if (child.unmerged) unmerged = true;
    hash.update('gitlink-digest:').update(link.relBuf).update(`:${child.digest}\0`);
  }

  return {
    root,
    head,
    branch,
    clean,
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

const BARE_JS_FILE = /^[^\r\n]+\.(?:[cm]?js|[cm]?ts|jsx|tsx)$/i;

function expandBraces(pattern) {
  const match = pattern.match(/\{([^{}]+)\}/);
  if (!match) return [pattern];
  const prefix = pattern.slice(0, match.index);
  const suffix = pattern.slice(match.index + match[0].length);
  const out = [];
  for (const part of match[1].split(',')) {
    for (const expanded of expandBraces(`${prefix}${part}${suffix}`)) out.push(expanded);
  }
  return out;
}

function globSegmentToRegex(seg) {
  let src = '^';
  for (let i = 0; i < seg.length; i += 1) {
    const ch = seg[i];
    if (ch === '*') src += '.*';
    else if (ch === '?') src += '.';
    else if (ch === '[') {
      const close = seg.indexOf(']', i + 1);
      if (close !== -1) {
        let body = seg.slice(i + 1, close);
        if (body.startsWith('!')) body = `^${body.slice(1)}`;
        src += `[${body}]`;
        i = close;
      } else {
        src += '\\[';
      }
    } else if (/[.+^${}()|\\]/.test(ch)) {
      src += `\\${ch}`;
    } else {
      src += ch;
    }
  }
  return new RegExp(`${src}$`);
}

function expandSingleWorkspacePattern(baseDir, pattern) {
  const cleaned = String(pattern ?? '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned) return [];
  const segments = cleaned.split('/').filter(Boolean);
  let current = [baseDir];
  for (const seg of segments) {
    const next = [];
    for (const dir of current) {
      if (seg === '**') {
        const queue = [dir];
        while (queue.length > 0) {
          const d = queue.shift();
          next.push(d);
          let entries = [];
          try { entries = readdirSync(d, { withFileTypes: true }); } catch { continue; }
          for (const ent of entries) {
            if (ent.isDirectory() && ent.name !== 'node_modules' && ent.name !== '.git') {
              queue.push(path.join(d, ent.name));
            }
          }
        }
      } else if (/[*?[]/.test(seg)) {
        const re = globSegmentToRegex(seg);
        let entries = [];
        try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
        for (const ent of entries) {
          if (ent.isDirectory() && re.test(ent.name)) next.push(path.join(dir, ent.name));
        }
      } else {
        const candidate = path.join(dir, seg);
        try {
          if (statSync(candidate).isDirectory()) next.push(candidate);
        } catch {}
      }
    }
    current = next;
    if (current.length === 0) break;
  }
  return current;
}

function readWorkspaces(baseDir) {
  const pkgPath = path.join(baseDir, 'package.json');
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  } catch {
    return [];
  }
  const raw = Array.isArray(pkg?.workspaces)
    ? pkg.workspaces
    : (Array.isArray(pkg?.workspaces?.packages) ? pkg.workspaces.packages : []);
  const included = new Set();
  for (const entry of raw) {
    const text = String(entry ?? '').trim();
    if (!text) continue;
    const negated = text.startsWith('!');
    const body = negated ? text.slice(1) : text;
    for (const expanded of expandBraces(body)) {
      for (const dir of expandSingleWorkspacePattern(baseDir, expanded)) {
        if (negated) included.delete(dir);
        else included.add(dir);
      }
    }
  }
  const out = [];
  for (const dir of included) {
    let wsPkg;
    try {
      wsPkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
    } catch {
      continue;
    }
    out.push({ dir, name: typeof wsPkg?.name === 'string' ? wsPkg.name : null });
  }
  return out;
}

function extractSearchDirs(cwd, cmdArgs = []) {
  const baseRoots = [];
  const wsSelectors = [];
  let allWorkspaces = false;
  if (cwd) baseRoots.push(cwd);
  for (let i = 0; i < cmdArgs.length; i += 1) {
    const arg = cmdArgs[i];
    if (arg === '--') break;
    if (arg === '--workspaces' || arg === '-ws' || /^(?:--workspaces|-ws)=true$/i.test(arg)) {
      allWorkspaces = true;
      continue;
    }
    if (/^(?:--workspaces|-ws)=false$/i.test(arg)) {
      allWorkspaces = false;
      continue;
    }
    const wsEq = arg.match(/^(?:--workspace|-w)=(.+)$/);
    if (wsEq) {
      wsSelectors.push(wsEq[1]);
      continue;
    }
    if ((arg === '-w' || arg === '--workspace') && i + 1 < cmdArgs.length) {
      wsSelectors.push(cmdArgs[i + 1]);
      i += 1;
      continue;
    }
    const dirEq = arg.match(/^--(?:prefix|cwd|dir)=(.+)$/);
    if (dirEq && cwd) {
      baseRoots.push(path.resolve(cwd, dirEq[1]));
      continue;
    }
    if ((arg === '--prefix' || arg === '--cwd' || arg === '--dir' || arg === '-C') && i + 1 < cmdArgs.length && cwd) {
      baseRoots.push(path.resolve(cwd, cmdArgs[i + 1]));
      i += 1;
    }
  }

  const dirs = [...baseRoots];
  if (allWorkspaces || wsSelectors.length > 0) {
    for (const base of baseRoots) {
      const workspaces = readWorkspaces(base);
      if (allWorkspaces) {
        for (const ws of workspaces) dirs.push(ws.dir);
      } else {
        for (const sel of wsSelectors) {
          const selPath = path.resolve(base, sel);
          for (const ws of workspaces) {
            const relFromSel = path.relative(selPath, path.resolve(ws.dir));
            const underSel = relFromSel === '' || (!relFromSel.startsWith('..') && !path.isAbsolute(relFromSel));
            if (ws.name === sel || underSel) {
              dirs.push(ws.dir);
            }
          }
          try {
            if (statSync(selPath).isDirectory()) dirs.push(selPath);
          } catch {}
        }
      }
    }
  }
  return [...new Set(dirs)];
}

function unescapeTapLabel(label) {
  return label.replace(/\\([#\\])/g, '$1');
}

function isFileLoadLabel(name, searchDirs) {
  if (searchDirs && searchDirs.length > 0) {
    for (const dir of searchDirs) {
      try {
        if (statSync(path.resolve(dir, name)).isFile()) return true;
      } catch {}
    }
    return false;
  }
  return BARE_JS_FILE.test(name);
}

// Node's built-in test runner reports `✔ path/to/file (12ms)` / `ok 1 - path/to/file`
// with `tests 1` / `pass 1` when a file loads cleanly without registering any test cases.
// When search directories are known, verify labels against actual files on disk so
// extensionless empty files, `--prefix` subdirs, and TAP-escaped filenames are caught
// while real tests like `loads config.js` are never rejected.
function isNodeFileLoadOnly(text, searchDirs = null) {
  const testsMatch = text.match(/^(?:ℹ|#)\s*tests\s+([1-9]\d*)\s*$/im);
  const passMatch = text.match(/^(?:ℹ|#)\s*pass\s+([1-9]\d*)\s*$/im);
  if (!testsMatch || !passMatch) return false;
  const passCount = Number(passMatch[1]);
  const suitesCount = Number(text.match(/^(?:ℹ|#)\s*suites\s+(\d+)\s*$/im)?.[1] ?? 0);

  const lines = text.split(/\r?\n/);

  const openedGroups = new Map();
  const specLeaves = [];
  for (const line of lines) {
    const openMatch = line.match(/^(\s*)▶\s+(.+?)\s*$/);
    if (openMatch) {
      const key = `${openMatch[1]}\0${openMatch[2].trim()}`;
      openedGroups.set(key, (openedGroups.get(key) ?? 0) + 1);
      continue;
    }
    const passMatchLine = line.match(/^(\s*)✔\s+(.+?)\s+\([\d.]+m?s\)\s*$/);
    if (passMatchLine) {
      const name = passMatchLine[2].trim();
      const key = `${passMatchLine[1]}\0${name}`;
      const depth = openedGroups.get(key) ?? 0;
      if (depth > 0) {
        if (depth === 1) openedGroups.delete(key);
        else openedGroups.set(key, depth - 1);
      } else {
        specLeaves.push(name);
      }
    }
  }
  const specBareCount = specLeaves.filter((name) => isFileLoadLabel(name, searchDirs)).length;
  if (specLeaves.length > 0 && specBareCount === specLeaves.length) {
    return true;
  }
  if (suitesCount > 0 && specBareCount === passCount && specLeaves.length - specBareCount <= suitesCount) {
    return true;
  }

  const tapLeaves = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^\s*ok\s+\d+\s+-\s+(.+?)\s*$/);
    if (!match) continue;
    const rawName = match[1].trim();
    if (/(?<!\\)(?:\\\\)*#\s*(?:skip|todo)\b/i.test(rawName)) continue;
    let isSuite = false;
    if (i + 1 < lines.length && /^\s*---\s*$/.test(lines[i + 1])) {
      for (let j = i + 2; j < lines.length; j += 1) {
        if (/^\s*\.\.\.\s*$/.test(lines[j])) break;
        if (/^\s*type:\s*['"]?suite['"]?\s*$/i.test(lines[j])) {
          isSuite = true;
          break;
        }
      }
    }
    if (!isSuite) tapLeaves.push(unescapeTapLabel(rawName));
  }
  if (tapLeaves.length > 0 && tapLeaves.every((name) => isFileLoadLabel(name, searchDirs))) {
    return true;
  }
  return false;
}

export function detectZeroWork(output, cwdOrDirs = null) {
  const text = String(output ?? '');
  const searchDirs = Array.isArray(cwdOrDirs)
    ? cwdOrDirs
    : (cwdOrDirs ? [cwdOrDirs] : null);
  if (isNodeFileLoadOnly(text, searchDirs)) {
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
  const pathApi = path.win32;
  const lower = pathApi.basename(cmd).toLowerCase();
  const isNpm = lower === 'npm' || lower === 'npm.cmd';
  const isNpx = lower === 'npx' || lower === 'npx.cmd';
  if (!isNpm && !isNpx) return { cmd, args };

  const cliName = isNpm ? 'npm-cli.js' : 'npx-cli.js';
  const nodeForDir = (dir) => {
    const siblingNode = pathApi.join(dir, 'node.exe');
    return exists(siblingNode) ? siblingNode : execPath;
  };
  if (/^[a-z]:(?![\\/])/i.test(cmd)) {
    return { cmd, args };
  }
  if (/[\\/]/.test(cmd)) {
    const pinnedDir = pathApi.dirname(cmd);
    const pinnedCandidate = pathApi.join(pinnedDir, 'node_modules', 'npm', 'bin', cliName);
    if (exists(pinnedCandidate)) {
      return { cmd: nodeForDir(pinnedDir), args: [pinnedCandidate, ...args] };
    }
    return { cmd, args };
  }

  if (
    env.npm_execpath
    && pathApi.basename(env.npm_execpath).toLowerCase() === cliName
    && exists(env.npm_execpath)
  ) {
    const npmExecDir = pathApi.dirname(env.npm_execpath);
    const npmRootDir = pathApi.resolve(npmExecDir, '..', '..', '..');
    const npmNode = exists(pathApi.join(npmExecDir, 'node.exe'))
      ? pathApi.join(npmExecDir, 'node.exe')
      : nodeForDir(npmRootDir);
    return { cmd: npmNode, args: [env.npm_execpath, ...args] };
  }

  const dirs = [];
  for (const entry of String(env.PATH || env.Path || '').split(';')) {
    if (entry.trim()) dirs.push(entry.trim());
  }
  dirs.push(pathApi.dirname(execPath));
  for (const dir of dirs) {
    const candidate = pathApi.join(dir, 'node_modules', 'npm', 'bin', cliName);
    if (exists(candidate)) {
      return { cmd: nodeForDir(dir), args: [candidate, ...args] };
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
    const hint = process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(resolved.cmd)
      ? ' (invoke the underlying executable directly instead of a .cmd wrapper)'
      : '';
    console.error(`verify: FAILED — could not run ${cmdArgs[0]}: ${result.error.message}${hint}`);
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
    const zeroWork = detectZeroWork(`${result.stdout ?? ''}\n${result.stderr ?? ''}`, extractSearchDirs(cwd, cmdArgs));
    if (zeroWork) {
      console.error(`verify: FAILED — zero-work guard triggered (${zeroWork})`);
      return 4;
    }
  }

  const headLabel = after.head ? after.head.slice(0, 12) : 'unborn';
  console.log(`verify: OK  head=${headLabel}  clean=${after.clean}  command=${cmdArgs.join(' ')}`);
  return 0;
}
