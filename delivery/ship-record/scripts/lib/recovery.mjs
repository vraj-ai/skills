import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { VerdictError } from './verdict.mjs';

const sensitive = /(?:^|\/)(?:\.env(?:\..*)?|\.ssh|\.aws|\.npmrc|\.netrc|id_rsa|id_ed25519|credentials?(?:\..*)?|secrets?(?:\..*)?|[^/]+\.(?:pem|key|p12|pfx))(?:\/|$)/i;
const portable = name => typeof name === 'string' && !sensitive.test(name)
  && !/[\x00-\x1f\x7f\ufffd]/.test(name) && !name.split(/[\\/]/).some(part => !part || part === '..' || part === '.git');
const policy = /(?:^|\/)(?:AGENTS\.md|CLAUDE\.md|requirements?\.[^/]+|package\.json)$/i;
const verifier = /(?:^|\/)verify(?:[-_.][^/]+)?(?:\/|$)/i;
const hash = data => createHash('sha256').update(data).digest('hex');
export const recordId = text => hash(text.trim().replace(/\r\n/g, '\n'));

// Only paths listed by local Git reach the filesystem. An imported name cannot
// request reads of ignored files, arbitrary paths, or symlink targets.
function workingId(root, name, budget) {
  const file = path.join(root, name);
  let fd;
  try {
    if (realpathSync(path.dirname(file)) !== path.dirname(file)) return null;
    const before = lstatSync(file);
    if (!before.isFile() || before.size > Math.min(budget.bytes, 4 * 1024 * 1024)) return null;
    budget.bytes -= before.size;
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const bytes = Buffer.alloc(before.size);
    if (readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) return null;
    const after = fstatSync(fd);
    if (['dev', 'ino', 'size', 'ctimeMs', 'mtimeMs'].some(k => before[k] !== after[k])) return null;
    return (before.mode & 0o111 ? '100755:' : '100644:') + hash(bytes);
  } catch (error) {
    return error.code === 'ENOENT' && fd === undefined ? 'absent' : null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function captureInputs(worktree, expected = []) {
  const dirty = { changed: [], untracked: [] };
  const intent = new Set();
  const inputs = [];
  let incomplete = false;
  const root = realpathSync(worktree);
  const list = args => execFileSync('git', ['--no-optional-locks', ...args, '-z'], {
    cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: 'pipe',
  }).split('\0').filter(Boolean);
  try {
    for (const entry of list(['status', '--porcelain=v1', '--no-renames', '--untracked-files=all'])) {
      const name = entry.slice(3);
      if (entry.startsWith(' A ')) intent.add(name);
      if (!portable(name)) incomplete = true;
      else (entry.startsWith('?? ') ? dirty.untracked : dirty.changed).push(name);
    }
    const selected = new Set([...dirty.changed, ...dirty.untracked]);
    const wanted = new Set(expected);
    const index = new Map();
    for (const row of list(['ls-files', '--stage'])) {
      const [meta, name, extra] = row.split('\t');
      if (!selected.has(name) && !wanted.has(name) && !policy.test(name) && !verifier.test(name)) continue;
      if (!portable(name) || extra !== undefined) { incomplete = true; continue; }
      const [mode, id, stage] = meta.split(' ');
      selected.add(name);
      // Intent-to-add and a staged empty file share the same blob ID.
      if (intent.has(name)) index.set(name, 'intent');
      else index.set(name, stage === '0' && /^100(644|755)$/.test(mode) ? mode + ':' + id : null);
    }
    const budget = { bytes: 32 * 1024 * 1024 };
    for (const name of selected) {
      if (inputs.length >= 512) { incomplete = true; break; }
      inputs.push({ path: name, index: index.has(name) ? index.get(name) : 'absent', worktree: workingId(root, name, budget) });
    }
  } catch {
    incomplete = true;
  }
  return { dirty, inputs, incomplete };
}

// Project only supported fields from the transfer. Never import arbitrary
// metadata as a local observation, approval, or instruction.
export function sourceEvidence(prefix, record) {
  const slug = prefix.match(/^<!-- vskills-handoff slug="([^"\r\n]+)"/)?.[1] ?? null;
  const attested = positionOf(record);
  const legacy = {
    version: 1, branch: prefix.match(/^- Branch: (\S+)/m)?.[1] ?? null,
    head: prefix.match(/^- Head: ([a-f0-9]{7,64})/m)?.[1] ?? null,
    dirty: { changed: [], untracked: [] }, incomplete: true,
  };
  for (const [, kind, name] of prefix.matchAll(/^  - (changed|untracked): (.+)$/gm)) {
    if (portable(name)) legacy.dirty[kind].push(name);
  }
  let captured = legacy;
  if (/^## Observation\r?$/m.test(prefix)) {
    try {
      const data = JSON.parse(prefix.match(/^## Observation\r?\n\r?\n```json\r?\n(.+)\r?\n```/m)[1]);
      if (data.version !== 2 || data.head !== legacy.head || data.branch !== (legacy.branch ?? '')
          || JSON.stringify(data.dirty) !== JSON.stringify(legacy.dirty) || !validCapture(data)) throw Error();
      const inputs = data.inputs.map(({ path, index, worktree }) => ({ path, index, worktree }));
      const upstream = data.upstream;
      captured = {
        ...legacy, version: 2, capturedAt: data.capturedAt, inputs, incomplete: data.incomplete,
        priorUnresolved: data.priorUnresolved === true,
        pushed: data.pushed === true,
        upstream: upstream && typeof upstream.ref === 'string' && typeof upstream.head === 'string' && /^[a-f0-9]{40,64}$/.test(upstream.head)
          ? { ref: upstream.ref, head: upstream.head, ahead: Number(upstream.ahead), behind: Number(upstream.behind) } : null,
      };
    } catch {
      throw new VerdictError('invalid handoff observation', 1);
    }
  }
  return { version: 1, slug, attested, captured };
}

const validId = value => value === null || value === 'absent' || value === 'intent' ||
  (typeof value === 'string' && /^100(?:644|755):(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value));

export function validCapture(data) {
  if (![1, 2].includes(data?.version) || !Array.isArray(data.dirty?.changed) || !Array.isArray(data.dirty.untracked)) return false;
  if (data.head !== null && (typeof data.head !== 'string' || !/^[0-9a-f]{7,64}$/.test(data.head))) return false;
  const dirty = new Set([...data.dirty.changed, ...data.dirty.untracked]);
  if (![...dirty].every(portable)) return false;
  if (data.version === 1) return data.inputs === undefined;
  return typeof data.capturedAt === 'string' && Number.isFinite(Date.parse(data.capturedAt))
    && typeof data.incomplete === 'boolean' && Array.isArray(data.inputs) && data.inputs.length <= 512
    && data.inputs.every(item => item && portable(item.path) && validId(item.index) && validId(item.worktree)
      && (dirty.has(item.path) || policy.test(item.path) || verifier.test(item.path)));
}

export function positionOf({ time, branch, head, worktree }) {
  return { time, branch, head, worktree };
}

export function describe({ version, branch, head, worktree, capturedAt, dirty, upstream, pushed, incomplete, priorUnresolved }) {
  return { version, branch, head, worktree, capturedAt, dirty, upstream, pushed, incomplete, priorUnresolved };
}

export function pathsOf(observation) {
  return observation?.inputs?.map(item => item.path) ?? [];
}

export function compare(saved, current) {
  const dirty = obs => new Set([...obs.dirty.changed, ...obs.dirty.untracked]);
  const then = dirty(saved);
  const now = dirty(current);
  const result = {
    missingDirty: [...then].filter(name => !now.has(name)),
    newDirty: [...now].filter(name => !then.has(name)),
    indexChanged: [], worktreeChanged: [], requirementsChanged: [], verifierChanged: [], unknown: [],
  };
  if (saved.version !== 2) result.unknown.push('legacy observation lacks fingerprints');
  if (saved.priorUnresolved) result.unknown.push('unresolved earlier evidence, recover the original checkpoint');
  if (saved.incomplete || current.incomplete) result.unknown.push('incomplete or excluded inputs');
  const files = obs => new Map(obs.inputs?.map(item => [item.path, item]));
  const before = files(saved);
  const after = files(current);
  for (const name of new Set([...then, ...before.keys(), ...after.keys()])) {
    const required = policy.test(name);
    const verify = verifier.test(name);
    if (!then.has(name) && !required && !verify) continue;
    const a = before.get(name);
    const b = after.get(name);
    if ((!a && (saved.incomplete || then.has(name))) || (!b && (current.incomplete || now.has(name)))) {
      result.unknown.push(name);
      continue;
    }
    let changed = false;
    for (const key of ['index', 'worktree']) {
      const oldId = a ? a[key] : 'absent';
      const newId = b ? b[key] : 'absent';
      if (!oldId || !newId) {
        if (!result.unknown.includes(name)) result.unknown.push(name);
      } else if (oldId !== newId) {
        result[key + 'Changed'].push(name);
        changed = true;
      }
    }
    if (changed && required) result.requirementsChanged.push(name);
    if (changed && verify) result.verifierChanged.push(name);
  }
  return result;
}

export function summary(view) {
  const short = (s, length = 160) => s?.length > length ? s.slice(0, length) + '…' : s;
  const at = p => p ? (p.branch || '?') + '@' + (p.head?.slice(0, 12) || '?') : 'unknown';
  const lines = [
    `${view.slug}  phase=${view.phase}  recorded=${at(view.recorded)}  current=${at(view.current)}  headMatches=${view.headMatches}`,
  ];
  if (view.task) lines.push(short(view.task));
  if (view.source) lines.push(`source ${view.source.slug ?? '?'}  attested=${at(view.source.attested)}  captured=${at(view.source.captured)}`);
  if (view.local) lines.push('local capture=' + at(view.local.captured));
  for (const [label, delta] of [['source', view.source?.comparison], ['checkpoint', view.checkpoint?.comparison], ['local', view.local?.comparison]]) {
    if (!delta) continue;
    const changes = Object.entries(delta).filter(([, paths]) => paths.length)
      .map(([key, paths]) => key + '=' + short(paths.slice(0, 5).join(', ')) + (paths.length > 5 ? ' …' : ''));
    lines.push(label + '  ' + (changes.join('  ') || 'selected inputs match'));
  }
  for (const gap of view.unknown) lines.push('unknown: ' + gap);
  for (const problem of view.problems) lines.push('problem: ' + problem);
  for (const [name, detail] of Object.entries(view.notes)) lines.push('Historical ' + name + ': ' + detail);
  lines.push('Recorded Next (historical): ' + short(view.next, 200), view.proof);
  return lines.join('\n');
}
