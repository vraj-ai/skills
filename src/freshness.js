// Compares the running CLI's files with the catalogue's main branch. A version
// number cannot do this: main can change many times under one published version.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const TREE_URL = 'https://api.github.com/repos/vraj-ai/skills/git/trees/main?recursive=1';

function blobSha(content) {
  return createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex');
}

async function hasLocalOnlyFile(root, dir, remote) {
  const entries = await readdir(path.join(root, dir), { withFileTypes: true });
  for (const entry of entries) {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (await hasLocalOnlyFile(root, file, remote)) return true;
    } else if (!remote.has(file)) return true;
  }
  return false;
}

// Returns { state: 'checkout' | 'unknown' | 'current' | 'differs', text }.
// Never throws: a network failure is an unknown answer, not a broken install.
export async function checkFreshness({ repoRoot, skillDirs, fetchImpl = fetch }) {
  if (existsSync(path.join(repoRoot, '.git'))) {
    return { state: 'checkout', text: 'source: local checkout, not compared with main' };
  }
  let tree;
  try {
    const response = await fetchImpl(TREE_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'vskills-cli' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.json();
    if (body.truncated || !Array.isArray(body.tree)) throw new Error('incomplete file list');
    tree = body.tree;
  } catch (error) {
    return { state: 'unknown', text: `source: could not compare with main (${error.message})` };
  }

  const skills = skillDirs.map((dir) => path.relative(repoRoot, dir).split(path.sep).join('/'));
  const changed = new Set();
  const remote = new Set();
  for (const { path: file, type, sha } of tree) {
    if (type !== 'blob') continue;
    const skill = skills.find((dir) => file.startsWith(`${dir}/`));
    const owner = skill ? path.posix.basename(skill) : /^(bin|src)\//.test(file) ? 'CLI' : null;
    if (!owner || changed.has(owner)) continue;
    remote.add(file);
    const local = await readFile(path.join(repoRoot, file)).catch(() => null);
    if (!local || blobSha(local) !== sha) changed.add(owner);
  }
  for (const dir of [...skills, 'bin', 'src']) {
    const owner = skills.includes(dir) ? path.posix.basename(dir) : 'CLI';
    if (changed.has(owner)) continue;
    try {
      if (await hasLocalOnlyFile(repoRoot, dir, remote)) changed.add(owner);
    } catch (error) {
      if (error.code === 'ENOENT' && owner === 'CLI') continue;
      return { state: 'unknown', text: `source: could not compare with main (${error.message})` };
    }
  }
  if (!changed.size) return { state: 'current', text: 'source: matches main' };
  return { state: 'differs', text: `source: differs from main (${[...changed].sort().join(', ')})` };
}
