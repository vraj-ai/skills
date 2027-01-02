#!/usr/bin/env node
import { link, mkdir, open, unlink } from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);
const roots = args.filter(arg => arg !== '--profiles');
if (roots.length > 1 || roots[0]?.startsWith('-') || args.length - roots.length > 1) {
  console.error('usage: init-context.mjs [--profiles] [project-directory]');
  process.exit(1);
}
const projectRoot = path.resolve(roots[0] ?? process.cwd());
const profileRule = args.includes('--profiles') ? `
Classify each new request once with ship-record's \`references/profiles.md\`.
Answer direct questions inline. Use \`/ship\` for delivery and \`/land\` for PR
readiness. Honor the current task choice across both. A solo Small fix may
skip profile planning and the record through single-PR readiness. Straightforward
solo Medium work may defer only the record under \`/ship\` rules. Save unfinished
work immediately with \`/snapshot\`. Use \`/resume-work\` to reconcile before
continuing. Saved preferences and handoffs never grant permission.
“Keep going” follows the active task after checking the last action. With
no active task reconcile one clear checkpoint or ask which of several.
Diagnose missing skills with \`/setup-vskills\` before any requested repair.
A readiness question grants no merge. “Pause and resume later” saves only.
` : '';

const agentsTemplate = `# Agent Instructions

Read \`CONTEXT/architecture.md\` before changing project structure or durable decisions.
${profileRule}
<!-- setup-vskills fills in: build/test/lint commands, the verification skill,
the tracker, and repo-specific rules. For the ship / land / snapshot /
resume-work workflow and the current frontier model roster, use the installed
vskills skills (ship-record references/models.md). -->
`;

const architectureTemplate = `# Architecture Context

## Purpose

<!-- Human-owned: state what this project is and what it must make possible. -->

## Locked Decisions

- None recorded.

## Invariants

- None recorded.

## Non-goals

- None recorded.

## Accepted Boundaries

- None recorded.

## Ownership

- \`AGENTS.md\` is the always-loaded project router.
- This file is human-owned and changes only when intent, decisions, invariants,
  non-goals, or accepted boundaries change.
- In-flight work resumes from the ship record and the tracker, not from here.
`;

async function createIfMissing(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.tmp`);
  const handle = await open(tempPath, 'wx', 0o600);
  try {
    await handle.writeFile(content, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }

  try {
    await link(tempPath, filePath);
    return 'created';
  } catch (error) {
    if (error.code === 'EEXIST') return 'preserved';
    throw error;
  } finally {
    await unlink(tempPath).catch(() => {});
  }
}

const files = [
  ['AGENTS.md', agentsTemplate],
  [path.join('CONTEXT', 'architecture.md'), architectureTemplate],
];

for (const [relativePath, content] of files) {
  const status = await createIfMissing(path.join(projectRoot, relativePath), content);
  console.log(`${status.padEnd(10)} ${relativePath}`);
}
