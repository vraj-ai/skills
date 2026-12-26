import { discoverSkills } from '../discovery.js';
import { recommendedNames } from '../selection.js';
import { dependencyMessage, resolveClosure } from '../deps.js';
import { blockedDestinations, installOne } from '../install.js';
import { readManifest, writeManifest } from '../manifest.js';
import { readConfig, writeConfig } from '../config.js';

export async function runAdd({ names, repoRoot, installRoot, targets }) {
  const { skills, warnings: messages } = await discoverSkills(repoRoot);

  const missing = names.filter((n) => !skills.has(n));
  if (missing.length > 0) {
    return {
      ok: false,
      results: [],
      messages: [...messages, `unknown skill(s): ${missing.join(', ')}`],
      linkFailures: [],
    };
  }

  const { order, errors } = resolveClosure(skills, names);
  for (const err of errors) {
    const impact = err.cycle ? 'nothing in this cycle was installed' : 'that branch was skipped';
    messages.push(`${dependencyMessage(err)} — ${impact}`);
  }

  const blocked = await blockedDestinations(installRoot, order);
  if (blocked) return blocked;

  const manifest = await readManifest(installRoot);
  const results = [];
  const linkFailures = [];
  for (const name of order) {
    const skill = skills.get(name);
    const { status, warnings, linkFailures: failures } = await installOne({
      skill, installRoot, targets, manifest,
    });
    results.push({ name, status });
    messages.push(...warnings.map((w) => `${name}: ${w}`));
    linkFailures.push(...failures);
  }
  if (!results.length) return { ok: false, results, messages, linkFailures };
  await writeManifest(installRoot, manifest);

  // Pin the tier only when a requested opt-in root actually installed.
  // Dependencies of recommended roots are already included on the next init.
  const { selection: storedSelection } = await readConfig(installRoot);
  if (storedSelection === 'recommended') {
    const tier = new Set(recommendedNames(skills));
    if (results.some(({ name, status }) => status !== 'drifted' && names.includes(name) && !tier.has(name))) {
      await writeConfig(installRoot, { selection: [...new Set([...tier, ...order])] });
    }
  } else if (Array.isArray(storedSelection)) {
    await writeConfig(installRoot, { selection: [...new Set([...storedSelection, ...order])] });
  }

  return {
    ok: errors.length === 0 && linkFailures.length === 0,
    results,
    messages,
    linkFailures,
  };
}
