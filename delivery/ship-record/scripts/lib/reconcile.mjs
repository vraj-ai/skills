// Closes records whose PRs someone else merged. land stops at merge-ready
// without a merge grant, so the merge usually happens after the agent has gone.
//
// Closing hides a record from every later listing, so anything short of proof
// leaves it open: every PR the record mentions must be merged into its default
// branch, and no commit or edit may exist beyond what was merged.
import { execFileSync } from 'node:child_process';
import { parseVerdicts } from './verdicts-table.mjs';

function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function tryGit(...args) {
  try {
    return run('git', args);
  } catch {
    return null;
  }
}

// Every number that could be a PR. An issue answers 404 and is dropped later,
// so reading too many is safe and reading too few is not.
export function mentionedPulls(text, repo) {
  const found = new Map();
  const add = (where, number, certain) => {
    const key = `${where}#${number}`;
    found.set(key, { repo: where, number: Number(number), certain: certain || found.get(key)?.certain || false });
  };
  for (const { pr } of parseVerdicts(text)) add(repo, pr, true);
  for (const [, where, number] of text.matchAll(/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/g)) add(where, number, true);
  for (const [, where, number] of text.matchAll(/(?<![\w/])([\w.-]+\/[\w.-]+)#(\d+)\b/g)) add(where, number, false);
  // The Work template puts PR after Issue and Branch, even without a header.
  let inWork = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*##\s/.test(line)) inWork = /^\s*##\s+Work\s*$/.test(line);
    if (!inWork) continue;
    const row = line.match(/^\s*\|[^|]*\|[^|]*\|\s*#?(\d+)\s*\|/);
    if (row) add(repo, row[1], true);
  }
  for (const [, number] of text.matchAll(/\bPRs?\s+#?(\d+)\b/gi)) add(repo, number, true);
  for (const [, number] of text.matchAll(/(?<![\w/])#(\d+)\b/g)) add(repo, number, false);
  return [...found.values()];
}

export function createLookup() {
  const cache = new Map();
  return {
    repo: () => run('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']),
    pull({ repo, number }) {
      const key = `${repo}#${number}`;
      if (!cache.has(key)) {
        let answer;
        try {
          const pull = JSON.parse(run('gh', ['api', `repos/${repo}/pulls/${number}`]));
          answer = { merged: pull.merged === true, state: pull.state, head: pull.head?.sha, mergedAt: pull.merged_at, base: pull.base?.ref, trunk: pull.base?.repo?.default_branch };
        } catch (error) {
          answer = /HTTP 404/.test(String(error.stderr)) ? null : { error: true };
        }
        cache.set(key, answer);
      }
      return cache.get(key);
    },
  };
}

// Git's own list, not the recorded path: a worktree can move after a checkpoint.
function worktreesOn(branch) {
  return (tryGit('worktree', 'list', '--porcelain') ?? '').split('\n\n')
    .filter((entry) => entry.split('\n').includes(`branch refs/heads/${branch}`))
    .map((entry) => entry.match(/^worktree (.*)$/m)[1]);
}

function contained(commit, heads) {
  return heads.some((head) => head.startsWith(commit) || tryGit('merge-base', '--is-ancestor', commit, head) !== null);
}

// Returns { close: true, next } or { close: false, reason, failed? }.
export function reconcile(text, record, repo, lookup) {
  const merged = [];
  for (const mention of mentionedPulls(text, repo)) {
    const label = mention.repo === repo ? `#${mention.number}` : `${mention.repo}#${mention.number}`;
    const pull = lookup.pull(mention);
    if (pull === null) {
      if (mention.certain) return { close: false, reason: `PR ${label} was not found` };
      continue;
    }
    if (pull.error) return { close: false, failed: true, reason: `could not read PR ${label}` };
    if (!pull.merged) return { close: false, reason: `PR ${label} is ${pull.state === 'closed' ? 'closed without merging' : 'open'}` };
    if (!pull.trunk || pull.base !== pull.trunk) return { close: false, reason: `PR ${label} merged into ${pull.base}, not the default branch` };
    merged.push({ label, ...pull });
  }
  if (!merged.length) return { close: false, reason: 'no PR recorded' };

  const heads = merged.map(({ head }) => head);
  if (!contained(record.head, heads)) {
    return { close: false, reason: `recorded head ${record.head.slice(0, 12)} is not part of a merged PR` };
  }
  const tip = tryGit('rev-parse', '--verify', '--quiet', `refs/heads/${record.branch}^{commit}`);
  if (tip && !contained(tip, heads)) {
    return { close: false, reason: `${record.branch} has commits beyond the merged PR` };
  }
  for (const worktree of worktreesOn(record.branch)) {
    const status = tryGit('-C', worktree, 'status', '--porcelain');
    if (status === null) return { close: false, reason: `cannot read worktree ${worktree}; run git worktree repair or prune` };
    if (status) return { close: false, reason: `${worktree} has uncommitted edits` };
  }
  const list = merged.map(({ label, mergedAt }) => `${label} merged ${mergedAt.slice(0, 10)}`).join(', ');
  return { close: true, next: `Complete. ${list}.` };
}
