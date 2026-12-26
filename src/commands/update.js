import { discoverSkills } from '../discovery.js';
import { blockedDestinations, installOne, retireVanished } from '../install.js';
import { readManifest, writeManifest } from '../manifest.js';
import { readConfig } from '../config.js';
import { resolveSelection } from '../selection.js';
import { dependencyMessage, resolveClosure } from '../deps.js';

export async function runUpdate({ names, repoRoot, installRoot, targets, force = false }) {
  const { skills, warnings: discoveryWarnings } = await discoverSkills(repoRoot);
  const manifest = await readManifest(installRoot);
  const explicit = names.length ? new Set(names) : null;
  const stored = explicit ? null : (await readConfig(installRoot)).selection;
  const managed = Object.keys(manifest.skills);
  const messages = [...discoveryWarnings];
  const results = [];
  const linkFailures = [];
  const outcome = { ok: false, results, messages, linkFailures };

  // Discovery omits malformed and duplicate sources. Their absence cannot
  // establish that a managed skill vanished, even under a stored selection.
  if (discoveryWarnings.length && managed.some((name) => !skills.has(name) && (!explicit || explicit.has(name)))) {
    messages.push('update stopped before changing anything: fix the catalogue warnings before retiring skills.');
    return outcome;
  }

  let rejected = false;
  let requested = managed;
  if (explicit) {
    requested = [];
    for (const name of explicit) {
      if (Object.hasOwn(manifest.skills, name)) requested.push(name);
      else {
        rejected = true;
        messages.push(skills.has(name)
          ? `${name}: not currently installed — use "vskills add ${name}" instead`
          : `unknown skill: ${name}`);
      }
    }
    if (!requested.length) return outcome;
  } else if (stored) {
    requested = [...resolveSelection({ skills, selection: null, stored }).names];
  }

  // A removed root is a retirement candidate, not a missing dependency.
  const roots = requested.filter((name) => skills.has(name));
  const { order, errors } = resolveClosure(skills, roots);
  messages.push(...errors.map(dependencyMessage));
  if (errors.length && (stored || errors.some((err) => err.cycle))) {
    messages.push(stored
      ? 'update stopped before changing anything: the selected dependency graph is invalid. Fix it, or update a single skill by name.'
      : 'update stopped before changing anything: the dependency graph is invalid.');
    return outcome;
  }

  const blocked = await blockedDestinations(installRoot, order);
  if (blocked) return blocked;

  const resolved = new Set(order);
  if (stored && discoveryWarnings.length && managed.some(name => !resolved.has(name))) {
    messages.push('update stopped before changing anything: resolve catalogue warnings before retirement.');
    return outcome;
  }
  for (const name of roots) {
    if (!resolved.has(name)) messages.push(`${name}: skipped because a dependency is missing`);
  }
  for (const name of order) {
    const { status, warnings, linkFailures: failures } = await installOne({
      skill: skills.get(name), installRoot, targets, manifest,
      force: force && (!explicit || explicit.has(name)),
    });
    results.push({ name, status });
    messages.push(...warnings.map((w) => `${name}: ${w}`));
    linkFailures.push(...failures);
    if (status === 'drifted') {
      messages.push(`${name}: locally modified — skipped (use --force to overwrite)`);
    }
  }

  // An unresolved branch may still depend on a managed copy absent upstream.
  if (!errors.length) {
    const vanished = await retireVanished({
      discoveredNames: stored ? resolved : skills,
      installRoot, targets, manifest, onlyNames: explicit,
    });
    if (vanished.blocked) rejected = true;
    results.push(...vanished.results);
    messages.push(...vanished.messages);
  }

  if (results.length) await writeManifest(installRoot, manifest);
  outcome.ok = !rejected && !errors.length && !linkFailures.length;
  return outcome;
}
