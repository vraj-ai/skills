import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { discoverSkills, isDirectory } from '../discovery.js';
import { blockedDestinations, adoptOne, ensureSymlink, installOne, retireVanished } from '../install.js';
import { hashDir } from '../hash.js';
import { parseFrontmatter } from '../frontmatter.js';
import { compareVersions } from '../version.js';
import { readManifest, writeManifest } from '../manifest.js';
import { dependencyMessage, resolveClosure } from '../deps.js';

async function readInstalledVersion(installedDir) {
  try {
    const raw = await readFile(path.join(installedDir, 'SKILL.md'), 'utf8');
    const version = parseFrontmatter(raw).data.version;
    return typeof version === 'string' && version.length > 0 ? version : null;
  } catch {
    return null;
  }
}

// Init runs in three phases so a machine that already has skills (from an
// earlier run, or from someone else's installer dropping folders into the
// same install root) gets a plan instead of a wall of "drifted":
//   1. classify every skill: install / up-to-date / adopt / update / conflict
//   2. hand conflicts to `resolveConflicts` (interactive prompt in the CLI);
//      it returns the names to overwrite. Without a resolver, every conflict
//      is overwritten — but installOne always backs up unmanaged content.
//   3. apply
// selection: iterable of skill names to install; omit for all discovered.
export async function runInit({ repoRoot, installRoot, targets, resolveConflicts = null, selection = null }) {
  const { skills, warnings: discoveryWarnings } = await discoverSkills(repoRoot);
  const manifest = await readManifest(installRoot);
  const roots = [...(selection ?? skills.keys())].filter((name) => skills.has(name));
  const { order, errors } = resolveClosure(skills, roots);
  const messages = [...discoveryWarnings, ...errors.map(dependencyMessage)];
  // Fresh init historically installs explicitly selected skills with warnings.
  // On a managed install, an incomplete closure cannot safely drive retirement.
  const managed = Object.keys(manifest.skills);
  const selectedNames = new Set([...roots, ...order]);
  if ((managed.length && errors.length) ||
      (discoveryWarnings.length && managed.some((name) => !selectedNames.has(name)))) {
    messages.push('init stopped before changing anything: fix the catalogue or dependency errors first.');
    return { ok: false, results: [], messages, linkFailures: [] };
  }

  const blocked = await blockedDestinations(installRoot, selectedNames);
  if (blocked) return blocked;

  const plan = [];
  for (const skill of skills.values()) {
    if (!selectedNames.has(skill.name)) continue;
    const installedDir = path.join(installRoot, skill.name);
    if (!(await isDirectory(installedDir))) {
      plan.push({ skill, action: 'install' });
      continue;
    }

    const installedHash = await hashDir(installedDir);
    const sourceHash = await hashDir(skill.dir);
    const entry = manifest.skills[skill.name];

    if (installedHash === sourceHash) {
      // Byte-identical to the repo. If we don't have a manifest record yet
      // (pre-existing copy from before vskills, or another installer),
      // adopting it silently is always safe — same content, now managed.
      plan.push({
        skill,
        action: entry?.contentHash === installedHash ? 'up-to-date' : 'adopt',
        installedHash,
      });
      continue;
    }

    if (entry && entry.contentHash === installedHash) {
      // Managed, unmodified by the user — the repo just moved on. Update.
      plan.push({ skill, action: 'update' });
      continue;
    }

    // Content differs and vskills doesn't own it (unmanaged, or locally
    // modified). Frontmatter versions are the only honest tiebreaker: a
    // strictly older installed version is an outdated copy of ours — update
    // it. Anything else (no version, equal, newer, unparseable) is a
    // conflict for the resolver.
    const installedVersion = await readInstalledVersion(installedDir);
    const repoVersion = skill.version ?? null;
    if (installedVersion && repoVersion && compareVersions(repoVersion, installedVersion) === 1) {
      plan.push({ skill, action: 'update', note: `v${installedVersion} → v${repoVersion}` });
      continue;
    }
    plan.push({ skill, action: 'conflict', installedVersion, repoVersion });
  }

  const conflicts = plan.filter((p) => p.action === 'conflict');
  let overwriteNames = new Set(conflicts.map((c) => c.skill.name));
  if (conflicts.length > 0 && resolveConflicts) {
    const chosen = await resolveConflicts(
      conflicts.map((c) => ({
        name: c.skill.name,
        installedVersion: c.installedVersion,
        repoVersion: c.repoVersion,
      }))
    );
    overwriteNames = new Set(chosen);
  }

  const results = [];
  const linkFailures = [];

  for (const item of plan) {
    const { skill, action } = item;
    const record = (status, warnings = [], failures = []) => {
      results.push({ name: skill.name, status });
      messages.push(...warnings.map((w) => `${skill.name}: ${w}`));
      linkFailures.push(...failures);
    };

    if (action === 'conflict' && !overwriteNames.has(skill.name)) {
      const warnings = [];
      const failures = [];
      const installedDir = path.join(installRoot, skill.name);
      for (const target of targets) {
        await ensureSymlink(installedDir, target, skill.name, warnings, failures);
      }
      record('skipped', warnings, failures);
      messages.push(`${skill.name}: existing copy differs from this repo — kept yours (rerun init to revisit)`);
      continue;
    }

    const options = { skill, installRoot, targets, manifest };
    const force = action === 'update' || action === 'conflict';
    const outcome = action === 'adopt'
      ? await adoptOne({ ...options, contentHash: item.installedHash })
      : await installOne({ ...options, force });
    const status = force ? 'updated' : outcome.status;
    record(status, outcome.warnings, outcome.linkFailures);
    if (item.note) messages.push(`${skill.name}: ${item.note}`);
  }

  const vanished = await retireVanished({
    discoveredNames: selectedNames,
    installRoot,
    targets,
    manifest,
  });
  results.push(...vanished.results);
  messages.push(...vanished.messages);

  await writeManifest(installRoot, manifest);
  return { ok: !vanished.blocked && !errors.length && linkFailures.length === 0, results, messages, linkFailures };
}
