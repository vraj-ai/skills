#!/usr/bin/env node
// Installs the skill packs vskills runs beside: pstack, Addy Osmani, Matt
// Pocock, and caldoai's untangle-codebase. Each pack is a git checkout; each
// of its skills is linked into the install root, then into every agent
// target, the same way vskills links its own catalogue. Re-running pulls
// cached checkouts, so it is also the update. Every run records what was
// installed in <install-root>/.vskills-packs.lock.json, and --status compares
// that record against upstream.
//
//   node install-packs.mjs            # link new skills, report anything in the way
//   node install-packs.mjs --force    # also replace what is in the way (backed up first)
//   node install-packs.mjs --status   # report installed SHAs against upstream HEADs
//   node install-packs.mjs --repair-links  # restore absent targets for already linked pack skills
//   node install-packs.mjs --check    # verify local pack links without network or writes
//
// VSKILLS_PACK_<ID>=<dir> uses an existing checkout as-is (never pulled).
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, readlink, realpath, rename, symlink, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseInstallConfig, parseInstallManifest, validateTargets } from './targets.mjs';

// Order is priority: when two packs ship the same skill name, the earlier
// pack wins and the later one is skipped. vskills' own catalogue beats all.
// `skip` drops whole directories, `only` keeps just the named skills —
// ship uses only one skill from caldoai for scoped cleanup.
export const PACKS = [
  { id: 'pstack', repo: 'https://github.com/cursor/plugins.git', skills: 'pstack/skills' },
  { id: 'addyosmani', repo: 'https://github.com/addyosmani/agent-skills.git', skills: 'skills' },
  { id: 'mattpocock', repo: 'https://github.com/mattpocock/skills.git', skills: 'skills', skip: ['deprecated'] },
  { id: 'caldoai', repo: 'https://github.com/caldoai/skills.git', skills: 'skills', only: ['untangle-codebase'] },
];

export const LOCKFILE = '.vskills-packs.lock.json';

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

// A hook or superproject may export Git repository selectors that override -C.
// Retain transport, authentication and URL rewrite configuration for pack access.
function packGit(args, options) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^GIT_(DIR|WORK_TREE|IMPLICIT_WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|PREFIX|SHALLOW_FILE|GRAFT_FILE|QUARANTINE_PATH|REPLACE_REF_BASE|INTERNAL_SUPER_PREFIX)$/i.test(key)) {
      delete env[key];
    }
  }
  return execFileSync('git', args, { ...options, env });
}

function normalizeRepo(url) {
  return (url ?? '').trim().replace(/\/+$/, '').replace(/\.git$/, '').toLowerCase();
}

function matchesRepo(origin, repo) {
  try {
    // Apply global insteadOf rules without trusting the cached checkout's config.
    const expected = packGit(['ls-remote', '--get-url', repo], {
      cwd: path.parse(process.cwd()).root, encoding: 'utf8', stdio: 'pipe',
    });
    return normalizeRepo(origin) === normalizeRepo(expected);
  } catch {
    return false;
  }
}

function gitOrigin(dir) {
  try {
    // Not `git config --get remote.origin.url`: a multi-valued key returns the
    // last value there while fetch uses the first, which would let a validated
    // benign value launder a malicious fetch target. `remote get-url` reports
    // the effective fetch URL — the exact thing being validated.
    return packGit(['-C', dir, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

function checkout(pack, packsDir, log) {
  const dir = path.join(packsDir, pack.id);
  try {
    if (existsSync(path.join(dir, '.git'))) {
      const origin = gitOrigin(dir);
      if (!origin || (pack.repo && !matchesRepo(origin, pack.repo))) {
        // Never silently pull an unvalidated upstream — a renamed or missing
        // origin would make a bare pull follow whatever the branch tracks.
        // And never delete a checkout that might not be ours: name the fix.
        log.push(`${pack.id}: checkout at ${dir} has origin ${origin ?? '(none)'}, not ${pack.repo} — left untouched; check the cached origin or set VSKILLS_PACK_${pack.id.toUpperCase()}`);
        return null;
      } else {
        packGit(['-C', dir, 'pull', '--ff-only', '--quiet', 'origin', 'HEAD'], { stdio: 'pipe' });
      }
    } else {
      packGit(['clone', '--depth', '1', '--quiet', pack.repo, dir], { stdio: 'pipe' });
    }
  } catch (error) {
    log.push(`${pack.id}: git failed (${String(error.stderr || error.message).trim()}) — using what is on disk`);
  }
  return dir;
}

async function skillDirs(root, skip = []) {
  const found = [];
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    if (entries.some((e) => e.isFile() && e.name === 'SKILL.md')) return found.push(dir);
    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.') && !skip.includes(e.name)) await walk(path.join(dir, e.name));
    }
  }
  await walk(root);
  return found;
}

// Points linkPath at target. Returns 'linked', 'up-to-date', 'replaced', or
// 'blocked'. Something else at linkPath is only replaced under force: a real
// directory is moved to backupRoot first, a foreign link is just unlinked.
async function link(target, linkPath, { force, backupRoot }) {
  const existing = await lstat(linkPath).catch(() => null);
  if (existing) {
    const resolved = await realpath(linkPath).catch(() => null);
    if (resolved && resolved === (await realpath(target))) return 'up-to-date';
    if (!force) return 'blocked';
    if (existing.isSymbolicLink()) await unlink(linkPath);
    else {
      await mkdir(backupRoot, { recursive: true });
      await rename(linkPath, path.join(backupRoot, `${path.basename(linkPath)}-${timestamp()}`));
    }
  }
  await mkdir(path.dirname(linkPath), { recursive: true });
  await symlink(target, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  return existing ? 'replaced' : 'linked';
}

function gitHead(dir) {
  try {
    return packGit(['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

export async function readLockfile(installRoot) {
  const parsed = await readFile(path.join(installRoot, LOCKFILE), 'utf8')
    .then((raw) => JSON.parse(raw))
    .catch(() => null);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { version: 1, packs: {} };
  if (!parsed.packs || typeof parsed.packs !== 'object' || Array.isArray(parsed.packs)) parsed.packs = {};
  return parsed;
}

async function writeLockfile(installRoot, lockfile) {
  await mkdir(installRoot, { recursive: true });
  const file = path.join(installRoot, LOCKFILE);
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, `${JSON.stringify(lockfile, null, 2)}\n`, 'utf8');
  await rename(tmp, file);
}

function recordSource(lockfile, pack, root, override, dirs) {
  const isGit = existsSync(path.join(root, '.git'));
  const head = isGit ? gitHead(root) : null;
  // A failed clone can leave an empty directory. Keep the last known entry.
  if (!isGit && !dirs.length) return;
  const entry = {
    repo: pack.repo ?? null,
    head,
    updated: new Date().toISOString(),
    ...(override ? { override: true } : {}),
  };
  const origin = isGit ? gitOrigin(root) : null;
  if (origin) entry.origin = origin;
  // A temporarily unreadable head must not erase a previously good one
  // for the same git checkout; a genuine non-git source records null.
  if (entry.head == null && lockfile.packs[pack.id]?.head && isGit) {
    entry.head = lockfile.packs[pack.id].head;
    entry.headStale = true;
  }
  lockfile.packs[pack.id] = entry;
}

export async function installPacks({ installRoot, targets, packs = PACKS, packsDir, force = false, check = false, repair = false }) {
  validateTargets(targets, installRoot);
  const local = check || repair;
  const sourceDirs = [];
  const log = [];
  const issues = [];
  const counts = { linked: 0, 'up-to-date': 0, replaced: 0 };
  const backupRoot = path.join(installRoot, '.vskills-backup');
  const manifest = await readFile(path.join(installRoot, '.vskills-manifest.json'), 'utf8')
    .then(raw => parseInstallManifest(raw).skills)
    .catch(error => {
      if (local || error.code !== 'ENOENT') throw new Error('cannot check pack ownership without a readable .vskills-manifest.json');
      log.push('no readable .vskills-manifest.json — run vskills init first, or pack skills may claim vskills names');
      return {};
    });
  const owner = new Map(Object.keys(manifest).map((name) => [name, 'vskills']));
  const lockfile = local ? null : await readLockfile(installRoot);

  for (const pack of packs) {
    const override = pack.dir || process.env[`VSKILLS_PACK_${pack.id.toUpperCase()}`];
    const root = override ? path.resolve(override)
      : local ? path.join(packsDir, pack.id) : checkout(pack, packsDir, log);
    if (!root) continue;
    const sourceDir = path.join(root, pack.skills);
    sourceDirs.push(sourceDir);
    const dirs = (await skillDirs(sourceDir, pack.skip))
      .filter((dir) => !pack.only || pack.only.includes(path.basename(dir)));
    if (!dirs.length) (local ? issues : log).push(`${pack.id}: no matching skills at ${sourceDir}`);
    if (!local) recordSource(lockfile, pack, root, override, dirs);
    for (const dir of dirs) {
      const name = path.basename(dir);
      if (owner.has(name)) {
        log.push(`${pack.id}/${name}: skipped, ${owner.get(name)} owns /${name}`);
        continue;
      }
      owner.set(name, pack.id);
      const installed = path.join(installRoot, name);
      if (local) {
        const source = await realpath(dir);
        if (await realpath(installed).catch(() => null) !== source) {
          issues.push(`${installed}: missing or conflicting link to ${dir}`);
          continue;
        }
        counts['up-to-date']++;
        for (const target of targets) {
          const to = path.join(target, name);
          if (await realpath(to).catch(() => null) === source) {
            counts['up-to-date']++;
          } else if (repair && await link(installed, to, { force: false }) === 'linked') {
            counts.linked++;
          } else {
            issues.push(`${to}: missing or conflicting link to ${dir}`);
          }
        }
        continue;
      }
      for (const [from, to] of [[dir, installed], ...targets.map((t) => [installed, path.join(t, name)])]) {
        const status = await link(from, to, { force, backupRoot });
        if (status !== 'blocked') {
          counts[status] += 1;
          continue;
        }
        log.push(`${to}: something else is there — left untouched (--force replaces it, backing up a real directory)`);
        if (to === installed) break;
      }
    }
  }
  if (local) {
    // Deleted upstream skills have no source entry to visit. Only inspect
    // unclaimed links pointing into a pack, leaving unrelated installs alone.
    for (const entry of await readdir(installRoot, { withFileTypes: true })) {
      if (!entry.isSymbolicLink() || owner.has(entry.name)) continue;
      const file = path.join(installRoot, entry.name);
      const dest = path.resolve(installRoot, await readlink(file));
      if (sourceDirs.some(dir => dest.startsWith(dir + path.sep))) {
        issues.push(`${file}: stale pack link to ${dest}`);
      }
    }
  } else {
    await writeLockfile(installRoot, lockfile);
  }
  return { counts, log, owner, issues };
}

function lsRemoteHead(repo) {
  try {
    const out = packGit(['ls-remote', repo, 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim();
    return out.split(/\s/)[0] || null;
  } catch {
    return null;
  }
}

// What the machine has versus what upstream has. `remote` is injectable so
// the comparison is testable without network; a null upstream means the
// remote could not be read, not that the pack is current. The live checkout's
// HEAD is the machine's truth when one exists; the lockfile covers packs a
// run recorded before the checkout moved, or machines whose directories are
// laid out differently.
export async function packStatus({ installRoot, packs = PACKS, packsDir, remote = lsRemoteHead } = {}) {
  const lockfile = await readLockfile(installRoot);
  const rows = [];
  for (const pack of packs) {
    const entry = lockfile.packs?.[pack.id];
    const override = pack.dir || process.env[`VSKILLS_PACK_${pack.id.toUpperCase()}`];
    const liveDir = override ? path.resolve(override) : packsDir ? path.join(packsDir, pack.id) : null;
    const liveExists = liveDir != null && existsSync(liveDir);
    const isOverride = Boolean(override || (!liveExists && entry?.override));
    // A live checkout that exists but yields no head is unresolved — the
    // lockfile may not rescue it, because it describes a past install, not
    // the directory the machine actually has. Only with no live checkout at
    // all is the lockfile the best evidence left.
    const liveHead = liveExists && existsSync(path.join(liveDir, '.git')) ? gitHead(liveDir) : null;
    const installed = liveExists ? liveHead : entry?.head ?? null;
    const repo = pack.repo ?? entry?.repo ?? null;
    if (!liveExists && !entry) {
      rows.push({ id: pack.id, state: 'never-installed', installed: null, upstream: null });
      continue;
    }
    if (!installed) {
      rows.push({ id: pack.id, state: 'unresolved', installed: null, upstream: null, override: isOverride });
      continue;
    }
    const origin = liveExists ? gitOrigin(liveDir) : entry?.origin ?? null;
    if (origin && repo && !matchesRepo(origin, repo)) {
      rows.push({ id: pack.id, state: 'repo-mismatch', installed, upstream: null, override: isOverride });
      continue;
    }
    const upstream = repo ? await remote(repo) : null;
    const state = upstream == null ? 'upstream-unknown'
      : upstream === installed ? 'current' : 'differs';
    rows.push({ id: pack.id, state, installed, upstream, override: isOverride });
  }
  return rows;
}

async function main() {
  const installRoot = path.join(os.homedir(), '.agents', 'skills');
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && !['--check', '--repair-links', '--status', '--force'].includes(args[0]))) {
    throw new Error('usage: install-packs.mjs [--check | --repair-links | --status | --force]');
  }
  if (process.argv.includes('--status')) {
    const rows = await packStatus({ installRoot, packsDir: path.join(os.homedir(), '.agents', 'packs') });
    for (const row of rows) {
      const short = (sha) => (sha ? sha.slice(0, 12) : 'unknown');
      if (row.state === 'never-installed') console.log(`${row.id}: never installed`);
      else if (row.state === 'current') console.log(`${row.id}: ${short(row.installed)} — current`);
      else if (row.state === 'differs') {
        const remedy = row.override ? 'update the override checkout, or unset the override and re-run install-packs' : 're-run install-packs to update';
        console.log(`${row.id}: ${short(row.installed)} installed, upstream is ${short(row.upstream)} — ${remedy}`);
      } else if (row.state === 'repo-mismatch') {
        const remedy = row.override
          ? 'verify the override checkout or unset the override and re-run install-packs'
          : 'check the cached origin or set the override, then re-run install-packs';
        console.log(`${row.id}: checkout came from a different repo than configured — ${remedy}`);
      } else if (row.state === 'unresolved') console.log(`${row.id}: present, but no HEAD could be resolved — nothing is known to be installed`);
      else console.log(`${row.id}: ${short(row.installed)} installed, upstream unreadable (offline?)${row.override ? ' — override checkout, never pulled' : ''}`);
    }
    return;
  }
  const config = await readFile(path.join(installRoot, '.vskills-config.json'), 'utf8')
    .then(parseInstallConfig)
    .catch(error => {
      if (error.code === 'ENOENT') return {};
      throw error;
    });

  const targets = config.targets === undefined || (Array.isArray(config.targets) && !config.targets.length)
    ? [path.join(os.homedir(), '.claude', 'skills')] : config.targets;
  const check = args.includes('--check');
  const repair = args.includes('--repair-links');
  const { counts, log, issues } = await installPacks({
    installRoot,
    targets,
    check,
    repair,
    packsDir: path.join(os.homedir(), '.agents', 'packs'),
    force: process.argv.includes('--force'),
  });
  for (const line of log) console.log(line);
  if (check || repair) {
    const limit = 10;
    for (const issue of issues.slice(0, limit)) console.error(issue);
    if (issues.length > limit) console.error(`... ${issues.length - limit} more issues across configured paths`);
    if (repair) console.log(`install-packs: ${counts.linked} missing links restored`);
    console.log(`install-packs: ${counts['up-to-date']} links verified, ${issues.length} issues`);
    if (issues.length) process.exitCode = 1;
    return;
  }
  console.log(`install-packs: ${counts.linked} linked, ${counts.replaced} replaced, ${counts['up-to-date']} up to date`);
}

// realpath: run through a linked install root, argv[1] is the link and import.meta.url the target.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
