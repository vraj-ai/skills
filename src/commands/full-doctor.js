import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import { hashDir } from '../hash.js';
import { installPacks, packStatus } from '../../standalone/setup-vskills/scripts/install-packs.mjs';

// A user-supplied export from the active harness. Never launch a provider,
// guess an active plugin from its cache or infer quota from a model list.
export async function inspectInventory(inventory, catalogue) {
  const { observedAt, providers } = inventory;
  if (
    typeof observedAt !== 'string' ||
    !Number.isFinite(Date.parse(observedAt)) ||
    !Array.isArray(providers) ||
    !providers.length
  ) {
    throw Error('expected observedAt and a nonempty providers array');
  }
  const issues = [],
    lines = ['Provider snapshot ' + observedAt + ' (reported discovery, quota unverified)'];
  const seen = new Set();
  for (const { name, skills, models, requiredModels = [], expected } of providers) {
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      seen.has(name) ||
      !Array.isArray(skills) ||
      !Array.isArray(expected) ||
      !expected.length ||
      !Array.isArray(requiredModels) ||
      (models !== undefined && !Array.isArray(models)) ||
      [...expected, ...requiredModels, ...(models || [])].some(
        (value) => typeof value !== 'string' || !value.trim(),
      )
    )
      throw Error('invalid or duplicate provider inventory');
    seen.add(name);
    const found = new Set();
    for (const { skill, dir } of skills) {
      if (!catalogue.has(skill) || !path.isAbsolute(dir))
        throw Error('expected catalogue skill and absolute directory');
      if (found.has(skill)) issues.push(name + ': duplicate ' + skill);
      found.add(skill);
      try {
        if ((await hashDir(await realpath(dir))) !== (await hashDir(catalogue.get(skill).dir))) {
          issues.push(name + ': stale copy of ' + skill);
        }
      } catch {
        issues.push(name + ': unreadable copy of ' + skill);
      }
    }
    for (const skill of expected) if (!found.has(skill)) issues.push(name + ': missing ' + skill);
    for (const model of requiredModels)
      if (!models?.includes(model)) issues.push(name + ': model unavailable ' + model);
    lines.push(name + ': ' + found.size + ' discovered, models ' + (models?.length ?? 'unverified'));
  }
  return { lines, issues };
}

// The remote tip says nothing about local edits, including changed activation flags.
function checkoutState(cwd) {
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
    const status = execFileSync(
      'git',
      [
        '--no-optional-locks',
        '-c',
        'core.fsmonitor=false',
        'status',
        '--porcelain=v1',
        '--untracked-files=normal',
      ],
      { cwd, env, stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 },
    );
    return status.length ? 'local changes' : 'clean';
  } catch {
    return 'worktree unverified';
  }
}

export async function fullDoctor({ installRoot, targets, offline, inventory, catalogue }) {
  const packsDir = path.join(path.dirname(installRoot), 'packs');
  const options = { installRoot, packsDir };
  const { issues: links, counts, log } = await installPacks({ ...options, targets, check: true });
  const issues = [];
  const lines = [
    'Companion packs: ' + counts['up-to-date'] + ' links verified, ' + links.length + ' issues',
    ...log,
  ];
  for (const row of await packStatus({ ...options, ...(offline ? { remote: () => null } : {}) })) {
    const source = process.env['VSKILLS_PACK_' + row.id.toUpperCase()] || path.join(packsDir, row.id);
    if (!existsSync(source)) {
      lines.push(row.id + ' checkout absent');
      continue; // installPacks already reported missing skills. A lockfile alone cannot attest a checkout.
    }
    const state = existsSync(path.join(source, '.git')) ? checkoutState(source) : 'worktree unverified';
    if (state !== 'clean') issues.push(row.id + ': ' + state);
    lines.push(
      [
        row.id,
        row.installed?.slice(0, 12) || 'unknown',
        'revision ' + row.state,
        state,
        row.override ? 'override' : '',
      ]
        .join(' ')
        .trim(),
    );
    if (row.state !== 'current' && !(offline && row.state === 'upstream-unknown')) {
      issues.push(row.id + ': ' + row.state);
    }
  }
  if (inventory) {
    const result = await inspectInventory(JSON.parse(await readFile(inventory, 'utf8')), catalogue);
    lines.push(...result.lines);
    issues.push(...result.issues);
  } else {
    lines.push(
      'Provider discovery, plugin copies and models unverified. Supply --inventory FILE for a snapshot.',
    );
  }
  // Keep provider and revision failures visible even with hundreds of broken links.
  issues.push(...links.slice(0, 10));
  if (links.length > 10) issues.push('... ' + (links.length - 10) + ' more pack link issues');
  return { lines, issues };
}
