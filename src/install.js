import { cp, lstat, mkdir, mkdtemp, readFile, readlink, realpath, rename, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import { parseFrontmatter } from './frontmatter.js';
import { hashDir } from './hash.js';

export const BACKUP_DIR_NAME = '.vskills-backup';

export function symlinkTypeForPlatform(platform) {
  return platform === 'win32' ? 'junction' : undefined;
}

async function destinationStat(dir) {
  try {
    return await lstat(dir);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return null;
  }
}

// Check before applying a graph so a blocked dependency cannot leave a
// newly installed root with no usable dependency.
export async function blockedDestinations(installRoot, names) {
  const blocked = [];
  for (const name of names) {
    const stat = await destinationStat(path.join(installRoot, name));
    if (stat && !stat.isDirectory()) blocked.push({ name, status: 'drifted' });
  }
  if (!blocked.length) return null;
  return {
    ok: false, results: blocked, linkFailures: [],
    messages: blocked.map(({ name }) => `${name}: install path is not a regular directory — left untouched`),
  };
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').replace(/Z$/, '');
}

async function createSymlink(installedDir, linkPath) {
  try {
    await symlink(installedDir, linkPath, symlinkTypeForPlatform(process.platform));
  } catch (junctionError) {
    if (process.platform !== 'win32') throw junctionError;
    try {
      await symlink(installedDir, linkPath);
    } catch (fallbackError) {
      if (fallbackError.code !== junctionError.code) {
        junctionError.message += `; fallback attempt failed (${fallbackError.code}: ${fallbackError.message})`;
      }
      throw junctionError;
    }
  }
}

// Replaces destDir with a copy of sourceDir. The copy lands in a temp dir
// first so an interrupted copy never leaves destDir partial. When
// `backupRoot` is given, the previous destDir is preserved there instead of
// deleted (used whenever we overwrite content vskills doesn't own).
async function atomicReplaceDir(sourceDir, destDir, { destExists, backupRoot }) {
  const name = path.basename(destDir);
  const stage = await mkdtemp(path.join(path.dirname(destDir), `.tmp-${name}-`));
  const next = path.join(stage, 'new');
  let previous;
  let cleanup = stage;
  try {
    await cp(sourceDir, next, { recursive: true, verbatimSymlinks: true });
    if (destExists) {
      if (backupRoot) await mkdir(backupRoot, { recursive: true });
      previous = backupRoot
        ? path.join(backupRoot, `${name}-${timestamp()}`)
        : path.join(stage, 'old');
      await rename(destDir, previous);
      // If restoring the old copy fails, leave it available for recovery.
      if (!backupRoot) cleanup = next;
    }
    try {
      await rename(next, destDir);
    } catch (err) {
      if (previous) await rename(previous, destDir);
      cleanup = stage;
      throw err;
    }
    cleanup = stage;
    return backupRoot ? previous : null;
  } finally {
    await rm(cleanup, { recursive: true, force: true });
  }
}

export async function ensureSymlink(installedDir, targetDir, name, warnings, linkFailures = []) {
  await mkdir(targetDir, { recursive: true });
  const linkPath = path.join(targetDir, name);

  let existing;
  try {
    existing = await lstat(linkPath);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    try {
      await createSymlink(installedDir, linkPath);
    } catch (err) {
      warnings.push(
        `${linkPath}: could not create symlink (${err.code}: ${err.message}) — `
        + 'skill is installed in the install root but was not linked into this target'
      );
      linkFailures.push({ name, targetDir });
    }
    return;
  }

  if (!existing.isSymbolicLink()) {
    warnings.push(`${linkPath}: exists and is not a symlink vskills created — left untouched`);
    return;
  }

  const resolved = await realpath(linkPath).catch(() => null);
  const wantResolved = await realpath(installedDir);
  if (resolved !== wantResolved) {
    warnings.push(`${linkPath}: is a symlink to somewhere else — left untouched`);
  }
}

// Records an already-present, byte-identical copy as managed by vskills
// without touching its files: manifest entry + symlinks only.
export async function adoptOne({ skill, installRoot, targets, manifest, contentHash }) {
  const warnings = [];
  const linkFailures = [];
  const installedDir = path.join(installRoot, skill.name);
  for (const target of targets) {
    await ensureSymlink(installedDir, target, skill.name, warnings, linkFailures);
  }
  manifest.skills[skill.name] = {
    sourcePath: skill.dir,
    contentHash,
    installedAt: new Date().toISOString(),
  };
  return { status: 'adopted', warnings, linkFailures };
}

// Installs or refreshes a single skill. Returns one of:
//   'installed'  — fresh install or refreshed to latest content
//   'up-to-date' — already installed, matches source, no drift
//   'drifted'    — installed copy doesn't match manifest record; left untouched (unless force)
// When force overwrites content whose hash isn't the manifest's known-good
// hash (unmanaged or locally modified), the old copy is moved into
// <installRoot>/.vskills-backup/<name>-<timestamp> rather than deleted.
export async function installOne({ skill, installRoot, targets, manifest, force = false }) {
  const warnings = [];
  const linkFailures = [];
  const installedDir = path.join(installRoot, skill.name);
  const sourceHash = await hashDir(skill.dir);
  const existingEntry = manifest.skills[skill.name];
  const existing = await destinationStat(installedDir);
  let needsBackup = false;
  if (existing) {
    if (!existing.isDirectory() && !force) {
      warnings.push(`${installedDir}: exists and is not a regular directory — left untouched`);
      return { status: 'drifted', warnings, linkFailures };
    }
    const installedHash = existing.isDirectory() ? await hashDir(installedDir) : null;
    const drifted = installedHash === null || installedHash !== existingEntry?.contentHash;
    if (!force && (drifted || installedHash === sourceHash)) {
      for (const target of targets) {
        await ensureSymlink(installedDir, target, skill.name, warnings, linkFailures);
      }
      return { status: drifted ? 'drifted' : 'up-to-date', warnings, linkFailures };
    }
    needsBackup = drifted && installedHash !== sourceHash;
  }

  await mkdir(installRoot, { recursive: true });
  const backupDir = await atomicReplaceDir(skill.dir, installedDir, {
    destExists: Boolean(existing),
    backupRoot: needsBackup ? path.join(installRoot, BACKUP_DIR_NAME) : null,
  });
  if (backupDir) {
    warnings.push(`previous copy backed up to ${backupDir}`);
  }
  for (const target of targets) {
    await ensureSymlink(installedDir, target, skill.name, warnings, linkFailures);
  }

  manifest.skills[skill.name] = {
    sourcePath: skill.dir,
    contentHash: sourceHash,
    installedAt: new Date().toISOString(),
  };

  return { status: 'installed', warnings, linkFailures };
}

// Removes managed skills that vanished from the repo. Drifted copies stay.
// vskills-owned symlinks to the install dir are removed; real files and
// foreign symlinks stay. Matching copies are backed up, then the install dir
// is removed.
export async function retireVanished({ discoveredNames, installRoot, targets, manifest, onlyNames = null }) {
  const results = [];
  const messages = [];
  const backupRoot = path.join(installRoot, BACKUP_DIR_NAME);

  const names = Object.keys(manifest.skills);
  const retiring = new Set(names.filter(name => !discoveredNames.has(name) && (!onlyNames || onlyNames.has(name))));
  if (!retiring.size) return { results, messages };

  // Determine all keepers before moving anything. A locally edited or
  // unrequested root may still require a dependency removed upstream.
  for (const name of retiring) {
    const dir = path.join(installRoot, name);
    const stat = await destinationStat(dir);
    if (stat && (!stat.isDirectory() || await hashDir(dir) !== manifest.skills[name].contentHash)) {
      retiring.delete(name);
      messages.push(`${name}: no longer in the repo, locally modified — left installed`);
      results.push({ name, status: 'retired-skipped-drift' });
    }
  }
  const keep = new Set(names.filter(name => !retiring.has(name)));
  for (const name of keep) {
    if (!retiring.size) break;
    try {
      const dir = path.join(installRoot, name);
      const stat = await destinationStat(dir);
      if (!stat) continue;
      if (!stat.isDirectory()) throw new Error('not a directory');
      const text = await readFile(path.join(dir, 'SKILL.md'), 'utf8');
      const deps = parseFrontmatter(text).data.dependencies ?? [];
      if (!Array.isArray(deps)) throw new Error('invalid dependencies');
      for (const dep of deps) {
        if (retiring.delete(dep)) {
          keep.add(dep);
          messages.push(`${dep}: kept because installed ${name} still requires it`);
        }
      }
    } catch (error) {
      messages.push(`Retirement stopped: cannot verify dependencies of ${name} (${error.message})`);
      return { results, messages, blocked: true };
    }
  }
  for (const name of retiring) {
    const installedDir = path.join(installRoot, name);
    if (await destinationStat(installedDir)) {
      await mkdir(backupRoot, { recursive: true });
      const backupDir = path.join(backupRoot, `${name}-${timestamp()}`);
      await rename(installedDir, backupDir);
      messages.push(`${name}: retired — previous copy backed up to ${backupDir}`);
    }

    for (const target of targets) {
      const linkPath = path.join(target, name);
      let existing;
      try {
        existing = await lstat(linkPath);
      } catch (err) {
        if (err.code === 'ENOENT') continue;
        throw err;
      }
      if (!existing.isSymbolicLink()) {
        messages.push(`${linkPath}: exists and is not a symlink vskills created — left untouched`);
        continue;
      }
      const dest = await readlink(linkPath);
      const destAbs = path.resolve(path.dirname(linkPath), dest);
      if (destAbs === installedDir) {
        await rm(linkPath);
      } else {
        messages.push(`${linkPath}: is a symlink to somewhere else — left untouched`);
      }
    }

    delete manifest.skills[name];
    results.push({ name, status: 'retired' });
  }

  return { results, messages };
}
