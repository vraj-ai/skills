import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, readlink } from 'node:fs/promises';
import path from 'node:path';

async function collectFiles(dir, base, files) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(full, base, files);
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      files.set(path.relative(base, full), entry.isSymbolicLink());
    }
  }
}

// Keep the original path-NUL-content-NUL stream for regular files. A leading
// NUL marks a link (no relative filename can start with NUL). Hash the stored
// target bytes, even for broken links and cycles.
export async function hashDir(dir) {
  const files = new Map();
  if ((await lstat(dir)).isSymbolicLink()) files.set('', true);
  else await collectFiles(dir, dir, files);

  const hash = createHash('sha256');
  for (const relPath of [...files.keys()].sort()) {
    const full = path.join(dir, relPath);
    const link = files.get(relPath);
    if (link) hash.update('\0');
    hash.update(relPath);
    hash.update('\0');
    hash.update(link ? await readlink(full, { encoding: 'buffer' }) : await readFile(full));
    hash.update('\0');
  }
  return hash.digest('hex');
}
