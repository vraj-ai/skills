#!/usr/bin/env node
// Reads and checks ship records, and records verdicts for a PR (format in
// ../references/record.md). Called by ship, land, snapshot, and resume-work;
// see ../SKILL.md.
//
//   node ship-record.mjs                    # every open record (any phase but done)
//   node ship-record.mjs <slug>             # one record, whatever its phase
//   node ship-record.mjs reconcile [slug] [--dry-run]   # close land records whose PRs merged
//   node ship-record.mjs verdict add <slug> --pr N --by <kind:id> --at <rev> --base <rev>
//   node ship-record.mjs verdict check <slug> --pr N --base <live-base> --head <live-head>
//   node ship-record.mjs verdict compare --pr N --by <kind:id> --at <reviewed-head> --reviewed-base <rev> --base <live-base> --head <live-head>
//   node ship-record.mjs checkpoint <slug>
//   node ship-record.mjs attest <slug>
//   node ship-record.mjs check <slug> [--require head] [--summary | --json]
//   node ship-record.mjs observe [slug]   # hook-safe mechanical position
//   node ship-record.mjs handoff export <slug> [--out <path>]
//   node ship-record.mjs handoff import <slug> --from <path>
//
// Reads print the record's phase, Updated line, Next, and whether the recorded
// branch still points at the recorded head. Exit 1 when a record is missing a
// field, names an unknown phase or size, or a verdict is malformed; exit 2 when
// the slug is a path, the arguments are wrong, or the command runs outside a
// repository; exit 3 when a required verdict is unknown or stale. A moved head
// is reported, not fatal, so a listing can show every record.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { VerdictError, formatReviewer, judge, parseReviewer, patchId } from './lib/verdict.mjs';
import { createLookup, reconcile } from './lib/reconcile.mjs';
import { findVerdict, upsertVerdict } from './lib/verdicts-table.mjs';
import { captureInputs, compare, describe, pathsOf, positionOf, recordId, sourceEvidence, summary, validCapture } from './lib/recovery.mjs';
import { runVerify } from './lib/verify.mjs';

const PHASES = ['context', 'design', 'issues', 'build', 'review', 'land', 'done', 'blocked'];
const SIZES = ['small', 'medium', 'feature'];
const rank = (size) => SIZES.indexOf(size);

// Inspect only the local object database, including in partial clones.
process.env.GIT_NO_LAZY_FETCH = '1';

function git(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function field(text, name) {
  return text.match(new RegExp(`^- ${name}:[ \\t]*(.*)$`, 'm'))?.[1].trim() || null;
}

function parseRecord(text) {
  const record = {
    task: text.match(/^# (.+)$/m)?.[1]?.trim() ?? null,
    phase: field(text, 'Phase'),
    size: field(text, 'Size'),
    peak: field(text, 'Peak'),
    updated: field(text, 'Updated'),
    next: field(text, 'Next'),
  };
  const problems = [];
  for (const name of ['phase', 'size', 'updated', 'next']) {
    if (!record[name]) problems.push(`missing ${name[0].toUpperCase()}${name.slice(1)}`);
  }
  if (record.phase && !PHASES.includes(record.phase)) problems.push(`unknown phase "${record.phase}"`);
  if (record.size && !SIZES.includes(record.size)) problems.push(`unknown size "${record.size}"`);
  if (record.peak && !SIZES.includes(record.peak)) problems.push(`unknown peak "${record.peak}"`);
  // Peak is the high-water mark of Size, so a later edit cannot shed phases the
  // task already needed by relabelling itself smaller.
  if (rank(record.peak) > rank(record.size)) {
    problems.push(`size ${record.size} is below the recorded peak ${record.peak}`);
  }
  // A small task has no design fork and no product question, so it cannot sit
  // in a phase that only exists to settle one. Finding one is the signal to
  // raise Size, not to keep the label.
  if (record.size === 'small' && ['context', 'design', 'issues'].includes(record.phase)) {
    problems.push(`size small cannot sit in phase ${record.phase}: raise Size first`);
  }
  const at = record.updated?.match(/^(\d{4}-\d{2}-\d{2}T\S+),\s*(\S+) at ([0-9a-f]{7,40}),\s*(\S.*)$/);
  if (record.updated && (!at || Number.isNaN(Date.parse(at[1])))) {
    problems.push('Updated is not "<ISO time>, <branch> at <head SHA>, <worktree>"');
  } else if (at) {
    [, record.time, record.branch, record.head, record.worktree] = at;
  }
  return { record, problems };
}

function headState({ branch, head }) {
  if (!branch) return 'unknown';
  const now = git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`]);
  if (!now) return `branch ${branch} missing`;
  return now.startsWith(head) ? 'current' : `moved to ${now.slice(0, 12)}`;
}

function recordDir() {
  const common = git(['rev-parse', '--git-common-dir']);
  if (!common) throw new VerdictError('not inside a git repository', 2);
  return path.join(path.resolve(common), 'vskills', 'ship');
}

function recordFiles(dir) {
  try {
    return readdirSync(dir).filter((name) => name.endsWith('.md'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function recordPath(dir, rawSlug) {
  const slug = rawSlug?.replace(/\.md$/, '');
  if (slug !== undefined && (!slug || slug === '..' || path.basename(slug) !== slug)) {
    throw new VerdictError(`slug "${rawSlug}" must be a record name, not a path`, 2);
  }
  return { slug, file: slug ? path.join(dir, `${slug}.md`) : null };
}

// Atomic replace: a crash leaves the previous record intact. On Windows a
// rename can fail briefly while another process holds the file open.
function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, text, 'utf8');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      renameSync(tmp, file);
      return;
    } catch (error) {
      if (attempt === 4) {
        rmSync(tmp, { force: true });
        throw new VerdictError(`could not replace ${file}: ${error.message} (temp file removed)`, 1);
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (attempt + 1));
    }
  }
}

function parseOptions(args) {
  const options = Object.create(null);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg.startsWith('--')) throw new VerdictError(`unexpected argument "${arg}"`, 2);
    const key = arg.slice(2);
    const value = args[i + 1];
    if (Object.hasOwn(options, key)) throw new VerdictError(`duplicate --${key}`, 2);
    if (!value || value.startsWith('--')) {
      throw new VerdictError(`--${key} needs a value`, 2);
    }
    options[key] = value;
    i += 1;
  }
  return options;
}

function requireOption(options, name) {
  const value = options[name];
  if (value === undefined) throw new VerdictError(`--${name} is required`, 2);
  return value;
}

function readRecord(dir, slug) {
  const { file } = recordPath(dir, slug);
  try {
    return { file, text: readFileSync(file, 'utf8') };
  } catch {
    throw new VerdictError(`no record for "${slug}" at ${dir}`, 1);
  }
}

// The model asserts its prose is true at this head; the tool writes the four
// header facts so no hand-typed SHA can drift from the repository.
function attestCommand(argv) {
  const [rawSlug] = argv;
  const dir = recordDir();
  const { slug } = recordPath(dir, rawSlug);
  if (!slug) throw new VerdictError('a record name is required for attest', 2);
  const { file, text } = readRecord(dir, slug);
  const branch = git(['branch', '--show-current']);
  if (!branch || branch === 'HEAD') {
    throw new VerdictError('attest needs a checked-out branch, not a detached HEAD', 2);
  }
  const head = git(['rev-parse', '--verify', 'HEAD^{commit}']);
  const worktree = git(['rev-parse', '--show-toplevel']);
  if (!head || !worktree) throw new VerdictError('could not read the current commit', 2);

  const previous = parseRecord(text).record;
  if (previous.branch && previous.branch !== branch) {
    throw new VerdictError(`record belongs to ${previous.branch}, checked out ${branch}. Reconcile before attesting.`);
  }
  if (previous.phase === 'done') {
    throw new VerdictError(`${slug} is done; a finished record needs no attestation`, 1);
  }
  // Size may rise as work turns out larger, and Peak keeps the high-water
  // mark. The checker rejects a Size below that mark.
  const recordedPeak = previous.peak;
  const peak = rank(previous.size) >= rank(recordedPeak) ? previous.size : recordedPeak;

  const updated = `${new Date().toISOString()}, ${branch} at ${head}, ${worktree}`;
  const lines = text.split(/\r?\n/);
  const index = lines.findIndex((line) => /^- Updated:/.test(line));
  if (index === -1) throw new VerdictError('the record has no Updated line to attest', 1);
  lines[index] = `- Updated: ${updated}`;
  const peakIndex = lines.findIndex((line) => /^- Peak:/.test(line));
  if (peakIndex === -1 && peak) {
    lines.splice(index, 0, `- Peak: ${peak}`);
  } else if (peakIndex !== -1 && peak !== recordedPeak) {
    lines[peakIndex] = `- Peak: ${peak}`;
  }
  const attested = `${lines.join('\n').replace(/\s*$/, '')}\n`;
  const { problems } = parseRecord(attested);
  if (problems.length) throw new VerdictError(problems.join('; '), 1);
  writeAtomic(file, attested);
  console.log(`${slug}  phase=${previous.phase}  size=${previous.size}  head: ${headState({ branch, head })}`);
  console.log(`  updated: ${updated}`);
  return 0;
}

function checkCommand(argv) {
  const args = [...argv];
  const requireIndex = args.indexOf('--require');
  const strict = requireIndex !== -1;
  if (strict && args[requireIndex + 1] !== 'head') {
    throw new VerdictError('--require supports only "head"', 2);
  }
  if (strict) args.splice(requireIndex, 2);
  const format = args.findIndex(arg => arg === '--summary' || arg === '--json');
  const [output] = format < 0 ? [] : args.splice(format, 1);
  const [rawSlug] = args;
  if (args.length > 1 || rawSlug?.startsWith('--')) {
    throw new VerdictError('usage: check <slug> [--require head] [--summary | --json]', 2);
  }
  const dir = recordDir();
  const { slug } = recordPath(dir, rawSlug);
  if (!slug) throw new VerdictError('a record name is required for check', 2);
  const { text } = readRecord(dir, slug);
  const { record, problems } = parseRecord(text);
  const state = headState(record);
  const obs = readObservation(dir, slug);
  const observation = obs.data;
  if (output) {
    const view = recoveryView(dir, slug, text, record, problems, obs, state);
    console.log(output === '--json' ? JSON.stringify(view) : summary(view));
    return problems.length ? 1 : strict && !view.headMatches ? 3 : 0;
  }
  console.log(`${slug}  phase=${record.phase}  size=${record.size}  head: ${state}`);
  if (obs.unreadable) {
    console.log('  observed: unreadable local observation');
  } else if (observation) {
    const elapsed = Date.parse(observation.capturedAt) - Date.parse(record.time);
    let fresh = 'different head';
    if (record.head && String(observation.head).startsWith(record.head)) {
      fresh = observation.recordId === recordId(text) ? 'recorded' : 'unverified record association';
    }
    else if (elapsed > 0) fresh = 'newer than the record';
    else if (elapsed < 0) fresh = 'older than the record';
    console.log(`  observed: ${observation.capturedAt} at ${String(observation.head).slice(0, 12)} (${fresh}), dirty=${(observation.dirty?.changed?.length ?? 0) + (observation.dirty?.untracked?.length ?? 0)}, pushed=${observation.pushed}`);
  }
  for (const problem of problems) console.log(`  problem: ${problem}`);
  if (problems.length) return 1;
  if (strict && (state !== 'current' || git(['branch', '--show-current']) !== record.branch)) {
    console.log(`  unmet: this step needs a record attested on the checked-out branch ${record.branch} at its current head (${state})`);
    return 3;
  }
  return 0;
}

// Mechanical position, captured beside the record. A hook may run this at any
// time, including during a session that never reaches a phase boundary, so it
// writes its own file and never the model-authored record.
function position(expected) {
  const branch = git(['branch', '--show-current']);
  const head = git(['rev-parse', '--verify', 'HEAD^{commit}']);
  const worktree = git(['rev-parse', '--show-toplevel']);
  const inputs = captureInputs(worktree, expected);
  if (head !== git(['rev-parse', '--verify', 'HEAD^{commit}']) || branch !== git(['branch', '--show-current'])) {
    inputs.incomplete = true;
  }
  const upstreamRef = git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  let upstream = null;
  if (upstreamRef) {
    const remoteHead = git(['rev-parse', '--verify', '--quiet', `${upstreamRef}^{commit}`]);
    const counts = git(['rev-list', '--left-right', '--count', `HEAD...${upstreamRef}`]) ?? '';
    const [ahead, behind] = counts.split(/\s+/).map(Number);
    upstream = { ref: upstreamRef, head: remoteHead, ahead, behind };
  }
  return {
    version: 2,
    capturedAt: new Date().toISOString(),
    branch,
    head,
    worktree,
    ...inputs,
    upstream,
    // A push need not configure an upstream, and another remote may contain HEAD.
    pushed: Boolean(head && git(['for-each-ref', '--count=1', '--contains', head, '--format=%(refname)', 'refs/remotes/'])),
  };
}

function samePath(a, b) {
  if (!a || !b) return false;
  const one = path.resolve(a);
  const two = path.resolve(b);
  return process.platform === 'win32' ? one.toLowerCase() === two.toLowerCase() : one === two;
}

function observedPath(dir, slug) {
  return path.join(dir, `${slug}.observed.json`);
}

function readObservation(dir, slug) {
  try {
    const parsed = JSON.parse(readFileSync(observedPath(dir, slug), 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { data: null, unreadable: true };
    }
    return { data: parsed, unreadable: false };
  } catch (error) {
    return { data: null, unreadable: error?.code !== 'ENOENT' };
  }
}

function samePosition(capture, reference) {
  return Boolean(reference.head && capture.head?.startsWith(reference.head) && capture.branch === reference.branch);
}

// Next and verdicts can change without a new checkpoint. Keep the last explicit
// baseline as historical evidence for this objective, never as a fresh observation.
function previousCheckpoint(observation, slug, record) {
  const saved = observation?.explicit ? observation : observation?.checkpoint;
  return saved?.slug === slug && saved.taskId === recordId(record.task ?? '') &&
    validCapture(saved) ? saved : null;
}

function evidence(dir, slug, text, record, obs) {
  const observation = obs?.data ?? null;
  const unknown = [];
  let source = null;
  let foreignSource = false;
  try {
    const saved = JSON.parse(readFileSync(path.join(dir, `${slug}.source.json`), 'utf8'));
    if (saved.version !== 1 || !saved.attested || !validCapture(saved.captured)) throw Error();
    if (saved.taskId === recordId(record.task ?? '')) source = saved;
    else if (typeof saved.taskId === 'string' && /^[a-f0-9]{64}$/.test(saved.taskId)) foreignSource = true;
    else unknown.push('unverified source task');
  } catch (error) {
    if (error.code !== 'ENOENT') unknown.push('unreadable source evidence');
  }
  if (obs?.unreadable) unknown.push('unreadable local observation');
  const bound = observation?.slug === slug && observation.recordId === recordId(text) && validCapture(observation);
  if (observation && !bound) unknown.push('local observation belongs to a different or unverified record');
  if (bound && observation.priorUnresolved) unknown.push('unresolved earlier observation');
  const checkpoint = bound && observation.explicit ? null : previousCheckpoint(observation, slug, record);
  if (observation?.checkpoint && !checkpoint) unknown.push('unverified checkpoint');
  if (source && !samePosition(source.captured, source.attested)) unknown.push('source capture differs from attestation');
  return { unknown, source, bound, checkpoint, foreignSource };
}

function recoveryView(dir, slug, text, record, problems, obs, state) {
  const observation = obs?.data ?? null;
  const { unknown, source, bound, checkpoint, foreignSource } = evidence(dir, slug, text, record, obs);
  if (foreignSource) unknown.push('source belongs to a different task');
  if (!source && !bound && !checkpoint) unknown.push('no linked observation');
  const current = position([...pathsOf(source?.captured), ...pathsOf(checkpoint), ...pathsOf(bound && observation)]);
  const headMatches = state === 'current' && samePosition(current, record);
  if (current.incomplete) unknown.push('current capture incomplete or excluded inputs');
  if (bound && (record.branch !== observation.branch || !observation.head?.startsWith(record.head))) {
    unknown.push('local observation differs from attestation');
  }
  if (checkpoint && !samePosition(current, checkpoint)) unknown.push('checkpoint differs from current position');
  if (source && (!source.captured.head || !git(['rev-parse', '--verify', '--quiet', `${source.captured.head}^{commit}`]))) {
    unknown.push('source commit unavailable in this repository');
  }
  const safe = !scanForSecrets(text).length;
  const notes = {};
  if (safe) {
    for (const name of ['Owner', 'Artifact', 'Attempts', 'Proof', 'Limits']) {
      const detail = field(text, name);
      if (detail) notes[name] = detail.length > 180 ? detail.slice(0, 179) + '…' : detail;
    }
  }
  return {
    version: 1, slug, phase: record.phase, size: record.size, problems, unknown, headMatches,
    task: safe ? record.task : null,
    notes, next: safe ? record.next : '[redacted]',
    recorded: positionOf(record), current: describe(current),
    source: source && {
      slug: source.slug, attested: source.attested, captured: describe(source.captured),
      comparison: compare(source.captured, current),
    },
    checkpoint: checkpoint && { captured: describe(checkpoint), comparison: compare(checkpoint, current) },
    local: bound ? { captured: describe(observation), comparison: compare(observation, current) } : null,
    proof: 'Historical only. Require a fresh verification receipt before readiness. No authority transfers.',
  };
}

// Without a slug, take the single open record that names this branch and
// worktree. No match, or an ambiguous one, is a silent no-op: a hook must never
// fail the host or guess between two live records.
function observeCommand(argv, explicit = false) {
  const rawSlug = argv.find((arg) => !arg.startsWith('--'));
  const dir = recordDir();
  let { slug } = recordPath(dir, rawSlug);
  if (!slug) {
    const branch = git(['branch', '--show-current']);
    const worktree = git(['rev-parse', '--show-toplevel']);
    const matches = recordFiles(dir).filter((name) => {
      const text = readFileSync(path.join(dir, name), 'utf8');
      const record = parseRecord(text).record;
      return record.phase !== 'done' && record.branch === branch && samePath(record.worktree, worktree);
    });
    if (matches.length !== 1) return 0;
    slug = matches[0].replace(/\.md$/, '');
  }
  const { text } = readRecord(dir, slug);
  const here = position();
  const { record } = parseRecord(text);
  const capture = { slug, recordId: recordId(text), taskId: recordId(record.task ?? ''), ...here };
  // A stop hook must not silently certify edits made after the last checkpoint.
  if (explicit) capture.explicit = true;
  else {
    const prev = readObservation(dir, slug);
    const saved = previousCheckpoint(prev.data, slug, record);
    if (saved) capture.checkpoint = saved;
    if (
      prev.unreadable
      || (prev.data && (!validCapture(prev.data) || prev.data.slug !== slug || prev.data.priorUnresolved || (prev.data.checkpoint && !saved)))
    ) {
      capture.priorUnresolved = true;
      capture.incomplete = true;
    }
  }
  writeAtomic(observedPath(dir, slug), `${JSON.stringify(capture, null, 2)}\n`);
  console.log(`${slug}  observed  branch=${here.branch}  head=${here.head.slice(0, 12)}  dirty=${here.dirty.changed.length + here.dirty.untracked.length}  pushed=${here.pushed}`);
  return 0;
}

// Read-only approval check for a PR without a ship record. The reviewed
// revisions come from the independent review on the forge. This stores
// nothing and never authorizes a merge.
function verdictCompare(rest) {
  if (rest.length > 0 && !rest[0].startsWith('--')) {
    throw new VerdictError('verdict compare takes no record name; pass only options', 2);
  }
  const options = parseOptions(rest);
  const pr = Number(requireOption(options, 'pr'));
  if (!Number.isInteger(pr) || pr <= 0) throw new VerdictError('--pr must be a pull request number', 2);
  const reviewer = formatReviewer(parseReviewer(requireOption(options, 'by')));
  const reviewed = patchId(process.cwd(), requireOption(options, 'reviewed-base'), requireOption(options, 'at'));
  const verdict = { pr, by: reviewer, at: reviewed.head, base: reviewed.base, patchId: reviewed.patchId };
  const result = judge(process.cwd(), verdict, requireOption(options, 'base'), requireOption(options, 'head'));
  if (result.state !== 'current') {
    console.log(`pr=#${pr}  verdict=${result.state}  ${result.detail ?? ''}`.trim());
    return 3;
  }
  console.log(`pr=#${pr}  verdict=current  by=${reviewer}  patch-id=${verdict.patchId}  (read-only, no record)`);
  return 0;
}

function verdictCommand(argv) {
  if (argv[0] === 'compare') return verdictCompare(argv.slice(1));
  const [action, rawSlug, ...rest] = argv;
  const dir = recordDir();
  const { slug } = recordPath(dir, rawSlug);
  if (!slug) throw new VerdictError('a record name is required for a verdict', 2);
  const { file, text } = readRecord(dir, slug);
  const options = parseOptions(rest);
  const pr = Number(requireOption(options, 'pr'));
  if (!Number.isInteger(pr) || pr <= 0) throw new VerdictError('--pr must be a pull request number', 2);

  if (action === 'add') {
    const reviewer = parseReviewer(requireOption(options, 'by'));
    const base = requireOption(options, 'base');
    const reviewed = patchId(process.cwd(), base, requireOption(options, 'at'));
    const verdict = {
      pr,
      by: formatReviewer(reviewer),
      at: reviewed.head,
      base: reviewed.base,
      patchId: reviewed.patchId,
    };
    writeAtomic(file, upsertVerdict(text, verdict));
    console.log(`${slug}  pr=#${pr}  verdict=recorded  by=${verdict.by}  at=${verdict.at.slice(0, 12)}  patch-id=${verdict.patchId}`);
    return 0;
  }

  if (action === 'check') {
    const verdict = findVerdict(text, pr);
    const result = judge(process.cwd(), verdict, requireOption(options, 'base'), requireOption(options, 'head'));
    if (result.state !== 'current') {
      console.log(`${slug}  pr=#${pr}  verdict=${result.state}  ${result.detail ?? ''}`.trim());
      return 3;
    }
    console.log(`${slug}  pr=#${pr}  verdict=current  patch-id=${verdict.patchId}`);
    return 0;
  }

  throw new VerdictError(`unknown verdict action "${action}" (expected add or check)`, 2);
}

const SECRET_PATTERNS = [
  { name: 'private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'GitHub token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
  { name: 'GitHub fine-grained token', pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: 'provider API key', pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Slack token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'assigned secret', pattern: /^\s*(?:[-*+][ \t]+)?(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*\S+/im },
];

function scanForSecrets(text) {
  return SECRET_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
}

// The handoff is a document a person or another machine can read: the record's
// own prose plus the mechanical position, so pushed and dirty state travel with
// it instead of being guessed at the far end.
function handoffDocument(slug, text, here) {
  const record = text.replace(/\s*$/, '');
  const { worktree, ...capture } = here;
  const lines = [
    `<!-- vskills-handoff slug="${slug}" version="1" -->`,
    `# Handoff: ${slug}`,
    '',
    '## Position (captured, not asserted)',
    '',
    `- Branch: ${here.branch}`,
    `- Head: ${here.head}`,
    `- Upstream: ${here.upstream ? `${here.upstream.ref} (ahead ${here.upstream.ahead}, behind ${here.upstream.behind})` : 'none'}`,
    `- Pushed: ${here.pushed ? 'yes, a remote-tracking branch contains the head' : 'no, the head is absent from local remote-tracking branches'}`,
    `- Dirty: ${here.dirty.changed.length} changed, ${here.dirty.untracked.length} untracked`,
  ];
  for (const file of here.dirty.changed) lines.push(`  - changed: ${file}`);
  for (const file of here.dirty.untracked) lines.push(`  - untracked: ${file}`);
  lines.push(
    '',
    'Dirty file contents are not included. Recover them from the machine, or recommit them.',
    ...(here.incomplete ? ['Some inputs were excluded or unreadable.'] : []),
    '',
    '## Observation',
    '',
    '```json',
    JSON.stringify(capture),
    '```',
    '',
    '## Record',
    '',
    '```markdown',
    record,
    '```',
    '',
  );
  return `${lines.join('\n')}`;
}

function handoffCommand(argv) {
  const [action, rawSlug] = argv;
  const dir = recordDir();
  const { slug, file } = recordPath(dir, rawSlug);
  if (!slug) throw new VerdictError('a record name is required for handoff', 2);
  const options = parseOptions(argv.slice(2));
  const allowed = action === 'export' ? 'out' : 'from';
  for (const key of Object.keys(options)) {
    if (key !== allowed) throw new VerdictError(`unexpected handoff option --${key}`, 2);
  }

  if (action === 'export') {
    const { text } = readRecord(dir, slug);
    const obs = readObservation(dir, slug);
    const observation = obs.data;
    const { record } = parseRecord(text);
    const { source, bound, unknown, checkpoint, foreignSource } = evidence(dir, slug, text, record, obs);
    // Keep a reused slug's foreign source local only after a new task checkpoint.
    const needsCheckpoint = foreignSource && !checkpoint && !(bound && observation.explicit);
    const here = position();
    // A clean intermediate receiver cannot certify that the original edits
    // arrived. Carry the warning forward without disclosing earlier paths.
    const previous = [source?.captured, checkpoint, bound && observation].filter(Boolean);
    const unresolved = saved => !samePosition(here, saved) || Object.entries(compare(saved, here))
      .some(([kind, paths]) => kind !== 'newDirty' && paths.length);
    if (needsCheckpoint || unknown.length || !samePosition(here, record) || previous.some(unresolved)) {
      here.priorUnresolved = true;
      here.incomplete = true;
    }
    const document = handoffDocument(slug, text, here);
    const secrets = scanForSecrets(document);
    if (secrets.length > 0) {
      throw new VerdictError(`refusing to export: the record looks like it contains ${secrets.join(', ')}`, 4);
    }
    if (options.out) {
      const target = path.resolve(options.out);
      const worktree = git(['rev-parse', '--show-toplevel']);
      if (!worktree) throw new VerdictError('could not locate the checkout for export', 4);
      const relative = path.relative(realpathSync(worktree), realpathSync(path.dirname(target)));
      if (!path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..') {
        throw new VerdictError('refusing to write the handoff inside the repository; it would be committable', 4);
      }
      writeAtomic(target, document);
      console.log(`${slug}  handoff=written  path=${target}  pushed=${here.pushed}`);
      return 0;
    }
    process.stdout.write(document);
    return 0;
  }

  if (action === 'import') {
    const from = requireOption(options, 'from');
    const bundle = readFileSync(path.resolve(from), 'utf8');
    const match = bundle.match(/^```markdown\r?\n([\s\S]*)\r?\n```\s*$/m);
    if (!match) throw new VerdictError('the handoff has no fenced record block', 1);
    const imported = match[1];
    const secrets = scanForSecrets(bundle);
    if (secrets.length) {
      throw new VerdictError(`refusing to import: the record looks like it contains ${secrets.join(', ')}`, 4);
    }
    const { problems, record } = parseRecord(imported);
    if (problems.length > 0) {
      throw new VerdictError(`the handoff record is invalid: ${problems.join('; ')}`, 1);
    }
    const source = sourceEvidence(bundle.slice(0, match.index), record);
    source.taskId = recordId(record.task ?? '');
    const sourceFile = path.join(dir, `${slug}.source.json`);
    const sourceText = JSON.stringify(source, null, 2) + '\n';
    const text = readOptional(file);
    const prior = readOptional(sourceFile);
    const sameRecord = imported.trim() === text?.trim();
    if (sameRecord && prior === sourceText) {
      console.log(`${slug}  handoff=unchanged`);
      return 0;
    }
    if (text !== undefined && !sameRecord) {
      const local = parseRecord(text);
      if (local.problems.length || Date.parse(local.record.time) > Date.parse(record.time)) {
        throw new VerdictError('preserving newer or invalid local record; compare before importing', 3);
      }
    }
    if (prior && prior !== sourceText) {
      const previous = JSON.parse(prior);
      if (previous.captured.capturedAt && !(Date.parse(source.captured.capturedAt) > Date.parse(previous.captured.capturedAt))) {
        throw new VerdictError('preserving existing source evidence; compare before importing', 3);
      }
    }
    mkdirSync(dir, { recursive: true });
    const suffix = `.bak-${Date.now()}`;
    const backup = text === undefined || sameRecord ? null : file + suffix;
    if (backup) writeAtomic(backup, text);
    if (prior && prior !== sourceText) writeAtomic(sourceFile + suffix, prior);
    if (prior !== sourceText) writeAtomic(sourceFile, sourceText);
    if (!sameRecord) writeAtomic(file, `${imported.replace(/\s*$/, '')}\n`);
    console.log(`${slug}  handoff=imported  previous=${backup ?? 'none'}`);
    console.log('  next: compare the imported branch, head and dirty paths with this checkout before attesting');
    return 0;
  }

  throw new VerdictError(`unknown handoff action "${action}" (expected export or import)`, 2);
}

function readOptional(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

// Asks the forge which land-phase records are finished, and closes those only.
function reconcileCommand(argv) {
  const dryRun = argv.includes('--dry-run');
  const names = argv.filter((arg) => arg !== '--dry-run');
  if (names.length > 1 || names.some((arg) => arg.startsWith('--'))) {
    throw new VerdictError('usage: reconcile [slug] [--dry-run]', 2);
  }
  const dir = recordDir();
  const { slug } = recordPath(dir, names[0]);
  const slugs = slug ? [slug] : recordFiles(dir).map((name) => name.slice(0, -3));
  const landing = [];
  for (const name of slugs) {
    const { file, text } = readRecord(dir, name);
    const { record, problems } = parseRecord(text);
    if (record.phase === 'land' && !problems.length) landing.push({ name, file, text, record });
    else if (slug) console.log(`${name}  skipped  ${problems.join('; ') || `phase is ${record.phase}, not land`}`);
  }
  if (!landing.length) {
    if (!slug) console.log('no records waiting in land');
    return 0;
  }

  const lookup = createLookup();
  let repo;
  try {
    repo = lookup.repo();
  } catch {
    throw new VerdictError('reconcile needs the gh CLI, signed in, and a GitHub remote', 1);
  }
  let failed = false;
  for (const { name, file, text, record } of landing) {
    const result = reconcile(text, record, repo, lookup);
    if (result.close) {
      // The lookups take seconds; another session may have saved new work since.
      if (readRecord(dir, name).text !== text) {
        console.log(`${name}  open  the record changed during the lookup; run reconcile again`);
        continue;
      }
      if (!dryRun) {
        writeAtomic(file, text
          .replace(/^- Phase:.*$/m, '- Phase: done')
          .replace(/^- Next:.*$/m, () => `- Next: ${result.next}`));
      }
      console.log(`${name}  ${dryRun ? 'would close' : 'closed'}  ${result.next}`);
    } else {
      failed ||= Boolean(result.failed);
      console.log(`${name}  open  ${result.reason}`);
    }
  }
  return failed ? 1 : 0;
}

function listingCommand(rawSlug) {
  const dir = recordDir();
  const { slug } = recordPath(dir, rawSlug);
  const files = slug ? [`${slug}.md`] : recordFiles(dir);

  let bad = false;
  let shown = 0;
  for (const file of files) {
    let text;
    try {
      text = readFileSync(path.join(dir, file), 'utf8');
    } catch {
      console.log(`${file}: no record at ${dir}`);
      bad = true;
      continue;
    }
    const { record, problems } = parseRecord(text);
    if (!slug && record.phase === 'done' && problems.length === 0) continue;
    shown += 1;
    console.log(`${file.replace(/\.md$/, '')}  phase=${record.phase}  size=${record.size}  head: ${headState(record)}`);
    console.log(`  updated: ${record.updated}`);
    console.log(`  next: ${record.next}`);
    for (const problem of problems) console.log(`  problem: ${problem}`);
    if (problems.length) bad = true;
  }
  if (!slug && shown === 0) console.log(`no open records in ${dir}`);
  return bad ? 1 : 0;
}

function main(argv) {
  if (argv[0] === 'verify') {
    return runVerify(argv.slice(1));
  }
  if (argv[0] === 'verdict') {
    return verdictCommand(argv.slice(1));
  }
  if (argv[0] === 'reconcile') {
    return reconcileCommand(argv.slice(1));
  }
  if (argv[0] === 'handoff') {
    return handoffCommand(argv.slice(1));
  }
  if (argv[0] === 'checkpoint') {
    const [, slug] = argv;
    if (!slug || slug.startsWith('--') || argv.length !== 2) {
      throw new VerdictError('usage: checkpoint <slug>', 2);
    }
    attestCommand([slug]);
    observeCommand([slug], true);
    return checkCommand([slug, '--require', 'head']);
  }
  if (argv[0] === 'observe') {
    try {
      return observeCommand(argv.slice(1));
    } catch {
      // Hook mode: a missing repo, a bad slug, or an unreadable record must
      // never break the host session.
      return 0;
    }
  }
  if (argv[0] === 'attest') {
    return attestCommand(argv.slice(1));
  }
  if (argv[0] === 'check') {
    return checkCommand(argv.slice(1));
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('ship-record [slug] | checkpoint <slug> | check <slug> [--require head] [--summary | --json]');
    console.log('verify [--allow-zero-tests] -- <command> [args...]');
    console.log('reconcile [slug] [--dry-run]');
    console.log('verdict add <slug> --pr N --by <kind:id> --at <rev> --base <rev>');
    console.log('verdict check <slug> --pr N --base <live-base> --head <live-head>');
    console.log('verdict compare --pr N --by <kind:id> --at <reviewed-head> --reviewed-base <rev> --base <live-base> --head <live-head>');
    return 0;
  }
  return listingCommand(argv[0]);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  if (error instanceof VerdictError) {
    console.error(error.message);
    process.exitCode = error.exitCode;
  } else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
