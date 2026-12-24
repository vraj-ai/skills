// Finds a project's verify-* skills. A stale checkout can miss one that already
// landed, so the remote default branch and other known branches count as well.
import { execFileSync } from 'node:child_process';

const VERIFIER = /(?:^|\/)skills\/(verify-[^/]+)\/SKILL\.md$/;

export function findProjectVerifiers(cwd) {
  const git = (...args) => {
    try {
      return execFileSync('git', args, {
        cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      return null;
    }
  };
  const root = git('rev-parse', '--show-toplevel');
  if (!root) return null;
  const names = (listing) => [...new Set((listing ?? '').split('\0').map((file) => file.match(VERIFIER)?.[1]).filter(Boolean))].sort();
  const inTree = (ref) => names(git('ls-tree', '-r', '-z', '--name-only', '--full-tree', ref));

  const here = names(git('-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'));
  const remoteDefault = git('symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD')
    ?? ['origin/main', 'origin/master'].find((ref) => git('rev-parse', '--verify', '--quiet', ref));
  const landed = remoteDefault ? inTree(remoteDefault) : [];
  const elsewhere = [];
  if (!here.length && !landed.length) {
    const refs = (git('for-each-ref', '--sort=-committerdate', '--format=%(refname:short)', 'refs/heads', 'refs/remotes') ?? '').split('\n');
    for (const ref of refs.filter(Boolean)) {
      for (const name of inTree(ref)) {
        if (!elsewhere.some((found) => found.name === name)) elsewhere.push({ name, ref });
      }
    }
  }
  return { here, remoteDefault: remoteDefault ?? null, landed, elsewhere };
}

export function describeVerifiers(found) {
  if (!found) return { ok: false, text: 'vskills project: not inside a git repository' };
  const { here, remoteDefault, landed, elsewhere } = found;
  if (here.length) return { ok: true, text: `vskills project: ${here.join(', ')} in this checkout` };
  if (landed.length) return { ok: true, text: `vskills project: ${landed.join(', ')} on ${remoteDefault}, missing here because this checkout is behind` };
  if (elsewhere.length) {
    return { ok: false, text: `vskills project: not on the default branch, only ${elsewhere.map(({ name, ref }) => `${name} on ${ref}`).join(', ')}` };
  }
  return { ok: false, text: 'vskills project: no verify-* skill on any known branch; build one with /create-verification-skill' };
}
