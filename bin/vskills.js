#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runInit } from '../src/commands/init.js';
import { runUpdate } from '../src/commands/update.js';
import { runList } from '../src/commands/list.js';
import { runDoctor } from '../src/commands/doctor.js';
import { checkFreshness } from '../src/freshness.js';
import { describeVerifiers, findProjectVerifiers } from '../src/project-verifiers.js';
import { runProfile } from '../src/commands/profile.js';
import { runAdd } from '../src/commands/add.js';
import { resolveShipRecordScript } from '../src/shiprecord.js';
import { readConfig, writeConfig } from '../src/config.js';
import { readManifest } from '../src/manifest.js';
import { discoverSkills } from '../src/discovery.js';
import { recommendedNames, resolveSelection, UnknownSkillsError } from '../src/selection.js';
import { interpretSelectionAnswer, parseNameList } from '../src/prompt-selection.js';
import { banner, color, installLine, listLine, summarize, warningLine } from '../src/ui.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const installRoot = path.join(os.homedir(), '.agents', 'skills');

const HELP = `V's Skills (vskills) — installer CLI for vraj-ai/skills

Usage:
  vskills init                    Install the recommended skills (or your saved selection)
  vskills init --recommended      Exactly the recommended set, dropping anything else
  vskills init --all              Install every skill in the repo
  vskills init --only a,b,c       Install exactly these skills
  vskills init --yes              Non-interactive; overwrite conflicting skills without asking
  vskills add <skill...>          Install a skill plus its dependencies (or refresh it)
  vskills update [skill...]       Update installed skills (all, or just the named ones)
  vskills update --force <skill>  Overwrite a locally-modified (drifted) skill
  vskills list                    Show every skill and its local install status
  vskills doctor                  Check installed skills and links, and compare this CLI with main
  vskills doctor --offline        Skip the comparison with main
  vskills doctor --full           Include packs and optional --inventory FILE provider snapshot
  vskills doctor --project        Find this repository's verify-* skill, including unmerged ones
  vskills profile                 Show task routing preferences (default: ask)
  vskills profile workflow [SETTINGS [HOST]]  Inspect or save delivery preferences and optional routing
  vskills profile guidance [set JSON | resolve MODEL]  Inspect, save or resolve model-tier guidance (lean vs guided)
  vskills profile plan TASK [HOST]  Recommend a profile from JSON facts without dispatching
  vskills profile set PREFS [HOST]  Save validated JSON preferences for this machine
  vskills record <args...>        Run the installed ship-record tool with these arguments

Options:
  -h, --help     Show this help
  -v, --version  Show the CLI version
`;

async function version() {
  const pkg = JSON.parse(await readFile(path.join(repoRoot, 'package.json'), 'utf8'));
  return pkg.version;
}

// One summary prompt for every conflicting skill, with an editable keep-list —
// never a wall of per-skill y/N questions. Returns the names to overwrite.
async function promptForConflicts(conflicts) {
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log(banner("V's Skills — existing skills differ from this repo"));
    for (const c of conflicts) {
      const have = c.installedVersion ? `v${c.installedVersion}` : 'unversioned';
      const repo = c.repoVersion ? `v${c.repoVersion}` : 'unversioned';
      console.log(`  ${color.yellow('~')} ${color.bold(c.name)} ${color.dim(`(installed: ${have}, repo: ${repo})`)}`);
    }
    console.log(color.dim('  Overwritten copies are backed up to ~/.agents/skills/.vskills-backup — nothing is deleted.'));

    const answer = (await rl.question(
      `\n  Overwrite ${conflicts.length} skill(s)? ${color.dim('[Y = all / n = none / e = edit list]')} `
    )).trim().toLowerCase();

    if (answer === 'n' || answer === 'no') return [];
    if (answer === 'e' || answer === 'edit') {
      const keepRaw = await rl.question('  Names to KEEP as-is (comma-separated): ');
      const keep = new Set(parseNameList(keepRaw));
      const unknown = [...keep].filter((k) => !conflicts.some((c) => c.name === k));
      for (const u of unknown) console.log(color.yellow(`  ! "${u}" is not in the conflict list — ignored`));
      return conflicts.map((c) => c.name).filter((n) => !keep.has(n));
    }
    return conflicts.map((c) => c.name); // default: overwrite all (backed up)
  } finally {
    rl.close();
  }
}

// Interactive picker for a plain init on a TTY; returns a
// resolveSelection-shaped selection.
async function promptForSelection(skills) {
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const recommended = recommendedNames(skills).sort();
    console.log(banner("V's Skills — choose what to install"));
    console.log(`  Recommended: ${recommended.length ? recommended.join(', ') : '(none marked recommended)'}`);
    console.log(color.dim('  Enter keeps anything already installed and adds the recommended set.'));

    const answer = await rl.question(
      `\n  ${color.dim('[Enter = keep + recommended / a = install everything / p = pick specific skills]')} `
    );
    const decision = interpretSelectionAnswer(answer);
    if (decision?.pick) {
      const namesRaw = await rl.question('  Skill names (comma or space separated): ');
      return { only: parseNameList(namesRaw) };
    }
    return decision;
  } finally {
    rl.close();
  }
}

function report(title, { results, messages, linkFailures }) {
  console.log(banner(title));
  for (const r of results) console.log(installLine(r.status, r.name));
  if (results.length > 0) {
    console.log(color.dim('  ' + '─'.repeat(30)));
    console.log(`  ${summarize(results)}`);
  }
  const failuresByTarget = new Map();
  for (const { targetDir } of linkFailures) {
    failuresByTarget.set(targetDir, (failuresByTarget.get(targetDir) ?? 0) + 1);
  }
  for (const [targetDir, count] of failuresByTarget) {
    const noun = count === 1 ? 'skill' : 'skills';
    console.error(
      warningLine(
        `${count} ${noun} installed but not linked into ${targetDir}; `
        + 'fix the condition and re-run init to recreate the missing links'
      )
    );
  }
  for (const m of messages) console.error(warningLine(m));
  console.log();
}

async function main(argv) {
  const [command, ...rest] = argv;

  if (!command || command === '-h' || command === '--help') {
    console.log(HELP);
    return 0;
  }
  if (command === '-v' || command === '--version') {
    console.log(await version());
    return 0;
  }

  if (command === 'profile') {
    try {
      console.log(JSON.stringify(await runProfile(installRoot, rest), null, 2));
      return 0;
    } catch (error) {
      console.error(`vskills profile: ${error.message}`);
      return 1;
    }
  }

  if (!['init', 'add', 'update', 'list', 'doctor', 'record'].includes(command)) {
    console.error(`unknown command: ${command}`);
    console.log(HELP);
    return 1;
  }

  if (command === 'record') {
    const script = resolveShipRecordScript({ installRoot, repoRoot });
    if (!script) {
      console.error('vskills record: ship-record is not installed and no bundled copy exists — run vskills add ship-record');
      return 1;
    }
    if (rest[0] === 'verify') {
      const body = await readFile(script, 'utf8').catch(() => '');
      if (!body.includes("argv[0] === 'verify'")) {
        console.error('vskills record verify: installed ship-record predates verify — run vskills update');
        return 1;
      }
    }
    const { spawnSync } = await import('node:child_process');
    const result = spawnSync(process.execPath, [script, ...rest], { stdio: 'inherit' });
    if (result.error) {
      console.error(`vskills record: ${result.error.message}`);
      return 1;
    }
    if (result.status != null) return result.status;
    if (result.signal) {
      console.error(`vskills record: ship-record was killed by ${result.signal}`);
      return 128;
    }
    return 1;
  }

  if (command === 'doctor' && rest.length === 1 && rest[0] === '--project') {
    const { ok, text } = describeVerifiers(findProjectVerifiers(process.cwd()));
    console.log(text);
    return ok ? 0 : 1;
  }

  const { targets, selection: storedSelection } = await readConfig(installRoot).catch(error => {
    if (command !== 'doctor' || !rest.includes('--full')) throw error;
    // Never guess targets from broken configuration. Independent checks can still run.
    return {};
  });

  if (command === 'init') {
    const assumeYes = rest.includes('--yes') || rest.includes('-y');
    const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY) && !assumeYes;
    const resolveConflicts = interactive ? promptForConflicts : null;

    let flag = null;
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === '-y' || arg === '--yes') continue;
      const only = arg === '--only' || arg.startsWith('--only=');
      if (!only && arg !== '--all' && arg !== '--recommended') {
        const problem = arg.startsWith('-') ? 'unknown option' : 'unexpected argument';
        console.error(`vskills init: ${problem}: ${arg}`);
        return 1;
      }
      if (flag) {
        console.error('vskills init: choose one selection flag (--only, --all or --recommended)');
        return 1;
      }
      if (only) {
        const value = arg === '--only' ? rest[++i] : arg.slice('--only='.length);
        if (!value || value.startsWith('-')) {
          console.error('vskills init: --only requires a comma-separated list of skill names');
          return 1;
        }
        flag = { only: parseNameList(value) };
      } else {
        flag = arg === '--all' ? { all: true } : { recommended: true };
      }
    }

    const { skills } = await discoverSkills(repoRoot);

    // No explicit flag, nothing stored yet, and a human is at the keyboard:
    // ask instead of silently defaulting. A stored selection or any explicit
    // flag above already bypasses this.
    if (!flag && interactive && storedSelection == null) {
      flag = await promptForSelection(skills);
    }

    const manifest = await readManifest(installRoot);
    let resolved;
    try {
      resolved = resolveSelection({
        skills, selection: flag, stored: storedSelection, installedNames: Object.keys(manifest.skills),
      });
    } catch (err) {
      if (err instanceof UnknownSkillsError) {
        console.error(`vskills init: ${err.message}`);
        return 1;
      }
      throw err;
    }

    const result = await runInit({ repoRoot, installRoot, targets, resolveConflicts, selection: resolved.names });
    if (result.ok && resolved.toPersist) await writeConfig(installRoot, { selection: resolved.toPersist });
    report("V's Skills — installing", result);
    return result.ok ? 0 : 1;
  }

  if (command === 'doctor') {
    const flags = [...rest];
    const full = flags.includes('--full');
    const at = flags.indexOf('--inventory');
    const inventory = at >= 0 ? flags.splice(at, 2)[1] : undefined;
    if (new Set(flags).size !== flags.length ||
        (at >= 0 && (!full || !inventory || inventory.startsWith('--'))) ||
        flags.some(flag => !['--full', '--offline'].includes(flag))) {
      console.error('usage: vskills doctor [--offline] [--full [--inventory FILE]] | doctor --project');
      return 1;
    }
    const unverified = reason => ({ issues: [reason], summary: 'vskills doctor: core unverified' });
    let catalogue, core;
    try {
      catalogue = await discoverSkills(repoRoot);
      core = targets
        ? await runDoctor({ repoRoot, installRoot, targets, selection: storedSelection, catalogue })
        : unverified('unreadable .vskills-config.json');
    } catch (error) {
      if (!full) throw error;
      core = unverified(error instanceof SyntaxError ? 'invalid catalogue manifest JSON' : error.code || error.message);
    }
    const { issues, summary, skillDirs } = core;
    for (const issue of issues) console.error(warningLine(issue));
    const offline = flags.includes('--offline');
    let source = { state: 'unknown', text: 'source: catalogue selection unverified' };
    if (offline) source.text = 'source: not compared with main (offline)';
    else if (skillDirs) source = await checkFreshness({ repoRoot, skillDirs });
    if (source.state === 'differs') {
      console.error(warningLine('this CLI does not match main; install a newer CLI, then run vskills update'));
    }
    console.log(`${summary}, ${source.text}`);
    if (full) {
      const { fullDoctor } = await import('../src/commands/full-doctor.js');
      const result = await fullDoctor({ installRoot, targets, offline, inventory, catalogue: catalogue?.skills });
      for (const line of result.lines) console.log(line);
      for (const issue of result.issues) console.error(warningLine(issue));
      if (result.issues.length || source.state === 'differs' || (!offline && source.state === 'unknown')) return 1;
    }
    return issues.length ? 1 : 0;
  }

  if (command === 'list') {
    const { rows, warnings } = await runList({ repoRoot, installRoot });
    console.log(banner("V's Skills — status"));
    for (const row of rows) console.log(listLine(row.status, row.name, row.description, row.tier));
    console.log(color.dim('  ' + '─'.repeat(30)));
    console.log(`  ${summarize(rows)}`);
    for (const w of warnings) console.error(warningLine(w));
    console.log();
    return 0;
  }

  const names = command === 'update' ? rest.filter((a) => a !== '--force') : rest;
  const unknown = names.find((arg) => arg.startsWith('-'));
  if (unknown) {
    console.error(`vskills ${command}: unknown option: ${unknown}`);
    return 1;
  }

  if (command === 'add') {
    if (names.length === 0) {
      console.error('vskills add requires at least one skill name');
      return 1;
    }
    const result = await runAdd({ names, repoRoot, installRoot, targets });
    report("V's Skills — add", result);
    return result.ok ? 0 : 1;
  }

  if (command === 'update') {
    const force = rest.includes('--force');
    const result = await runUpdate({ names, repoRoot, installRoot, targets, force });
    report("V's Skills — update", result);
    return result.ok ? 0 : 1;
  }
}

main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err.stack || String(err));
    process.exit(1);
  });
