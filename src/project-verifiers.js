// Finds a project's verify-* skills. A stale checkout can miss one that already
// landed, so the remote default branch and other known branches count as well.
import { execFileSync } from 'node:child_process';

const VERIFIER = /(?:^|\/)skills\/(verify-[^/]+)\/SKILL\.md$/;

export function findProjectVerifiers(cwd) {
  try {
    return inspectProject(cwd);
  } catch (error) {
    const detail = error.stderr?.trim();
    return { error: detail || error.message };
  }
}

function inspectProject(cwd) {
  const git = (...args) => {
    try {
      return execFileSync('git', args, {
        cwd, encoding: 'utf8', stdio: 'pipe', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' },
      }).trim();
    } catch (error) {
      if (args[1] === '--show-toplevel' && error.status === 128 &&
          error.stderr?.startsWith('fatal: not a git repository (')) return null;
      if (args.includes('--quiet') && error.status === 1) return null;
      throw error;
    }
  };
  const root = git('rev-parse', '--show-toplevel');
  if (!root) return null;
  const names = (listing) => [...new Set(listing.split('\0').map((file) => file.match(VERIFIER)?.[1]).filter(Boolean))].sort();
  const inTree = (ref) => names(git('ls-tree', '-r', '-z', '--name-only', '--full-tree', ref));

  const here = names(git('-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'));
  const head = git('symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD');
  const defaultRef = [head, 'refs/remotes/origin/main', 'refs/remotes/origin/master']
    .find(ref => ref && git('rev-parse', '--verify', '--quiet', ref));
  const remoteDefault = defaultRef?.replace(/^refs\/remotes\//, '') ?? null;
  const landed = defaultRef ? inTree(defaultRef) : [];
  const elsewhere = [];
  if (!here.length && !landed.length) {
    const refs = git('for-each-ref', '--sort=-committerdate', '--format=%(refname:short)', 'refs/heads', 'refs/remotes').split('\n');
    for (const ref of refs.filter(Boolean)) {
      for (const name of inTree(ref)) {
        if (!elsewhere.some((found) => found.name === name)) elsewhere.push({ name, ref });
      }
    }
  }
  return { here, remoteDefault, landed, elsewhere };
}

export function describeVerifiers(found) {
  if (!found) return { ok: false, text: 'vskills project: not inside a git repository' };
  if (found.error) return { ok: false, text: `vskills project: ${found.error}` };
  const { here, remoteDefault, landed, elsewhere } = found;
  if (here.length) return { ok: true, text: `vskills project: ${here.join(', ')} in this checkout` };
  if (landed.length) return { ok: true, text: `vskills project: ${landed.join(', ')} on ${remoteDefault}, missing here because this checkout is behind` };
  if (elsewhere.length) {
    return { ok: false, text: `vskills project: not on the default branch, only ${elsewhere.map(({ name, ref }) => `${name} on ${ref}`).join(', ')}` };
  }
  return { ok: false, text: 'vskills project: no verify-* skill on any known branch; build one with /create-verification-skill' };
}
