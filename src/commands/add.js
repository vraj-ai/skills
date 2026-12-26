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
  await writeManifest(installRoot, manifest);

  // A stored selection is init's install list — a later plain `init` would
  // otherwise retire what `add` just installed. No selection stored, or the
  // 'all' sentinel, already covers everything, so there's nothing to add to.
  // The 'recommended' sentinel does NOT cover an opt-in skill, so it has to
  // become an explicit list here: the tier as it stands today plus what was
  // just added. That gives up the tier subscription, which is the cost of
  // pinning a skill the tier does not include.
  const { selection: storedSelection } = await readConfig(installRoot);
  if (storedSelection === 'recommended') {
    // Adding a skill the tier already covers changes nothing, so keep the
    // subscription rather than freezing it for a no-op. Only the requested
    // names decide that: a recommended root can pull an opt-in dependency
    // into the closure, and init installs that closure anyway, so it must
    // not end the subscription.
    const tier = new Set(recommendedNames(skills));
    if (names.some((n) => !tier.has(n))) {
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
