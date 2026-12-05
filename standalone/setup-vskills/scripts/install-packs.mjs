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
//
// VSKILLS_PACK_<ID>=<dir> uses an existing checkout as-is (never pulled).
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, realpath, rename, symlink, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Order is priority: when two packs ship the same skill name, the earlier
// pack wins and the later one is skipped. vskills' own catalogue beats all.
// `skip` drops whole directories, `only` keeps just the named skills —
// caldoai ships several repos' worth of skills but ship's untangle gate
// needs exactly one.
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

function normalizeRepo(url) {
  return (url ?? '').trim().replace(/\/+$/, '').replace(/\.git$/, '').toLowerCase();
}

function gitOrigin(dir) {
  try {
    // Not `git config --get remote.origin.url`: a multi-valued key returns the
    // last value there while fetch uses the first, which would let a validated
    // benign value launder a malicious fetch target. `remote get-url` reports
    // the effective fetch URL — the exact thing being validated.
    return execFileSync('git', ['-C', dir, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

function checkout(pack, packsDir, log) {
  const override = process.env[`VSKILLS_PACK_${pack.id.toUpperCase()}`];
  if (override) return path.resolve(override);
  const dir = path.join(packsDir, pack.id);
  try {
    if (existsSync(path.join(dir, '.git'))) {
      const origin = gitOrigin(dir);
      if (!origin || (pack.repo && normalizeRepo(origin) !== normalizeRepo(pack.repo))) {
        // Never silently pull an unvalidated upstream — a renamed or missing
        // origin would make a bare pull follow whatever the branch tracks.
        // And never delete a checkout that might not be ours: name the fix.
        log.push(`${pack.id}: checkout at ${dir} has origin ${origin ?? '(none)'}, not ${pack.repo} — left untouched; delete ${dir} (or set VSKILLS_PACK_${pack.id.toUpperCase()}) to repair`);
      } else {
        execFileSync('git', ['-C', dir, 'pull', '--ff-only', '--quiet', 'origin', 'HEAD'], { stdio: 'pipe' });
      }
    } else {
      execFileSync('git', ['clone', '--depth', '1', '--quiet', pack.repo, dir], { stdio: 'pipe' });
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
    return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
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

export async function installPacks({ installRoot, targets, packs = PACKS, packsDir, force = false }) {
  const log = [];
  const counts = { linked: 0, 'up-to-date': 0, replaced: 0 };
  const backupRoot = path.join(installRoot, '.vskills-backup');
  const manifest = await readFile(path.join(installRoot, '.vskills-manifest.json'), 'utf8')
    .then((raw) => JSON.parse(raw).skills ?? {})
    .catch(() => {
      log.push('no readable .vskills-manifest.json — run vskills init first, or pack skills may claim vskills names');
      return {};
    });
  const owner = new Map(Object.keys(manifest).map((name) => [name, 'vskills']));
  const lockfile = await readLockfile(installRoot);
  lockfile.packs = lockfile.packs ?? {};

  for (const pack of packs) {
    const override = Boolean(process.env[`VSKILLS_PACK_${pack.id.toUpperCase()}`]) || Boolean(pack.dir);
    const root = pack.dir ?? checkout(pack, packsDir, log);
    // Provenance is recorded only when there is something real to record:
    // a failed first clone leaves no checkout, and stamping a null entry
    // would turn an honest never-installed into a misleading unresolved.
    // A source is real when it has a git identity or yields at least one
    // skill. An empty debris directory left by a failed clone is neither,
    // and stamping it would turn an honest never-installed into unresolved.
    const isGit = existsSync(path.join(root, '.git'));
    const head = gitHead(root);
    const real = existsSync(root) && (head != null || isGit || (await skillDirs(root)).length > 0);
    if (real) {
      const entry = {
        repo: pack.repo ?? null,
        head,
        updated: new Date().toISOString(),
        ...(override ? { override: true } : {}),
      };
      const origin = gitOrigin(root);
      if (origin) entry.origin = origin;
      // A temporarily unreadable head must not erase a previously good one
      // for the same git checkout; a genuine non-git source records null.
      if (entry.head == null && lockfile.packs[pack.id]?.head && isGit) {
        entry.head = lockfile.packs[pack.id].head;
        entry.headStale = true;
      }
      lockfile.packs[pack.id] = entry;
    }
    const dirs = (await skillDirs(path.join(root, pack.skills), pack.skip))
      .filter((dir) => !pack.only || pack.only.includes(path.basename(dir)));
    for (const dir of dirs) {
      const name = path.basename(dir);
      if (owner.has(name)) {
        log.push(`${pack.id}/${name}: skipped, ${owner.get(name)} owns /${name}`);
        continue;
      }
      owner.set(name, pack.id);
      const installed = path.join(installRoot, name);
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
  await writeLockfile(installRoot, lockfile);
  return { counts, log, owner };
}

function lsRemoteHead(repo) {
  try {
    const out = execFileSync('git', ['ls-remote', repo, 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim();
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
    const override = process.env[`VSKILLS_PACK_${pack.id.toUpperCase()}`];
    const liveDir = override ? path.resolve(override) : packsDir ? path.join(packsDir, pack.id) : null;
    const liveExists = liveDir != null && existsSync(liveDir);
    // A live checkout that exists but yields no head is unresolved — the
    // lockfile may not rescue it, because it describes a past install, not
    // the directory the machine actually has. Only with no live checkout at
    // all is the lockfile the best evidence left.
    const liveHead = liveExists ? gitHead(liveDir) : null;
    const installed = liveExists ? liveHead : entry?.head ?? null;
    const repo = pack.repo ?? entry?.repo ?? null;
    if (!liveExists && !entry) {
      rows.push({ id: pack.id, state: 'never-installed', installed: null, upstream: null });
      continue;
    }
    if (!installed) {
      rows.push({ id: pack.id, state: 'unresolved', installed: null, upstream: null, override: Boolean(entry?.override || override) });
      continue;
    }
    const origin = liveExists ? gitOrigin(liveDir) : entry?.origin ?? null;
    if (origin && repo && normalizeRepo(origin) !== normalizeRepo(repo)) {
      rows.push({ id: pack.id, state: 'repo-mismatch', installed, upstream: null, override: Boolean(entry?.override || override) });
      continue;
    }
    const upstream = repo ? await remote(repo) : null;
    const state = upstream == null ? 'upstream-unknown'
      : upstream === installed ? 'current' : 'differs';
    rows.push({ id: pack.id, state, installed, upstream, override: Boolean(entry?.override || override) });
  }
  return rows;
}

async function main() {
  const installRoot = path.join(os.homedir(), '.agents', 'skills');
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
        console.log(`${row.id}: checkout came from a different repo than configured — delete the pack cache or set the override, then re-run install-packs`);
      } else if (row.state === 'unresolved') console.log(`${row.id}: present, but no HEAD could be resolved — nothing is known to be installed`);
      else console.log(`${row.id}: ${short(row.installed)} installed, upstream unreadable (offline?)${row.override ? ' — override checkout, never pulled' : ''}`);
    }
    return;
  }
  const config = await readFile(path.join(installRoot, '.vskills-config.json'), 'utf8')
    .then(JSON.parse)
    .catch(() => ({}));
  const targets = config.targets?.length ? config.targets : [path.join(os.homedir(), '.claude', 'skills')];
  const { counts, log } = await installPacks({
    installRoot,
    targets,
    packsDir: path.join(os.homedir(), '.agents', 'packs'),
    force: process.argv.includes('--force'),
  });
  for (const line of log) console.log(line);
  console.log(`install-packs: ${counts.linked} linked, ${counts.replaced} replaced, ${counts['up-to-date']} up to date`);
}

// realpath: run through a linked install root, argv[1] is the link and import.meta.url the target.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
